import { useEffect, useMemo, useRef, useState } from 'react'
import {
    Alert,
    Button,
    Card,
    Empty,
    Input,
    Modal,
    Space,
    Switch,
    Tag,
    Tooltip,
    Typography,
    theme
} from 'antd'
import {
    CodeOutlined,
    DeleteOutlined,
    EyeInvisibleOutlined,
    EyeOutlined,
    LineChartOutlined,
    PlayCircleOutlined,
    PlusOutlined
} from '@ant-design/icons'
import AceEditor from 'react-ace'
import 'ace-builds/src-noconflict/mode-javascript'
import 'ace-builds/src-noconflict/theme-github'
import 'ace-builds/src-noconflict/theme-monokai'
import { DateTime } from 'luxon'
import { useSelector } from 'react-redux'
import { RootState } from '@renderer/redux/store'
import { IKafkaMessage } from '@shared/types'
import { useI18n } from '@renderer/i18n/useI18n'

export interface ChartSeriesConfig {
    id: string
    name: string
    color: string
    visible: boolean
    fnBody: string
}

interface DataPoint {
    timestamp: number
    msgIndex: number
    partition: number
    offset: number
    y: number
}

interface SeriesStats {
    min: number
    max: number
    avg: number
    latest: number
}

interface EvaluatedSeries {
    config: ChartSeriesConfig
    points: DataPoint[]
    stats: SeriesStats | null
    skippedCount: number
    error: string | null
}

const SERIES_COLORS = [
    '#10b981',
    '#3b82f6',
    '#f59e0b',
    '#ef4444',
    '#8b5cf6',
    '#06b6d4',
    '#ec4899',
    '#84cc16'
]

const CHART_FONT =
    "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'PingFang SC', 'Microsoft YaHei', sans-serif"

const DEFAULT_FN_BODY = `// value: raw message string
// msg: { partition, offset, key, value, timestamp }
try {
    const obj = JSON.parse(value);
    return Number(obj.value);
} catch {
    return Number(value);
}`

function compileSeriesFn(
    fnBody: string
): { fn: ((value: string, msg: IKafkaMessage) => unknown) | null; error: string | null } {
    try {
        // eslint-disable-next-line no-new-func
        const fn = new Function('value', 'msg', fnBody) as (
            value: string,
            msg: IKafkaMessage
        ) => unknown
        return { fn, error: null }
    } catch (e) {
        return { fn: null, error: (e as Error).message }
    }
}

function buildSmoothPath(coords: Array<{ x: number; y: number }>): string {
    if (coords.length === 0) return ''
    if (coords.length === 1) return `M ${coords[0].x} ${coords[0].y}`
    let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`
    for (let i = 0; i < coords.length - 1; i++) {
        const p0 = coords[Math.max(0, i - 1)]
        const p1 = coords[i]
        const p2 = coords[i + 1]
        const p3 = coords[Math.min(coords.length - 1, i + 2)]
        const cp1x = p1.x + (p2.x - p0.x) / 6
        const cp1y = p1.y + (p2.y - p0.y) / 6
        const cp2x = p2.x - (p3.x - p1.x) / 6
        const cp2y = p2.y - (p3.y - p1.y) / 6
        d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`
    }
    return d
}

function buildLinePath(coords: Array<{ x: number; y: number }>): string {
    if (coords.length === 0) return ''
    return coords
        .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
        .join(' ')
}

function buildAreaPath(
    linePath: string,
    coords: Array<{ x: number; y: number }>,
    baselineY: number
): string {
    if (!linePath || coords.length < 2) return ''
    const last = coords[coords.length - 1]
    const first = coords[0]
    return `${linePath} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`
}

function niceStep(range: number, targetTicks: number): number {
    if (range <= 0) return 1
    const rough = range / Math.max(1, targetTicks)
    const pow10 = Math.pow(10, Math.floor(Math.log10(rough)))
    const frac = rough / pow10
    if (frac <= 1) return 1 * pow10
    if (frac <= 2) return 2 * pow10
    if (frac <= 5) return 5 * pow10
    return 10 * pow10
}

