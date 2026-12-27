import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
    Button,
    Card,
    Checkbox,
    Divider,
    Input,
    InputNumber,
    Segmented,
    Space,
    Tag,
    Tooltip,
    Typography,
    App as AntApp,
    theme
} from 'antd'
import {
    BorderBottomOutlined,
    BorderRightOutlined,
    ClockCircleOutlined,
    CloseOutlined,
    FormatPainterOutlined,
    PauseCircleOutlined,
    PlayCircleOutlined,
    SendOutlined
} from '@ant-design/icons'
import AceEditor from 'react-ace'
import 'ace-builds/src-noconflict/mode-json'
import 'ace-builds/src-noconflict/mode-text'
import 'ace-builds/src-noconflict/theme-github'
import 'ace-builds/src-noconflict/theme-monokai'
import 'ace-builds/src-noconflict/ext-language_tools'
import { DateTime } from 'luxon'
import { useSelector } from 'react-redux'
import { RootState } from '@renderer/redux/store'
import { PublishDockDirection } from '@renderer/redux/slice/SettingsSlice'
import { KafkaActionResultPublishMessage } from '@shared/types'
import { useI18n } from '@renderer/i18n/useI18n'
import { getNextCronRun, validateCronExpression } from '@renderer/util/cronUtil'

export interface PublishPanelProps {
    clusterId: number
    topicName: string
    dockDirection: PublishDockDirection
    onToggleDock: (dir: PublishDockDirection) => void
    onClose: () => void
}

type PayloadFormat = 'string' | 'json'
type ScheduleMode = 'interval' | 'cron'