function formatTickVal(v: number): string {
    const abs = Math.abs(v)
    if (abs >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(2)}B`
    if (abs >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M`
    if (abs >= 10_000) return `${(v / 1_000).toFixed(1)}K`
    if (Number.isInteger(v)) return v.toLocaleString()
    if (abs >= 100) return v.toFixed(1)
    if (abs >= 1) return v.toFixed(2)
    return v.toFixed(3)
}

export interface MessageChartPanelProps {
    messages: IKafkaMessage[]
}

export default function MessageChartPanel({ messages }: MessageChartPanelProps): React.JSX.Element {
    const { t } = useI18n()
    const { token } = theme.useToken()
    const themeStyle = useSelector((state: RootState) => state.theme.themeStyle)
    const isDark = themeStyle === 'dark'

    const [seriesList, setSeriesList] = useState<ChartSeriesConfig[]>([])
    const [smoothCurve, setSmoothCurve] = useState(true)
    const [showPoints, setShowPoints] = useState(false)

    // Cache compiled transform functions by body string to avoid recompiling on every live tick
    const fnCacheRef = useRef<Map<string, ReturnType<typeof compileSeriesFn>>>(new Map())
    const aceEditorRef = useRef<AceEditor | null>(null)

    // Function editor modal
    const [editingSeriesId, setEditingSeriesId] = useState<string | null>(null)
    const [isCreatingNew, setIsCreatingNew] = useState(false)
    const [draftName, setDraftName] = useState('')
    const [draftColor, setDraftColor] = useState(SERIES_COLORS[0])
    const [draftFnBody, setDraftFnBody] = useState(DEFAULT_FN_BODY)
    const [draftError, setDraftError] = useState<string | null>(null)

    // Real pixel container size via ResizeObserver (prevents SVG font/stroke distortion!)
    const chartContainerRef = useRef<HTMLDivElement | null>(null)
    const [containerSize, setContainerSize] = useState<{ w: number; h: number }>({ w: 800, h: 320 })

    useEffect(() => {
        const el = chartContainerRef.current
        if (!el) return
        const update = () => {
            const rect = el.getBoundingClientRect()
            if (rect.width > 0 && rect.height > 0) {
                setContainerSize({
                    w: Math.round(rect.width),
                    h: Math.round(rect.height)
                })
            }
        }
        update()
        const observer = new ResizeObserver(update)
        observer.observe(el)
        return () => observer.disconnect()
    }, [])

    // Hover state in real pixel coords
    const [hoverPx, setHoverPx] = useState<{ x: number; y: number } | null>(null)
    const [hoverTimestamp, setHoverTimestamp] = useState<number | null>(null)

    const sortedMessages = useMemo(
        () => [...messages].sort((a, b) => a.timestamp - b.timestamp),
        [messages]
    )

    const evaluatedSeries: EvaluatedSeries[] = useMemo(() => {
        return seriesList.map((cfg) => {
            let compiled = fnCacheRef.current.get(cfg.fnBody)
            if (!compiled) {
                compiled = compileSeriesFn(cfg.fnBody)
                fnCacheRef.current.set(cfg.fnBody, compiled)
            }
            const { fn, error } = compiled
            if (!fn) {
                return {
                    config: cfg,
                    points: [],
                    stats: null,
                    skippedCount: sortedMessages.length,
                    error
                }
            }
            const points: DataPoint[] = []
            let skipped = 0
            let min = Infinity
            let max = -Infinity
            let sum = 0

            for (let i = 0; i < sortedMessages.length; i++) {
                const msg = sortedMessages[i]
                try {
                    const rawOut = fn(msg.value, msg)
                    const num = typeof rawOut === 'number' ? rawOut : Number(rawOut)
                    if (
                        rawOut === null ||
                        rawOut === undefined ||
                        rawOut === '' ||
                        !Number.isFinite(num)
                    ) {
                        skipped++
                        continue
                    }
                    if (num < min) min = num
                    if (num > max) max = num
                    sum += num
                    points.push({
                        timestamp: msg.timestamp,
                        msgIndex: i,
                        partition: msg.partition,
                        offset: msg.offset,
                        y: num
                    })
                } catch {
                    skipped++
                }
            }

            const stats: SeriesStats | null =
                points.length > 0
                    ? {
                          min,
                          max,
                          avg: sum / points.length,
                          latest: points[points.length - 1].y
                      }
                    : null

            return { config: cfg, points, stats, skippedCount: skipped, error: null }
        })
    }, [seriesList, sortedMessages])

    const visibleSeries = useMemo(
        () => evaluatedSeries.filter((s) => s.config.visible && s.points.length > 0),
        [evaluatedSeries]
    )

    // Nice Y-axis domain & ticks
    const domain = useMemo(() => {
        let rawMinX = Infinity
        let rawMaxX = -Infinity
        let rawMinY = Infinity
        let rawMaxY = -Infinity
        for (const s of visibleSeries) {
            for (const p of s.points) {
                if (p.timestamp < rawMinX) rawMinX = p.timestamp
                if (p.timestamp > rawMaxX) rawMaxX = p.timestamp
                if (p.y < rawMinY) rawMinY = p.y
                if (p.y > rawMaxY) rawMaxY = p.y
            }
        }
        if (!Number.isFinite(rawMinX)) return null

        let minX = rawMinX
        let maxX = rawMaxX
        if (minX === maxX) {
            minX -= 1000
            maxX += 1000
        }

        let minY = rawMinY
        let maxY = rawMaxY
        if (minY === maxY) {
            const delta = Math.abs(minY) * 0.1 || 1
            minY -= delta
            maxY += delta
        }

        const step = niceStep(maxY - minY, 5)
        const niceMinY = Math.floor(minY / step) * step
        const niceMaxY = Math.ceil(maxY / step) * step
        const yTicks: number[] = []
        for (let v = niceMinY; v <= niceMaxY + step * 0.001; v += step) {
            yTicks.push(Number(v.toPrecision(12)))
        }

        return { minX, maxX, minY: niceMinY, maxY: niceMaxY, yTicks }
    }, [visibleSeries])

    // Dynamic margins based on real container pixels & label width
    const width = Math.max(260, containerSize.w)
    const height = Math.max(220, containerSize.h)
    const maxYLabelLen = useMemo(() => {
        if (!domain) return 4
        return Math.max(...domain.yTicks.map((v) => formatTickVal(v).length), 4)
    }, [domain])
    const padLeft = Math.max(46, Math.min(86, maxYLabelLen * 7.2 + 16))
    const pad = { top: 20, right: 20, bottom: 32, left: padLeft }
    const plotW = Math.max(60, width - pad.left - pad.right)
    const plotH = Math.max(80, height - pad.top - pad.bottom)
    const baselineY = pad.top + plotH

    const xToPx = (ts: number) =>
        domain ? pad.left + ((ts - domain.minX) / (domain.maxX - domain.minX)) * plotW : pad.left
    const yToPx = (y: number) =>
        domain
            ? pad.top + plotH - ((y - domain.minY) / (domain.maxY - domain.minY)) * plotH
            : pad.top

    // Smart X-axis tick count that adapts cleanly to container width so labels never overlap
    const xTicks = useMemo(() => {
        if (!domain) return []
        const maxTicks = Math.max(2, Math.min(9, Math.floor(plotW / 115)))
        const step = (domain.maxX - domain.minX) / maxTicks
        const spanMs = domain.maxX - domain.minX
        const fmt = spanMs > 24 * 3600 * 1000 ? 'LL-dd HH:mm' : 'HH:mm:ss'
        return Array.from({ length: maxTicks + 1 }, (_, i) => {
            const ts = domain.minX + step * i
            return { ts, label: DateTime.fromMillis(ts).toFormat(fmt) }
        })
    }, [domain, plotW])

    const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
        if (!domain) return
        const rect = e.currentTarget.getBoundingClientRect()
        const mx = e.clientX - rect.left
        const my = e.clientY - rect.top
        if (mx < pad.left || mx > width - pad.right || my < pad.top || my > baselineY) {
            setHoverPx(null)
            setHoverTimestamp(null)
            return
        }
        const targetTs = domain.minX + ((mx - pad.left) / plotW) * (domain.maxX - domain.minX)
        setHoverPx({ x: mx, y: my })
        setHoverTimestamp(targetTs)
    }

    const hoverMatches = useMemo(() => {
        if (hoverTimestamp === null || !domain) return []
        return visibleSeries.map((s) => {
            let best = s.points[0]
            let bestDist = Math.abs(best.timestamp - hoverTimestamp)
            for (let i = 1; i < s.points.length; i++) {
                const d = Math.abs(s.points[i].timestamp - hoverTimestamp)
                if (d < bestDist) {
                    best = s.points[i]
                    bestDist = d
                }
            }
            return { series: s.config, point: best }
        })
    }, [hoverTimestamp, visibleSeries, domain])

    const openEditModal = (cfg: ChartSeriesConfig) => {
        setIsCreatingNew(false)
        setEditingSeriesId(cfg.id)
        setDraftName(cfg.name)
        setDraftColor(cfg.color)
        setDraftFnBody(cfg.fnBody)
        setDraftError(null)
    }

    const handleAddSeries = () => {
        const nextIdx = seriesList.length
        setIsCreatingNew(true)
        setEditingSeriesId(`series-${Date.now()}`)
        setDraftName(`Series ${nextIdx + 1}`)
        setDraftColor(SERIES_COLORS[nextIdx % SERIES_COLORS.length])
        setDraftFnBody(DEFAULT_FN_BODY)
        setDraftError(null)
    }

    const closeModal = () => {
        setEditingSeriesId(null)
        setIsCreatingNew(false)
        setDraftError(null)
    }

    const handleSaveDraft = () => {
        if (!editingSeriesId) return
        const finalFnBody = aceEditorRef.current?.editor?.getValue() ?? draftFnBody
        const compiled = compileSeriesFn(finalFnBody)
        if (compiled.error) {
            setDraftError(compiled.error)
            return
        }
        fnCacheRef.current.set(finalFnBody, compiled)
        if (isCreatingNew) {
            const newSeries: ChartSeriesConfig = {
                id: editingSeriesId,
                name: draftName.trim() || `Series ${seriesList.length + 1}`,
                color: draftColor,
                visible: true,
                fnBody: finalFnBody
            }
            setSeriesList((prev) => [...prev, newSeries])
        } else {
            setSeriesList((prev) =>
                prev.map((s) =>
                    s.id === editingSeriesId
                        ? {
                              ...s,
                              name: draftName.trim() || s.name,
                              color: draftColor,
                              fnBody: finalFnBody
                          }
                        : s
                )
            )
        }
        closeModal()
    }

    const toggleSeriesVisible = (id: string) => {
        setSeriesList((prev) => prev.map((s) => (s.id === id ? { ...s, visible: !s.visible } : s)))
    }

    const removeSeries = (id: string) => {
        setSeriesList((prev) => prev.filter((s) => s.id !== id))
    }

    const gridColor = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.07)'
    const axisLineColor = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.14)'
    const axisTextColor = isDark ? '#94a3b8' : '#64748b'
    const tooltipWidth = 224

    const tooltipLeft =
        hoverPx !== null
            ? hoverPx.x + 16 + tooltipWidth > width
                ? Math.max(8, hoverPx.x - tooltipWidth - 16)
                : hoverPx.x + 16
            : 0

    return (
        <div
            className="ks-page-enter"
            style={{
                display: 'flex',
                flexDirection: 'column',
                height: '100%',
                width: '100%',
                minHeight: 0,
                gap: 10
            }}
        >
            {/* Compact Series Toolbar */}
            <Card
                size="small"
                style={{ flexShrink: 0, borderColor: 'var(--ks-border-subtle)' }}
                styles={{ body: { padding: '8px 12px' } }}
            >
                <div
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 8
                    }}
                >
                    <Space size={8} wrap>
                        <Space size={6}>
                            <LineChartOutlined style={{ color: token.colorPrimary }} />
                            <Typography.Text strong style={{ fontSize: 13 }}>
                                {t('chart.seriesTitle')}
                            </Typography.Text>
                        </Space>
                        <Button
                            size="small"
                            type="primary"
                            ghost
                            icon={<PlusOutlined />}
                            onClick={handleAddSeries}
                        >
                            {t('chart.addSeries')}
                        </Button>
                        {evaluatedSeries.map((s) => (
                            <Tag
                                key={s.config.id}
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 5,
                                    padding: '2px 7px',
                                    borderRadius: 999,
                                    opacity: s.config.visible ? 1 : 0.45,
                                    borderColor: s.error ? '#ef4444' : `${s.config.color}88`,
                                    background: isDark
                                        ? `${s.config.color}1a`
                                        : `${s.config.color}12`,
                                    marginInlineEnd: 0,
                                    fontSize: 12
                                }}
                            >
                                <span
                                    style={{
                                        width: 8,
                                        height: 8,
                                        borderRadius: '50%',
                                        background: s.config.color,
                                        display: 'inline-block'
                                    }}
                                />
                                <span style={{ fontWeight: 600 }}>{s.config.name}</span>
                                <Typography.Text
                                    type="secondary"
                                    style={{ fontSize: 11, fontVariantNumeric: 'tabular-nums' }}
                                >
                                    {s.points.length}
                                    {s.skippedCount > 0 ? ` (-${s.skippedCount})` : ''}
                                </Typography.Text>
                                <Tooltip title={t('chart.editFunction')}>
                                    <Button
                                        type="text"
                                        size="small"
                                        style={{ width: 18, height: 18, padding: 0 }}
                                        icon={<CodeOutlined style={{ fontSize: 11 }} />}
                                        onClick={() => openEditModal(s.config)}
                                    />
                                </Tooltip>
                                <Tooltip
                                    title={
                                        s.config.visible
                                            ? t('chart.hideSeries')
                                            : t('chart.showSeries')
                                    }
                                >
                                    <Button
                                        type="text"
                                        size="small"
                                        style={{ width: 18, height: 18, padding: 0 }}
                                        icon={
                                            s.config.visible ? (
                                                <EyeOutlined style={{ fontSize: 11 }} />
                                            ) : (
                                                <EyeInvisibleOutlined style={{ fontSize: 11 }} />
                                            )
                                        }
                                        onClick={() => toggleSeriesVisible(s.config.id)}
                                    />
                                </Tooltip>
                                <Tooltip title={t('chart.removeSeries')}>
                                    <Button
                                        type="text"
                                        size="small"
                                        danger
                                        style={{ width: 18, height: 18, padding: 0 }}
                                        icon={<DeleteOutlined style={{ fontSize: 11 }} />}
                                        onClick={() => removeSeries(s.config.id)}
                                    />
                                </Tooltip>
                            </Tag>
                        ))}
                    </Space>

                    <Space size={12} style={{ flexShrink: 0 }}>
                        <Space size={5}>
                            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                {t('chart.smooth')}
                            </Typography.Text>
                            <Switch size="small" checked={smoothCurve} onChange={setSmoothCurve} />
                        </Space>
                        <Space size={5}>
                            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                {t('chart.showPoints')}
                            </Typography.Text>
                            <Switch size="small" checked={showPoints} onChange={setShowPoints} />
                        </Space>
                    </Space>
                </div>

                {evaluatedSeries.some((s) => s.error) && (
                    <Alert
                        type="error"
                        showIcon
                        style={{ marginTop: 8 }}
                        message={evaluatedSeries
                            .filter((s) => s.error)
                            .map((s) => `${s.config.name}: ${s.error}`)
                            .join(' | ')}
                    />
                )}
            </Card>

            {/* Full-Bleed Responsive Chart Card (1:1 real pixels, zero font distortion!) */}
            <Card
                size="small"
                style={{
                    flex: 1,
                    width: '100%',
                    minHeight: 260,
                    borderColor: 'var(--ks-border-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden'
                }}
                styles={{
                    body: {
                        flex: 1,
                        minHeight: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        padding: 0
                    }
                }}
            >
                <div
                    ref={chartContainerRef}
                    style={{
                        flex: 1,
                        width: '100%',
                        minHeight: 220,
                        position: 'relative',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        overflow: 'hidden'
                    }}
                >
                    {seriesList.length === 0 ? (
                        <Empty description={t('chart.noSeriesHint')}>
                            <Button
                                type="primary"
                                icon={<PlusOutlined />}
                                onClick={handleAddSeries}
                            >
                                {t('chart.addSeries')}
                            </Button>
                        </Empty>
                    ) : !domain ? (
                        <Empty description={t('chart.noValidPoints')} />
                    ) : (
                        <>
                            <svg
                                width={width}
                                height={height}
                                style={{ display: 'block', userSelect: 'none' }}
                                onMouseMove={handleMouseMove}
                                onMouseLeave={() => {
                                    setHoverPx(null)
                                    setHoverTimestamp(null)
                                }}
                            >
                                <defs>
                                    {visibleSeries.map((s) => (
                                        <linearGradient
                                            key={`grad-${s.config.id}`}
                                            id={`ks-grad-${s.config.id}`}
                                            x1="0"
                                            y1="0"
                                            x2="0"
                                            y2="1"
                                        >
                                            <stop
                                                offset="0%"
                                                stopColor={s.config.color}
                                                stopOpacity={isDark ? 0.28 : 0.22}
                                            />
                                            <stop
                                                offset="100%"
                                                stopColor={s.config.color}
                                                stopOpacity={0.0}
                                            />
                                        </linearGradient>
                                    ))}
                                </defs>

                                {/* Horizontal Grid Lines & Y-Axis Labels */}
                                {domain.yTicks.map((val, idx) => {
                                    const y = yToPx(val)
                                    return (
                                        <g key={idx}>
                                            <line
                                                x1={pad.left}
                                                x2={width - pad.right}
                                                y1={y}
                                                y2={y}
                                                stroke={idx === 0 ? axisLineColor : gridColor}
                                                strokeDasharray={idx === 0 ? undefined : '4 4'}
                                                strokeWidth={1}
                                            />
                                            <text
                                                x={pad.left - 10}
                                                y={y + 4}
                                                textAnchor="end"
                                                fill={axisTextColor}
                                                fontSize={11.5}
                                                fontFamily={CHART_FONT}
                                                style={{ fontVariantNumeric: 'tabular-nums' }}
                                            >
                                                {formatTickVal(val)}
                                            </text>
                                        </g>
                                    )
                                })}

                                {/* X-Axis Ticks & Labels */}
                                {xTicks.map((tk, idx) => {
                                    const x = xToPx(tk.ts)
                                    const anchor =
                                        idx === 0
                                            ? 'start'
                                            : idx === xTicks.length - 1
                                              ? 'end'
                                              : 'middle'
                                    return (
                                        <g key={idx}>
                                            <line
                                                x1={x}
                                                x2={x}
                                                y1={baselineY}
                                                y2={baselineY + 5}
                                                stroke={axisLineColor}
                                                strokeWidth={1}
                                            />
                                            <text
                                                x={x}
                                                y={baselineY + 19}
                                                textAnchor={anchor}
                                                fill={axisTextColor}
                                                fontSize={11.5}
                                                fontFamily={CHART_FONT}
                                                style={{ fontVariantNumeric: 'tabular-nums' }}
                                            >
                                                {tk.label}
                                            </text>
                                        </g>
                                    )
                                })}

                                {/* Series Area Fills & Smooth Lines */}
                                {visibleSeries.map((s) => {
                                    const coords = s.points.map((p) => ({
                                        x: xToPx(p.timestamp),
                                        y: yToPx(p.y)
                                    }))
                                    const linePath = smoothCurve
                                        ? buildSmoothPath(coords)
                                        : buildLinePath(coords)
                                    const areaPath = buildAreaPath(linePath, coords, baselineY)

                                    return (
                                        <g key={s.config.id}>
                                            {areaPath && (
                                                <path
                                                    d={areaPath}
                                                    fill={`url(#ks-grad-${s.config.id})`}
                                                />
                                            )}
                                            <path
                                                d={linePath}
                                                fill="none"
                                                stroke={s.config.color}
                                                strokeWidth={2}
                                                strokeLinejoin="round"
                                                strokeLinecap="round"
                                            />
                                            {(showPoints || coords.length <= 2) &&
                                                coords.map((c, i) => (
                                                    <circle
                                                        key={i}
                                                        cx={c.x}
                                                        cy={c.y}
                                                        r={3}
                                                        fill={isDark ? '#161b22' : '#ffffff'}
                                                        stroke={s.config.color}
                                                        strokeWidth={1.8}
                                                    />
                                                ))}
                                        </g>
                                    )
                                })}

                                {/* Hover Crosshair & Glowing Points */}
                                {hoverPx !== null && (
                                    <g>
                                        <line
                                            x1={hoverPx.x}
                                            x2={hoverPx.x}
                                            y1={pad.top}
                                            y2={baselineY}
                                            stroke={token.colorPrimary}
                                            strokeDasharray="3 3"
                                            strokeWidth={1.2}
                                            opacity={0.75}
                                        />
                                        {hoverMatches.map(({ series, point }) => {
                                            const cx = xToPx(point.timestamp)
                                            const cy = yToPx(point.y)
                                            return (
                                                <g key={series.id}>
                                                    <circle
                                                        cx={cx}
                                                        cy={cy}
                                                        r={8}
                                                        fill={series.color}
                                                        opacity={0.22}
                                                    />
                                                    <circle
                                                        cx={cx}
                                                        cy={cy}
                                                        r={4.5}
                                                        fill={series.color}
                                                        stroke={isDark ? '#161b22' : '#ffffff'}
                                                        strokeWidth={2}
                                                    />
                                                </g>
                                            )
                                        })}
                                    </g>
                                )}
                            </svg>

                            {/* Cursor-following Glass Tooltip */}
                            {hoverPx !== null && hoverMatches.length > 0 && (
                                <div
                                    style={{
                                        position: 'absolute',
                                        top: Math.max(10, Math.min(height - 120, hoverPx.y - 20)),
                                        left: tooltipLeft,
                                        width: tooltipWidth,
                                        pointerEvents: 'none',
                                        background: isDark
                                            ? 'rgba(22, 27, 34, 0.94)'
                                            : 'rgba(255, 255, 255, 0.96)',
                                        border: '1px solid var(--ks-border-subtle)',
                                        borderRadius: 10,
                                        padding: '9px 12px',
                                        boxShadow: '0 10px 28px rgba(0,0,0,0.18)',
                                        backdropFilter: 'blur(8px)',
                                        fontFamily: CHART_FONT
                                    }}
                                >
                                    <div
                                        style={{
                                            fontSize: 11,
                                            color: axisTextColor,
                                            marginBottom: 6,
                                            fontVariantNumeric: 'tabular-nums',
                                            borderBottom: `1px solid ${gridColor}`,
                                            paddingBottom: 4
                                        }}
                                    >
                                        {DateTime.fromMillis(
                                            hoverMatches[0].point.timestamp
                                        ).toFormat('yyyy-LL-dd HH:mm:ss.SSS')}
                                    </div>
                                    <Space orientation="vertical" size={4} style={{ width: '100%' }}>
                                        {hoverMatches.map(({ series, point }) => (
                                            <div
                                                key={series.id}
                                                style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'space-between',
                                                    gap: 10,
                                                    fontSize: 12
                                                }}
                                            >
                                                <Space size={6}>
                                                    <span
                                                        style={{
                                                            width: 8,
                                                            height: 8,
                                                            borderRadius: '50%',
                                                            background: series.color,
                                                            display: 'inline-block'
                                                        }}
                                                    />
                                                    <span style={{ fontWeight: 500 }}>
                                                        {series.name}
                                                    </span>
                                                </Space>
                                                <strong
                                                    style={{ fontVariantNumeric: 'tabular-nums' }}
                                                >
                                                    {formatTickVal(point.y)}
                                                </strong>
                                            </div>
                                        ))}
                                    </Space>
                                </div>
                            )}
                        </>
                    )}
                </div>

                {/* Compact Bottom Stats Legend Bar */}
                {visibleSeries.length > 0 && (
                    <div
                        style={{
                            flexShrink: 0,
                            borderTop: '1px solid var(--ks-border-subtle)',
                            background: 'var(--ks-surface-subtle)',
                            padding: '6px 14px',
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: 16,
                            fontSize: 11.5,
                            fontFamily: CHART_FONT
                        }}
                    >
                        {visibleSeries.map(
                            (s) =>
                                s.stats && (
                                    <Space key={s.config.id} size={10}>
                                        <Space size={5}>
                                            <span
                                                style={{
                                                    width: 8,
                                                    height: 8,
                                                    borderRadius: 2,
                                                    background: s.config.color,
                                                    display: 'inline-block'
                                                }}
                                            />
                                            <Typography.Text strong style={{ fontSize: 12 }}>
                                                {s.config.name}
                                            </Typography.Text>
                                        </Space>
                                        <Typography.Text
                                            type="secondary"
                                            style={{ fontVariantNumeric: 'tabular-nums', fontSize: 11.5 }}
                                        >
                                            min <strong>{formatTickVal(s.stats.min)}</strong> · avg{' '}
                                            <strong>{formatTickVal(s.stats.avg)}</strong> · max{' '}
                                            <strong>{formatTickVal(s.stats.max)}</strong> · last{' '}
                                            <strong style={{ color: s.config.color }}>
                                                {formatTickVal(s.stats.latest)}
                                            </strong>
                                        </Typography.Text>
                                    </Space>
                                )
                        )}
                    </div>
                )}
            </Card>

            {/* Transform Function Editor Modal */}
            <Modal
                open={Boolean(editingSeriesId)}
                title={
                    <Space size={8}>
                        <CodeOutlined style={{ color: token.colorPrimary }} />
                        <span>{t('chart.fnModalTitle')}</span>
                    </Space>
                }
                onCancel={closeModal}
                onOk={handleSaveDraft}
                okText={
                    <Space size={4}>
                        <PlayCircleOutlined />
                        {t('chart.applyFn')}
                    </Space>
                }
                cancelText={t('common.cancel')}
                width={660}
                centered
                destroyOnHidden
            >
                <Space orientation="vertical" size={12} style={{ width: '100%' }}>
                    <div
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 12,
                            flexWrap: 'wrap'
                        }}
                    >
                        <Input
                            value={draftName}
                            onChange={(e) => setDraftName(e.target.value)}
                            placeholder={t('chart.seriesNamePlaceholder')}
                            style={{ width: 220 }}
                        />
                        <Space size={6}>
                            {SERIES_COLORS.map((c) => (
                                <button
                                    key={c}
                                    type="button"
                                    className={`ks-swatch${draftColor === c ? ' active' : ''}`}
                                    style={{ width: 22, height: 22, background: c }}
                                    onClick={() => setDraftColor(c)}
                                />
                            ))}
                        </Space>
                    </div>

                    <div
                        style={{
                            borderRadius: 8,
                            overflow: 'hidden',
                            border: '1px solid var(--ks-border-subtle)'
                        }}
                    >
                        <div
                            className="ks-mono"
                            style={{
                                padding: '6px 12px',
                                fontSize: 12,
                                background: 'var(--ks-surface-subtle)',
                                borderBottom: '1px solid var(--ks-border-subtle)',
                                color: token.colorPrimary,
                                fontWeight: 600
                            }}
                        >
                            {'function transform(value, msg) {'}
                        </div>
                        <AceEditor
                            ref={aceEditorRef}
                            key={editingSeriesId || 'chart-fn-editor'}
                            name="chart-fn-editor"
                            mode="javascript"
                            theme={isDark ? 'monokai' : 'github'}
                            value={draftFnBody}
                            onChange={(v) => {
                                setDraftFnBody(v)
                                setDraftError(null)
                            }}
                            width="100%"
                            height="210px"
                            setOptions={{
                                tabSize: 4,
                                fontSize: 12,
                                showPrintMargin: false,
                                useWorker: false
                            }}
                        />
                        <div
                            className="ks-mono"
                            style={{
                                padding: '4px 12px',
                                fontSize: 12,
                                background: 'var(--ks-surface-subtle)',
                                borderTop: '1px solid var(--ks-border-subtle)',
                                color: token.colorPrimary,
                                fontWeight: 600
                            }}
                        >
                            {'}'}
                        </div>
                    </div>

                    <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                        {t('chart.fnHint')}
                    </Typography.Text>

                    {draftError && <Alert type="error" showIcon message={draftError} />}
                </Space>
            </Modal>
        </div>
    )
}