export default function PublishPanel({
    clusterId,
    topicName,
    dockDirection,
    onToggleDock,
    onClose
}: PublishPanelProps): React.JSX.Element {
    const { t } = useI18n()
    const { message } = AntApp.useApp()
    const { token } = theme.useToken()
    const themeStyle = useSelector((state: RootState) => state.theme.themeStyle)

    const [msgKey, setMsgKey] = useState('')
    const [partition, setPartition] = useState<number | null>(null)
    const [format, setFormat] = useState<PayloadFormat>('json')
    const [payloadValue, setPayloadValue] = useState('{\n    "message": "hello kafka"\n}')
    const [roundRobin, setRoundRobin] = useState(false)
    const [roundRobinIndex, setRoundRobinIndex] = useState(0)
    const [sending, setSending] = useState(false)

    // Scheduled publish state
    const [scheduleMode, setScheduleMode] = useState<ScheduleMode>('interval')
    const [intervalSeconds, setIntervalSeconds] = useState<number>(5)
    const [cronExpr, setCronExpr] = useState('*/5 * * * * *')
    const [scheduleRunning, setScheduleRunning] = useState(false)
    const [sentCount, setSentCount] = useState(0)
    const [errCount, setErrCount] = useState(0)
    const [lastSentAt, setLastSentAt] = useState<number | null>(null)

    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const runningRef = useRef(false)
    const roundRobinIndexRef = useRef(0)

    // Keep latest send inputs in refs for scheduled timer callbacks
    const latestRef = useRef({
        clusterId,
        topicName,
        msgKey,
        partition,
        format,
        payloadValue,
        roundRobin,
        scheduleMode,
        intervalSeconds,
        cronExpr
    })
    useEffect(() => {
        latestRef.current = {
            clusterId,
            topicName,
            msgKey,
            partition,
            format,
            payloadValue,
            roundRobin,
            scheduleMode,
            intervalSeconds,
            cronExpr
        }
    }, [
        clusterId,
        topicName,
        msgKey,
        partition,
        format,
        payloadValue,
        roundRobin,
        scheduleMode,
        intervalSeconds,
        cronExpr
    ])

    const roundRobinMeta = useMemo(() => {
        if (format !== 'json' || !roundRobin) return null
        try {
            const parsed = JSON.parse(payloadValue)
            if (!Array.isArray(parsed)) {
                return { valid: false, total: 0, reason: 'notArray' as const }
            }
            if (parsed.length === 0) {
                return { valid: false, total: 0, reason: 'empty' as const }
            }
            return { valid: true, total: parsed.length }
        } catch {
            return { valid: false, total: 0, reason: 'invalidJson' as const }
        }
    }, [format, roundRobin, payloadValue])

    const cronValid = useMemo(() => validateCronExpression(cronExpr), [cronExpr])
    const nextCronRun = useMemo(() => {
        if (!cronValid) return null
        return getNextCronRun(cronExpr)
    }, [cronExpr, cronValid, sentCount, errCount, scheduleRunning])

    const clearTimer = useCallback(() => {
        if (timerRef.current) {
            clearTimeout(timerRef.current)
            timerRef.current = null
        }
    }, [])

    const stopSchedule = useCallback(() => {
        runningRef.current = false
        clearTimer()
        setScheduleRunning(false)
    }, [clearTimer])

    // Stop schedule and reset round-robin index when topic/cluster changes or panel unmounts
    useEffect(() => {
        roundRobinIndexRef.current = 0
        setRoundRobinIndex(0)
        return () => {
            stopSchedule()
        }
    }, [clusterId, topicName, stopSchedule])

    const doSend = useCallback(
        async (silent = false): Promise<boolean> => {
            const cur = latestRef.current
            if (!cur.payloadValue && cur.payloadValue !== '') {
                if (!silent) message.warning(t('publish.emptyValue'))
                return false
            }
            if (cur.payloadValue.length === 0) {
                if (!silent) message.warning(t('publish.emptyValue'))
                return false
            }
            let valueToSend = cur.payloadValue
            let rrIdx = -1
            let rrTotal = 0

            if (cur.format === 'json') {
                let parsed: unknown
                try {
                    parsed = JSON.parse(cur.payloadValue)
                } catch (e) {
                    if (!silent) {
                        message.error(t('publish.invalidJson', { msg: (e as Error).message }))
                    }
                    return false
                }

                if (cur.roundRobin) {
                    if (!Array.isArray(parsed)) {
                        if (!silent) {
                            message.error(t('publish.roundRobinMustBeArray'))
                        }
                        return false
                    }
                    if (parsed.length === 0) {
                        if (!silent) {
                            message.warning(t('publish.roundRobinEmptyArray'))
                        }
                        return false
                    }
                    rrTotal = parsed.length
                    rrIdx = roundRobinIndexRef.current % rrTotal
                    valueToSend = JSON.stringify(parsed[rrIdx])
                }
            }

            try {
                if (!silent) setSending(true)
                const res = (await window.api.callKafkaAction({
                    action: 'publish-message',
                    clusterId: cur.clusterId,
                    topic: cur.topicName,
                    key: cur.msgKey || undefined,
                    value: valueToSend,
                    partition: typeof cur.partition === 'number' ? cur.partition : undefined
                })) as KafkaActionResultPublishMessage

                if (!res.sucess) {
                    if (!silent) {
                        message.error(t('publish.sendError', { msg: res.errMsg || 'Unknown' }))
                    }
                    setErrCount((c) => c + 1)
                    return false
                }

                if (cur.format === 'json' && cur.roundRobin && rrTotal > 0) {
                    const nextIdx = (rrIdx + 1) % rrTotal
                    roundRobinIndexRef.current = nextIdx
                    setRoundRobinIndex(nextIdx)
                }

                setSentCount((c) => c + 1)
                setLastSentAt(Date.now())
                if (!silent) {
                    if (cur.format === 'json' && cur.roundRobin && rrTotal > 0) {
                        message.success(
                            t('publish.roundRobinSendSuccess', {
                                current: rrIdx + 1,
                                total: rrTotal,
                                partition: res.partition ?? '-',
                                offset: res.baseOffset ?? '-'
                            })
                        )
                    } else {
                        message.success(
                            t('publish.sendSuccess', {
                                partition: res.partition ?? '-',
                                offset: res.baseOffset ?? '-'
                            })
                        )
                    }
                }
                return true
            } catch (e) {
                setErrCount((c) => c + 1)
                if (!silent) {
                    message.error(t('publish.sendError', { msg: (e as Error).message }))
                }
                return false
            } finally {
                if (!silent) setSending(false)
            }
        },
        [message, t]
    )

    const scheduleNextTick = useCallback(() => {
        if (!runningRef.current) return
        const cur = latestRef.current

        let delayMs = 5000
        if (cur.scheduleMode === 'interval') {
            delayMs = Math.max(1, cur.intervalSeconds) * 1000
        } else {
            const next = getNextCronRun(cur.cronExpr, new Date())
            if (!next) {
                stopSchedule()
                message.error(t('publish.cronInvalid'))
                return
            }
            delayMs = Math.max(200, next.getTime() - Date.now())
        }

        timerRef.current = setTimeout(async () => {
            if (!runningRef.current) return
            await doSend(true)
            scheduleNextTick()
        }, delayMs)
    }, [doSend, message, stopSchedule, t])

    const startSchedule = () => {
        if (format === 'json') {
            let parsed: unknown
            try {
                parsed = JSON.parse(payloadValue)
            } catch (e) {
                message.error(t('publish.invalidJson', { msg: (e as Error).message }))
                return
            }
            if (roundRobin) {
                if (!Array.isArray(parsed)) {
                    message.error(t('publish.roundRobinMustBeArray'))
                    return
                }
                if (parsed.length === 0) {
                    message.warning(t('publish.roundRobinEmptyArray'))
                    return
                }
            }
        }
        if (!payloadValue) {
            message.warning(t('publish.emptyValue'))
            return
        }
        if (scheduleMode === 'cron' && !validateCronExpression(cronExpr)) {
            message.error(t('publish.cronInvalid'))
            return
        }
        runningRef.current = true
        setScheduleRunning(true)
        scheduleNextTick()
    }

    const beautifyJson = () => {
        try {
            const parsed = JSON.parse(payloadValue)
            setPayloadValue(JSON.stringify(parsed, null, 4))
        } catch (e) {
            message.error(t('publish.invalidJson', { msg: (e as Error).message }))
        }
    }

    const editorTheme = themeStyle === 'dark' ? 'monokai' : 'github'

    return (
        <Card
            size="small"
            className="ks-publish-enter"
            style={{
                height: '100%',
                width: '100%',
                display: 'flex',
                flexDirection: 'column',
                borderColor: 'var(--ks-border-subtle)',
                overflow: 'hidden'
            }}
            styles={{
                body: {
                    flex: 1,
                    minHeight: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                    overflow: 'auto',
                    padding: 12
                }
            }}
            title={
                <div
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8
                    }}
                >
                    <Space size={6}>
                        <SendOutlined style={{ color: token.colorPrimary }} />
                        <Typography.Text strong>{t('publish.title')}</Typography.Text>
                        <Tag
                            bordered={false}
                            className="ks-mono"
                            style={{
                                color: token.colorPrimary,
                                background: 'var(--ks-brand-soft)',
                                fontSize: 11,
                                marginInlineEnd: 0
                            }}
                        >
                            {topicName}
                        </Tag>
                    </Space>
                    <Space size={4}>
                        <Tooltip title={t('publish.dockRight')}>
                            <Button
                                size="small"
                                type={dockDirection === 'right' ? 'primary' : 'text'}
                                ghost={dockDirection === 'right'}
                                icon={<BorderRightOutlined />}
                                onClick={() => onToggleDock('right')}
                            />
                        </Tooltip>
                        <Tooltip title={t('publish.dockBottom')}>
                            <Button
                                size="small"
                                type={dockDirection === 'bottom' ? 'primary' : 'text'}
                                ghost={dockDirection === 'bottom'}
                                icon={<BorderBottomOutlined />}
                                onClick={() => onToggleDock('bottom')}
                            />
                        </Tooltip>
                        <Tooltip title={t('publish.close')}>
                            <Button
                                size="small"
                                type="text"
                                icon={<CloseOutlined />}
                                onClick={() => {
                                    stopSchedule()
                                    onClose()
                                }}
                            />
                        </Tooltip>
                    </Space>
                </div>
            }
        >
            {/* Meta row: Key, Partition, Format */}
            <Space size={8} wrap align="center" style={{ flexShrink: 0 }}>
                <Input
                    size="small"
                    className="ks-mono"
                    value={msgKey}
                    onChange={(e) => setMsgKey(e.target.value)}
                    placeholder={t('publish.keyPlaceholder')}
                    prefix={
                        <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                            Key:
                        </Typography.Text>
                    }
                    style={{ width: 170 }}
                />
                <Space size={4}>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        {t('publish.partition')}:
                    </Typography.Text>
                    <InputNumber
                        size="small"
                        min={0}
                        precision={0}
                        value={partition}
                        onChange={(v) => setPartition(v)}
                        placeholder={t('publish.partitionAuto')}
                        style={{ width: 76 }}
                    />
                </Space>
                <Segmented
                    size="small"
                    value={format}
                    onChange={(v) => setFormat(v as PayloadFormat)}
                    options={[
                        { label: t('publish.formatJson'), value: 'json' },
                        { label: t('publish.formatString'), value: 'string' }
                    ]}
                />
                {format === 'json' && (
                    <>
                        <Tooltip title={t('publish.beautifyJson')}>
                            <Button
                                size="small"
                                type="text"
                                icon={<FormatPainterOutlined />}
                                onClick={beautifyJson}
                            />
                        </Tooltip>
                        <Tooltip title={t('publish.roundRobinTip')}>
                            <Checkbox
                                checked={roundRobin}
                                onChange={(e) => {
                                    setRoundRobin(e.target.checked)
                                    roundRobinIndexRef.current = 0
                                    setRoundRobinIndex(0)
                                }}
                                style={{ fontSize: 12, userSelect: 'none' }}
                            >
                                {t('publish.roundRobin')}
                            </Checkbox>
                        </Tooltip>
                    </>
                )}
            </Space>

            {/* Editor area */}
            <div
                style={{
                    flex: 1,
                    minHeight: 130,
                    borderRadius: 8,
                    overflow: 'hidden',
                    border: '1px solid var(--ks-border-subtle)'
                }}
            >
                <AceEditor
                    name={`publish-editor-${clusterId}-${topicName}`}
                    mode={format === 'json' ? 'json' : 'text'}
                    theme={editorTheme}
                    value={payloadValue}
                    onChange={setPayloadValue}
                    width="100%"
                    height="100%"
                    className="common-scroll-container"
                    setOptions={{
                        tabSize: 4,
                        fontSize: 12,
                        showPrintMargin: false,
                        useWorker: false
                    }}
                />
            </div>

            {/* Action bar */}
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 8,
                    flexShrink: 0
                }}
            >
                <Space size={6} wrap>
                    <span className="ks-stats-pill">
                        {t('publish.sentCount', { count: sentCount })}
                    </span>
                    {roundRobinMeta &&
                        (roundRobinMeta.valid ? (
                            <span
                                className="ks-stats-pill"
                                style={{
                                    color: token.colorPrimary,
                                    background: 'var(--ks-brand-soft)'
                                }}
                            >
                                {t('publish.roundRobinNext', {
                                    current: (roundRobinIndex % roundRobinMeta.total) + 1,
                                    total: roundRobinMeta.total
                                })}
                            </span>
                        ) : (
                            <Tag color="warning" style={{ marginInlineEnd: 0 }}>
                                {roundRobinMeta.reason === 'empty'
                                    ? t('publish.roundRobinEmptyArray')
                                    : t('publish.roundRobinMustBeArray')}
                            </Tag>
                        ))}
                    {errCount > 0 && (
                        <Tag color="error" style={{ marginInlineEnd: 0 }}>
                            {t('publish.errCount', { count: errCount })}
                        </Tag>
                    )}
                    {lastSentAt && (
                        <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                            {t('publish.lastSent', {
                                time: DateTime.fromMillis(lastSentAt).toFormat('HH:mm:ss')
                            })}
                        </Typography.Text>
                    )}
                </Space>
                <Button
                    className="ks-action-btn"
                    type="primary"
                    size="small"
                    loading={sending}
                    icon={<SendOutlined />}
                    onClick={() => doSend(false)}
                >
                    {t('publish.sendNow')}
                </Button>
            </div>

            <Divider style={{ margin: '2px 0' }} />

            {/* Scheduled Publish */}
            <div
                style={{
                    flexShrink: 0,
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'var(--ks-surface-subtle)',
                    border: '1px solid var(--ks-border-subtle)'
                }}
            >
                <div
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginBottom: 8,
                        gap: 8
                    }}
                >
                    <Space size={6}>
                        <ClockCircleOutlined style={{ color: token.colorPrimary }} />
                        <Typography.Text strong style={{ fontSize: 12 }}>
                            {t('publish.scheduleTitle')}
                        </Typography.Text>
                        <span className="ks-stats-pill" style={{ padding: '1px 8px', fontSize: 11 }}>
                            <span
                                className={`ks-status-dot ${scheduleRunning ? 'live' : 'idle'}`}
                                style={{ width: 6, height: 6 }}
                            />
                            {scheduleRunning
                                ? t('publish.scheduleRunning')
                                : t('publish.scheduleStopped')}
                        </span>
                    </Space>

                    {scheduleRunning ? (
                        <Button
                            className="ks-action-btn"
                            danger
                            size="small"
                            icon={<PauseCircleOutlined />}
                            onClick={stopSchedule}
                        >
                            {t('publish.stopSchedule')}
                        </Button>
                    ) : (
                        <Button
                            className="ks-action-btn"
                            size="small"
                            type="primary"
                            ghost
                            icon={<PlayCircleOutlined />}
                            onClick={startSchedule}
                        >
                            {t('publish.startSchedule')}
                        </Button>
                    )}
                </div>

                <Space size={8} wrap align="center" style={{ width: '100%' }}>
                    <Segmented
                        size="small"
                        disabled={scheduleRunning}
                        value={scheduleMode}
                        onChange={(v) => setScheduleMode(v as ScheduleMode)}
                        options={[
                            { label: t('publish.modeInterval'), value: 'interval' },
                            { label: t('publish.modeCron'), value: 'cron' }
                        ]}
                    />

                    {scheduleMode === 'interval' ? (
                        <Space size={6}>
                            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                {t('publish.intervalSeconds')}:
                            </Typography.Text>
                            <InputNumber
                                size="small"
                                min={1}
                                max={86400}
                                precision={0}
                                disabled={scheduleRunning}
                                value={intervalSeconds}
                                onChange={(v) => setIntervalSeconds(v || 1)}
                                style={{ width: 76 }}
                            />
                        </Space>
                    ) : (
                        <Tooltip title={t('publish.cronHint')}>
                            <Input
                                size="small"
                                className="ks-mono"
                                disabled={scheduleRunning}
                                value={cronExpr}
                                status={!cronValid ? 'error' : undefined}
                                onChange={(e) => setCronExpr(e.target.value)}
                                placeholder={t('publish.cronPlaceholder')}
                                style={{ width: 200 }}
                            />
                        </Tooltip>
                    )}
                </Space>

                {scheduleMode === 'cron' && (
                    <div style={{ marginTop: 6 }}>
                        {cronValid && nextCronRun ? (
                            <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                                {t('publish.nextRun', {
                                    time: DateTime.fromJSDate(nextCronRun).toFormat(
                                        'yyyy-LL-dd HH:mm:ss'
                                    )
                                })}
                            </Typography.Text>
                        ) : (
                            <Typography.Text type="danger" style={{ fontSize: 11 }}>
                                {t('publish.cronInvalid')}
                            </Typography.Text>
                        )}
                    </div>
                )}
            </div>
        </Card>
    )
}
