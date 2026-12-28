import '../../assets/topic.css'
import useTopicMessages from '@renderer/hooks/useTopicMessages'
import { actions } from '@renderer/redux/actions'
import kafkaUtil from '@renderer/util/KafkaUtil'
import {
    ContentMatchMode,
    FetchQueryMode,
    IKafkaMessage,
    KafkaActionPayloadFetchMessage,
    KafkaActionResultFetchMessage,
    KafkaActionResultStartConsumer
} from '@shared/types'
import {
    Button,
    Card,
    DatePicker,
    Dropdown,
    Input,
    InputNumber,
    Modal,
    Pagination,
    Segmented,
    Select,
    Space,
    Table,
    TableProps,
    Tag,
    Tooltip,
    Typography,
    App as AntApp,
    theme
} from 'antd'
import {
    ClearOutlined,
    ControlOutlined,
    DownloadOutlined,
    FileExcelOutlined,
    FileTextOutlined,
    FilterOutlined,
    LineChartOutlined,
    TableOutlined,
    PauseCircleOutlined,
    RadarChartOutlined,
    SearchOutlined,
    SendOutlined,
    StopOutlined,
    UploadOutlined
} from '@ant-design/icons'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { useParams } from 'react-router'
import _ from 'lodash'
import { DateTime } from 'luxon'
import { ResizeCallbackData } from 'react-resizable'
import ResizableTitle from './ResizableTitle'
import { ColumnsType } from 'antd/es/table'
import MessageDetail from './MessageDetail'
import PublishPanel from './PublishPanel'
import MessageChartPanel from './MessageChartPanel'
import ExportModal from './ExportModal'
import { exportMessagesToCsv, exportMessagesToXlsx } from '@renderer/util/exportUtil'
import { useI18n } from '@renderer/i18n/useI18n'
import { RootState } from '@renderer/redux/store'
import { PublishDockDirection } from '@renderer/redux/slice/SettingsSlice'

type QueryStatus = 'ready' | 'fetching' | 'completed' | 'canceled' | 'timeout' | 'error' | 'live'

export default function TopicMain() {
    const { clusterId, topicName } = useParams<{ clusterId: string; topicName: string }>()
    const numericClusterId = parseInt(clusterId as string, 10)
    const messages = useTopicMessages(numericClusterId, topicName as string)
    const settings = useSelector((state: RootState) => state.settings)
    const { message } = AntApp.useApp()
    const { t } = useI18n()
    const { token } = theme.useToken()

    const [filteredMessages, setFilteredMessages] = useState<IKafkaMessage[]>([])
    const [detailRecord, setDetailRecord] = useState<IKafkaMessage | null>(null)
    const [detailModeOpen, setDetailModeOpen] = useState(false)
    const [exportModalOpen, setExportModalOpen] = useState(false)
    const [fetchLoading, setFetchLoading] = useState(false)
    const [liveActive, setLiveActive] = useState(false)
    const [liveStarting, setLiveStarting] = useState(false)
    const [publishOpen, setPublishOpen] = useState(false)
    const [viewMode, setViewMode] = useState<'table' | 'chart'>('table')
    const [queryStatus, setQueryStatus] = useState<QueryStatus>('ready')
    const [lastElapsedMs, setLastElapsedMs] = useState<number | null>(null)
    const [countAnimKey, setCountAnimKey] = useState(0)
    const currentRequestIdRef = useRef<string | null>(null)

    // Resizable split-pane state
    const splitContainerRef = useRef<HTMLDivElement | null>(null)
    const [publishSizePct, setPublishSizePct] = useState(38) // % width (right) or % height (bottom)
    const [isDraggingSplit, setIsDraggingSplit] = useState(false)

    const [payload, setPayload] = useState<KafkaActionPayloadFetchMessage>({
        action: 'fetch-message',
        queryMode: 'count',
        direction: 'latest',
        count: 500,
        matchMode: 'contains',
        matchPattern: '',
        topic: topicName as string,
        clusterId: numericClusterId
    })

    const [searchOptions, setSearchOptions] = useState<{
        key: string
        value: string
        startTime: number
        endTime: number
    }>({ key: '', value: '', startTime: 0, endTime: 0 })

    const [currentPage, setCurrentPage] = useState(1)
    const [pageSize, setPageSize] = useState(50)

    const [colWidths, setColWidths] = useState<Record<string, number>>({
        partition: 76,
        offset: 96,
        key: 140,
        timestamp: 158,
        control: 52
    })

    const dispatch = useDispatch()
    const dockDirection = settings.publishDock

    // Stop live consumer helper
    const stopLiveConsumer = useCallback(
        async (targetClusterId: number, targetTopic: string, silent = false) => {
            try {
                await window.api.callKafkaAction({
                    action: 'stop-consumer',
                    clusterId: targetClusterId,
                    topic: targetTopic
                })
                if (!silent) {
                    message.info(t('topic.liveStopped'))
                }
            } catch {
                // ignore stop errors on unmount
            }
        },
        [message, t]
    )

    // Clean up live consumer on topic switch or unmount
    useEffect(() => {
        const cId = numericClusterId
        const tName = topicName as string
        return () => {
            stopLiveConsumer(cId, tName, true)
        }
    }, [numericClusterId, topicName, stopLiveConsumer])

    const toggleLiveMonitor = useCallback(async () => {
        if (liveActive) {
            setLiveActive(false)
            setQueryStatus('ready')
            await stopLiveConsumer(numericClusterId, topicName as string, false)
            return
        }

        setLiveStarting(true)
        try {
            const res = (await window.api.callKafkaAction({
                action: 'start-consumer',
                clusterId: numericClusterId,
                topic: topicName as string
            })) as KafkaActionResultStartConsumer
            if (!res.sucess) {
                message.error(t('topic.liveError', { msg: res.errMsg || 'Unknown' }))
                return
            }
            setLiveActive(true)
            setQueryStatus('live')
            message.success(
                t('topic.liveStarted', { max: settings.maxLiveMessages.toLocaleString() })
            )
        } catch (e) {
            message.error(t('topic.liveError', { msg: (e as Error).message }))
        } finally {
            setLiveStarting(false)
        }
    }, [liveActive, numericClusterId, topicName, settings.maxLiveMessages, stopLiveConsumer, message, t])

    // Split-pane drag handler
    const onSplitterMouseDown = useCallback(
        (e: React.MouseEvent) => {
            e.preventDefault()
            setIsDraggingSplit(true)

            const onMouseMove = (moveEvt: MouseEvent) => {
                const container = splitContainerRef.current
                if (!container) return
                const rect = container.getBoundingClientRect()
                if (dockDirection === 'right') {
                    const publishWidth = rect.right - moveEvt.clientX
                    const pct = (publishWidth / rect.width) * 100
                    setPublishSizePct(Math.max(22, Math.min(68, pct)))
                } else {
                    const publishHeight = rect.bottom - moveEvt.clientY
                    const pct = (publishHeight / rect.height) * 100
                    setPublishSizePct(Math.max(22, Math.min(68, pct)))
                }
            }

            const onMouseUp = () => {
                setIsDraggingSplit(false)
                document.removeEventListener('mousemove', onMouseMove)
                document.removeEventListener('mouseup', onMouseUp)
            }

            document.addEventListener('mousemove', onMouseMove)
            document.addEventListener('mouseup', onMouseUp)
        },
        [dockDirection]
    )

    const handleDockChange = (dir: PublishDockDirection) => {
        dispatch(actions.settings.updateSettings({ publishDock: dir }))
    }

    const handleResize =
        (key: string) =>
        (__: React.SyntheticEvent, { size }: ResizeCallbackData) => {
            setColWidths((prev) => ({
                ...prev,
                [key]: Math.max(48, size.width)
            }))
        }

    const baseColumns: TableProps<IKafkaMessage>['columns'] = useMemo(
        () => [
            {
                title: (
                    <span
                        style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                    >
                        {t('topic.colPartition')}
                    </span>
                ),
                dataIndex: 'partition',
                key: 'partition',
                width: colWidths.partition,
                align: 'center',
                sorter: (a, b) => a.partition - b.partition,
                render: (v: number) => (
                    <Tag className="ks-mono" bordered={false} style={{ marginInlineEnd: 0 }}>
                        {v}
                    </Tag>
                )
            },
            {
                title: (
                    <span
                        style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                    >
                        {t('topic.colOffset')}
                    </span>
                ),
                dataIndex: 'offset',
                key: 'offset',
                width: colWidths.offset,
                align: 'right',
                sortDirections: ['ascend', 'descend'],
                sorter: (a, b) => a.offset - b.offset,
                render: (v: number) => <span className="ks-mono">{v}</span>
            },
            {
                title: (
                    <span
                        style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                    >
                        {t('topic.colKey')}
                    </span>
                ),
                dataIndex: 'key',
                key: 'key',
                sortDirections: ['ascend', 'descend'],
                width: colWidths.key,
                render: (key: string) => (
                    <div className="ks-message-cell ks-mono">
                        <Tooltip title={key}>{key}</Tooltip>
                    </div>
                )
            },
            {
                title: (
                    <span
                        style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                    >
                        {t('topic.colValue')}
                    </span>
                ),
                dataIndex: 'value',
                key: 'value',
                render: (value: string) => <div className="ks-message-cell ks-mono">{value}</div>
            },
            {
                title: (
                    <span
                        style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                    >
                        {t('topic.colTimestamp')}
                    </span>
                ),
                dataIndex: 'timestamp',
                key: 'timestamp',
                sortDirections: ['ascend', 'descend'],
                sorter: (a, b) => a.timestamp - b.timestamp,
                width: colWidths.timestamp,
                render: (value: number) => (
                    <span
                        className="ks-mono"
                        style={{
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            fontSize: 12
                        }}
                    >
                        {DateTime.fromMillis(value).toFormat('yyyy-LL-dd HH:mm:ss')}
                    </span>
                )
            },
            {
                title: <ControlOutlined />,
                key: 'control',
                width: colWidths.control,
                align: 'center',
                render: (__, record: IKafkaMessage) => (
                    <Tooltip title={t('topic.viewDetail')}>
                        <Button
                            className="ks-action-btn"
                            type="text"
                            size="small"
                            icon={<SearchOutlined />}
                            onClick={() => {
                                setDetailRecord(record)
                                setDetailModeOpen(true)
                            }}
                        />
                    </Tooltip>
                )
            }
        ],
        [colWidths, t]
    )

    const mergedColumns = baseColumns.map((col) => ({
        ...col,
        onHeaderCell: (column: ColumnsType<IKafkaMessage>[number]) => ({
            width: column?.width,
            onResize: col.key && col.key !== 'value' ? handleResize(String(col.key)) : undefined
        })
    }))

    const components: TableProps<IKafkaMessage>['components'] = {
        header: {
            cell: ResizableTitle
        }
    }

    const closeDetailMode = () => {
        setDetailRecord(null)
        setDetailModeOpen(false)
    }

    const handleExport = (fmt: 'csv' | 'xlsx') => {
        if (filteredMessages.length === 0) {
            message.warning(t('export.empty'))
            return
        }
        if (fmt === 'csv') {
            exportMessagesToCsv(filteredMessages, topicName as string)
        } else {
            exportMessagesToXlsx(filteredMessages, topicName as string)
        }
        message.success(
            t('export.success', {
                count: filteredMessages.length,
                format: fmt.toUpperCase()
            })
        )
    }

    const fetchMessages = useCallback(async () => {
        if (liveActive) return
        if (payload.queryMode === 'timestamp' && !payload.targetTimestamp) {
            message.warning(t('topic.warnSelectTimestamp'))
            return
        }
        if (payload.queryMode === 'content') {
            if (!payload.matchPattern) {
                message.warning(t('topic.warnEnterPattern'))
                return
            }
            if (payload.matchMode === 'regex') {
                try {
                    new RegExp(payload.matchPattern)
                } catch (e) {
                    message.error(t('topic.errInvalidRegex', { msg: (e as Error).message }))
                    return
                }
            }
        }

        const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        currentRequestIdRef.current = requestId
        const clientStart = Date.now()
        const safeCount = Math.min(Math.max(1, payload.count || 1), settings.maxQueryCount)

        try {
            setFetchLoading(true)
            setQueryStatus('fetching')
            const data = (await window.api.callKafkaAction({
                ...payload,
                count: safeCount,
                timeoutSeconds: settings.queryTimeoutSeconds,
                requestId
            })) as KafkaActionResultFetchMessage

            const fetched = (data.messages || []) as IKafkaMessage[]
            const elapsed = data.elapsedMs ?? Date.now() - clientStart
            setLastElapsedMs(elapsed)

            if (data.timeout) {
                setQueryStatus('timeout')
                message.warning(data.errMsg || t('topic.warnTimeout'))
            } else if (data.canceled) {
                setQueryStatus('canceled')
                message.info(t('topic.infoCanceled'))
            } else if (!data.sucess) {
                setQueryStatus('error')
                message.error(data.errMsg || t('topic.errFetch', { msg: 'Unknown' }))
            } else {
                setQueryStatus('completed')
                message.success(t('topic.fetchSuccess', { count: fetched.length }))
            }

            dispatch(
                actions.kafkaMessage.initMessage({
                    topicId: kafkaUtil.buildTopicId(numericClusterId, topicName as string),
                    message: fetched
                })
            )
            setCountAnimKey((k) => k + 1)
        } catch (e) {
            setQueryStatus('error')
            message.error(t('topic.errFetch', { msg: (e as Error).message }))
        } finally {
            if (currentRequestIdRef.current === requestId) {
                currentRequestIdRef.current = null
            }
            setFetchLoading(false)
        }
    }, [
        liveActive,
        payload,
        settings.maxQueryCount,
        settings.queryTimeoutSeconds,
        numericClusterId,
        topicName,
        dispatch,
        message,
        t
    ])

    const cancelFetch = useCallback(async () => {
        const requestId = currentRequestIdRef.current
        if (!requestId) return
        try {
            await window.api.callKafkaAction({
                action: 'cancel-fetch',
                clusterId: numericClusterId,
                requestId
            })
        } catch (e) {
            message.error(t('topic.errCancel', { msg: (e as Error).message }))
        }
    }, [numericClusterId, message, t])

    const setPayloadValue = (
        v: number | string | undefined,
        key: keyof KafkaActionPayloadFetchMessage
    ) => {
        setPayload((pre) => ({
            ...pre,
            [key]: v
        }))
    }

    const setSearchOptionsValue = (v: number[] | string, key: 'key' | 'value' | 'timeRange') => {
        if (key === 'value') {
            setSearchOptions((pre) => ({
                ...pre,
                value: (v as string) || ''
            }))
        } else if (key === 'key') {
            setSearchOptions((pre) => ({
                ...pre,
                key: (v as string) || ''
            }))
        } else {
            if (v && v.length > 1 && _.isNumber(v[0]) && _.isNumber(v[1])) {
                setSearchOptions((pre) => ({
                    ...pre,
                    startTime: v[0] as number,
                    endTime: v[1] as number
                }))
            } else {
                setSearchOptions((pre) => ({
                    ...pre,
                    startTime: 0,
                    endTime: 0
                }))
            }
        }
    }

    const hasActiveFilter = Boolean(
        searchOptions.key ||
            searchOptions.value ||
            (searchOptions.startTime && searchOptions.endTime)
    )

    const clearFilters = () => {
        setSearchOptions({ key: '', value: '', startTime: 0, endTime: 0 })
    }

    const filterMessages = useCallback(() => {
        let result = [...messages]
        if (searchOptions.key) {
            result = result.filter((msg) =>
                msg.key?.toLowerCase().includes(searchOptions.key.toLowerCase())
            )
        }
        if (searchOptions.value) {
            result = result.filter((msg) =>
                msg.value?.toLowerCase().includes(searchOptions.value.toLowerCase())
            )
        }
        if (searchOptions.startTime && searchOptions.endTime) {
            result = result.filter((msg) => {
                const msgTime = msg.timestamp
                return msgTime >= searchOptions.startTime && msgTime <= searchOptions.endTime
            })
        }
        setFilteredMessages(result)
    }, [messages, searchOptions])

    useEffect(() => {
        filterMessages()
    }, [messages, filterMessages])

    useEffect(() => {
        const maxPage = Math.max(1, Math.ceil(filteredMessages.length / pageSize))
        if (currentPage > maxPage) {
            setCurrentPage(1)
        }
    }, [filteredMessages.length, pageSize, currentPage])

    useEffect(() => {
        setPayload((pre) => ({
            ...pre,
            clusterId: numericClusterId,
            topic: topicName!
        }))
        setQueryStatus('ready')
        setLastElapsedMs(null)
        setLiveActive(false)
    }, [numericClusterId, topicName])

    // Clamp query count when maxQueryCount setting shrinks
    useEffect(() => {
        setPayload((pre) =>
            pre.count > settings.maxQueryCount ? { ...pre, count: settings.maxQueryCount } : pre
        )
    }, [settings.maxQueryCount])

    const statusMeta = useMemo(() => {
        switch (queryStatus) {
            case 'live':
                return { dotClass: 'live', label: t('topic.statusLive'), isLive: true }
            case 'fetching':
                return { dotClass: 'fetching', label: t('topic.statusFetching'), isLive: false }
            case 'completed':
                return { dotClass: 'live', label: t('topic.statusCompleted'), isLive: false }
            case 'canceled':
                return { dotClass: 'idle', label: t('topic.statusCanceled'), isLive: false }
            case 'timeout':
                return { dotClass: 'fetching', label: t('topic.statusTimeout'), isLive: false }
            case 'error':
                return { dotClass: 'error', label: t('topic.statusCanceled'), isLive: false }
            default:
                return { dotClass: 'idle', label: t('topic.statusReady'), isLive: false }
        }
    }, [queryStatus, t])

    const formattedElapsed =
        lastElapsedMs !== null
            ? lastElapsedMs >= 1000
                ? `${(lastElapsedMs / 1000).toFixed(2)}s`
                : `${lastElapsedMs}ms`
            : null

    const queryInputsDisabled = fetchLoading || liveActive

    const isRightDock = dockDirection === 'right'

    return (
        <div
            ref={splitContainerRef}
            className="ks-page-enter"
            style={{
                display: 'flex',
                flexDirection: isRightDock ? 'row' : 'column',
                height: '100%',
                width: '100%',
                overflow: 'hidden'
            }}
        >
            {/* Main Query & Table Pane */}
            <div
                style={{
                    flex: 1,
                    minWidth: 0,
                    minHeight: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                    gap: 12
                }}
            >
                {/* Top Query Controls */}
                <Card
                    size="small"
                    style={{
                        flexShrink: 0,
                        borderColor: 'var(--ks-border-subtle)',
                        background: 'var(--ks-surface-subtle)'
                    }}
                >
                    <div
                        style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10
                        }}
                    >
                        <Space size={10} align="center" wrap>
                            <Space size={6} align="center">
                                <Typography.Text strong>{t('topic.queryMode')}:</Typography.Text>
                                <Select
                                    size="small"
                                    value={payload.queryMode}
                                    disabled={queryInputsDisabled}
                                    onChange={(v: FetchQueryMode) =>
                                        setPayloadValue(v, 'queryMode')
                                    }
                                    style={{ width: 124 }}
                                    options={[
                                        { value: 'count', label: t('topic.modeCount') },
                                        { value: 'timestamp', label: t('topic.modeTime') },
                                        { value: 'content', label: t('topic.modeContent') }
                                    ]}
                                />
                            </Space>

                            {payload.queryMode === 'timestamp' && (
                                <Space size={6} align="center">
                                    <Typography.Text strong>{t('topic.time')}:</Typography.Text>
                                    <DatePicker
                                        size="small"
                                        showTime
                                        disabled={queryInputsDisabled}
                                        onChange={(date) =>
                                            setPayloadValue(
                                                date ? date.valueOf() : undefined,
                                                'targetTimestamp'
                                            )
                                        }
                                    />
                                </Space>
                            )}

                            {payload.queryMode === 'content' && (
                                <>
                                    <Space size={6} align="center">
                                        <Typography.Text strong>{t('topic.match')}:</Typography.Text>
                                        <Select
                                            size="small"
                                            value={payload.matchMode}
                                            disabled={queryInputsDisabled}
                                            onChange={(v: ContentMatchMode) =>
                                                setPayloadValue(v, 'matchMode')
                                            }
                                            style={{ width: 96 }}
                                            options={[
                                                {
                                                    value: 'contains',
                                                    label: t('topic.matchContains')
                                                },
                                                { value: 'regex', label: t('topic.matchRegex') }
                                            ]}
                                        />
                                    </Space>
                                    <Space size={6} align="center">
                                        <Typography.Text strong>
                                            {t('topic.keyword')}:
                                        </Typography.Text>
                                        <Input
                                            size="small"
                                            disabled={queryInputsDisabled}
                                            value={payload.matchPattern}
                                            placeholder={
                                                payload.matchMode === 'regex'
                                                    ? t('topic.enterRegex')
                                                    : t('topic.enterKeyword')
                                            }
                                            style={{ width: 160 }}
                                            onChange={(e) =>
                                                setPayloadValue(e.target.value, 'matchPattern')
                                            }
                                        />
                                    </Space>
                                </>
                            )}

                            <Space size={6} align="center">
                                <Typography.Text strong>
                                    {payload.queryMode === 'content'
                                        ? t('topic.matchCount')
                                        : t('topic.countPerPartition')}
                                    :
                                </Typography.Text>
                                <InputNumber
                                    size="small"
                                    disabled={queryInputsDisabled}
                                    value={payload.count}
                                    min={1}
                                    max={settings.maxQueryCount}
                                    precision={0}
                                    onChange={(v) => setPayloadValue(v as number, 'count')}
                                    style={{ width: 92 }}
                                />
                            </Space>

                            <Space size={6} align="center">
                                <Typography.Text strong>{t('topic.direction')}:</Typography.Text>
                                <Select
                                    size="small"
                                    disabled={queryInputsDisabled}
                                    value={payload.direction}
                                    onChange={(v) => setPayloadValue(v as string, 'direction')}
                                    style={{ width: 88 }}
                                    options={[
                                        { value: 'latest', label: t('topic.latest') },
                                        { value: 'oldest', label: t('topic.oldest') }
                                    ]}
                                />
                            </Space>
                        </Space>

                        {/* Action Buttons: [Live Monitor] [Fetch] [Publish] */}
                        <Space size={8} wrap>
                            <Button
                                className="ks-action-btn"
                                size="small"
                                danger={liveActive}
                                type={liveActive ? 'primary' : 'default'}
                                loading={liveStarting}
                                disabled={fetchLoading}
                                icon={
                                    liveActive ? <PauseCircleOutlined /> : <RadarChartOutlined />
                                }
                                onClick={toggleLiveMonitor}
                            >
                                {liveActive ? t('topic.stopLive') : t('topic.liveMonitor')}
                            </Button>

                            <Button
                                className="ks-action-btn"
                                type="primary"
                                size="small"
                                loading={fetchLoading}
                                disabled={liveActive}
                                icon={<SendOutlined />}
                                onClick={fetchMessages}
                            >
                                {t('topic.fetch')}
                            </Button>

                            {fetchLoading && (
                                <Button
                                    className="ks-action-btn"
                                    danger
                                    size="small"
                                    icon={<StopOutlined />}
                                    onClick={cancelFetch}
                                >
                                    {t('topic.stop')}
                                </Button>
                            )}

                            <Button
                                className="ks-action-btn"
                                size="small"
                                type={publishOpen ? 'primary' : 'default'}
                                ghost={publishOpen}
                                icon={<UploadOutlined />}
                                onClick={() => setPublishOpen((v) => !v)}
                            >
                                {t('publish.toggleBtn')}
                            </Button>
                        </Space>
                    </div>
                </Card>

                {/* Filter & Query Result Stats Card (always enabled even during Live Monitor) */}
                <Card
                    size="small"
                    style={{ flexShrink: 0, borderColor: 'var(--ks-border-subtle)' }}
                    title={
                        <div
                            style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8
                            }}
                        >
                            <Space size={8} wrap>
                                <FilterOutlined style={{ color: token.colorPrimary }} />
                                <Typography.Text strong>{t('topic.filterTitle')}</Typography.Text>
                                <Tag
                                    key="topic-value"
                                    className="ks-mono"
                                    bordered={false}
                                    style={{
                                        color: token.colorPrimary,
                                        background: 'var(--ks-brand-soft)',
                                        fontWeight: 600
                                    }}
                                >
                                    {topicName}
                                </Tag>
                            </Space>

                            <Space size={8} wrap>
                                <span
                                    className={`ks-stats-pill${statusMeta.isLive ? ' live' : ''}`}
                                >
                                    <span className={`ks-status-dot ${statusMeta.dotClass}`} />
                                    <span>{statusMeta.label}</span>
                                </span>
                                <span className="ks-stats-pill highlight">
                                    <span>{t('topic.totalFetched')}:</span>
                                    <span key={countAnimKey} className="ks-count-pop ks-mono">
                                        {messages.length.toLocaleString()}
                                    </span>
                                    {liveActive && (
                                        <Typography.Text
                                            type="secondary"
                                            style={{ fontSize: 11, fontWeight: 400 }}
                                        >
                                            ({t('topic.liveLimitTip', {
                                                max: settings.maxLiveMessages.toLocaleString()
                                            })}
                                            )
                                        </Typography.Text>
                                    )}
                                </span>
                                {hasActiveFilter && (
                                    <span className="ks-stats-pill">
                                        <span>{t('topic.filteredShown')}:</span>
                                        <strong className="ks-mono">
                                            {filteredMessages.length.toLocaleString()} /{' '}
                                            {messages.length.toLocaleString()}
                                        </strong>
                                    </span>
                                )}
                                {!liveActive && formattedElapsed && (
                                    <span className="ks-stats-pill">
                                        <span>{t('topic.queryElapsed')}:</span>
                                        <strong className="ks-mono">{formattedElapsed}</strong>
                                    </span>
                                )}
                                <Segmented
                                    size="small"
                                    value={viewMode}
                                    onChange={(v) => setViewMode(v as 'table' | 'chart')}
                                    options={[
                                        {
                                            label: t('chart.viewTable'),
                                            value: 'table',
                                            icon: <TableOutlined />
                                        },
                                        {
                                            label: t('chart.viewChart'),
                                            value: 'chart',
                                            icon: <LineChartOutlined />
                                        }
                                    ]}
                                />
                                <Dropdown
                                    menu={{
                                        items: [
                                            {
                                                key: 'csv',
                                                icon: <FileTextOutlined />,
                                                label: t('export.csv'),
                                                onClick: () => handleExport('csv')
                                            },
                                            {
                                                key: 'xlsx',
                                                icon: <FileExcelOutlined style={{ color: '#10b981' }} />,
                                                label: t('export.xlsx'),
                                                onClick: () => handleExport('xlsx')
                                            },
                                            {
                                                type: 'divider'
                                            },
                                            {
                                                key: 'custom',
                                                icon: <FilterOutlined />,
                                                label: t('export.customMenu'),
                                                onClick: () => {
                                                    if (filteredMessages.length === 0) {
                                                        message.warning(t('export.empty'))
                                                        return
                                                    }
                                                    setExportModalOpen(true)
                                                }
                                            }
                                        ]
                                    }}
                                >
                                    <Button
                                        size="small"
                                        icon={<DownloadOutlined />}
                                        disabled={filteredMessages.length === 0}
                                    >
                                        {t('export.button')}
                                    </Button>
                                </Dropdown>
                            </Space>
                        </div>
                    }
                >
                    <div
                        style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10
                        }}
                    >
                        <div
                            className="common-scroll-container"
                            style={{
                                display: 'flex',
                                flexWrap: 'nowrap',
                                alignItems: 'center',
                                gap: 10,
                                overflowX: 'auto',
                                maxWidth: '100%',
                                paddingBottom: 2
                            }}
                        >
                            <Space size={6} style={{ flexShrink: 0 }}>
                                <Typography.Text type="secondary" style={{ whiteSpace: 'nowrap' }}>
                                    {t('topic.colKey')}:
                                </Typography.Text>
                                <Input
                                    allowClear
                                    value={searchOptions.key}
                                    placeholder={t('topic.searchKey')}
                                    size="small"
                                    style={{ width: 120 }}
                                    onChange={(v) => setSearchOptionsValue(v.target.value, 'key')}
                                />
                            </Space>
                            <Space size={6} style={{ flexShrink: 0 }}>
                                <Typography.Text type="secondary" style={{ whiteSpace: 'nowrap' }}>
                                    {t('topic.colValue')}:
                                </Typography.Text>
                                <Input
                                    allowClear
                                    value={searchOptions.value}
                                    placeholder={t('topic.searchValue')}
                                    size="small"
                                    style={{ width: 190 }}
                                    onChange={(v) => setSearchOptionsValue(v.target.value, 'value')}
                                />
                            </Space>
                            <Space size={6} style={{ flexShrink: 0 }}>
                                <Typography.Text type="secondary" style={{ whiteSpace: 'nowrap' }}>
                                    {t('topic.colTimestamp')}:
                                </Typography.Text>
                                <DatePicker.RangePicker
                                    style={{ width: 300 }}
                                    showTime
                                    size="small"
                                    onChange={(dates) => {
                                        if (dates) {
                                            setSearchOptionsValue(
                                                [
                                                    (dates[0]?.unix() || 0) * 1000,
                                                    (dates[1]?.unix() || 0) * 1000
                                                ],
                                                'timeRange'
                                            )
                                        } else {
                                            setSearchOptionsValue([0, 0], 'timeRange')
                                        }
                                    }}
                                />
                            </Space>
                            {hasActiveFilter && (
                                <Button
                                    size="small"
                                    type="text"
                                    style={{ flexShrink: 0 }}
                                    icon={<ClearOutlined />}
                                    onClick={clearFilters}
                                >
                                    {t('topic.clearFilters')}
                                </Button>
                            )}
                        </div>

                        {viewMode === 'table' && (
                        <div style={{ flexShrink: 0, marginLeft: 'auto' }}>
                            <Pagination
                                size="small"
                                current={currentPage}
                                pageSize={pageSize}
                                total={filteredMessages.length}
                                pageSizeOptions={[20, 50, 100, 200]}
                                showSizeChanger
                                onChange={(page, size) => {
                                    setCurrentPage(page)
                                    setPageSize(size)
                                }}
                                showTotal={(total, range) =>
                                    t('topic.paginationTotal', {
                                        range0: range[0],
                                        range1: range[1],
                                        total: total.toLocaleString()
                                    })
                                }
                            />
                        </div>
                        )}
                    </div>
                </Card>

                {/* Messages Table / Chart View */}
                <div
                    style={{
                        flex: 1,
                        minHeight: 0,
                        overflow: 'auto',
                        display: 'flex',
                        flexDirection: 'column'
                    }}
                    className="common-scroll-container"
                >
                    <div
                        style={{
                            display: viewMode === 'chart' ? 'flex' : 'none',
                            flexDirection: 'column',
                            flex: 1,
                            minHeight: 0,
                            width: '100%',
                            height: '100%'
                        }}
                    >
                        <MessageChartPanel messages={filteredMessages} />
                    </div>
                    {viewMode !== 'chart' && (
                    <Table
                        bordered
                        rowKey={(record) => `${record.partition}-${record.offset}`}
                        size="small"
                        components={components}
                        columns={mergedColumns}
                        dataSource={filteredMessages}
                        tableLayout="fixed"
                        pagination={{
                            placement: ['bottomEnd'],
                            current: currentPage,
                            pageSize,
                            pageSizeOptions: [20, 50, 100, 200],
                            showSizeChanger: true,
                            onChange: (page, size) => {
                                setCurrentPage(page)
                                setPageSize(size)
                            },
                            showTotal: (total, range) =>
                                t('topic.paginationTotal', {
                                    range0: range[0],
                                    range1: range[1],
                                    total: total.toLocaleString()
                                })
                        }}
                        sticky={{ offsetHeader: 0 }}
                        style={{ height: '100%', width: '100%' }}
                    />
                    )}
                </div>
            </div>

            {/* Resizable Splitter & Publish Dock Panel */}
            {publishOpen && (
                <>
                    <div
                        className={`ks-splitter ${isRightDock ? 'vertical' : 'horizontal'}${
                            isDraggingSplit ? ' dragging' : ''
                        }`}
                        onMouseDown={onSplitterMouseDown}
                    >
                        <div className="ks-splitter-grip" />
                    </div>
                    <div
                        style={
                            isRightDock
                                ? {
                                      width: `${publishSizePct}%`,
                                      minWidth: 300,
                                      height: '100%',
                                      flexShrink: 0,
                                      overflow: 'hidden'
                                  }
                                : {
                                      height: `${publishSizePct}%`,
                                      minHeight: 240,
                                      width: '100%',
                                      flexShrink: 0,
                                      overflow: 'hidden'
                                  }
                        }
                    >
                        <PublishPanel
                            clusterId={numericClusterId}
                            topicName={topicName as string}
                            dockDirection={dockDirection}
                            onToggleDock={handleDockChange}
                            onClose={() => setPublishOpen(false)}
                        />
                    </div>
                </>
            )}

            <ExportModal
                open={exportModalOpen}
                messages={filteredMessages}
                topicName={(topicName as string) || 'messages'}
                onClose={() => setExportModalOpen(false)}
            />

            <Modal
                title={<Space size={8}><FileTextOutlined style={{ color: token.colorPrimary }} /><span>{t('detail.title')}</span></Space>}
                open={detailModeOpen}
                onOk={closeDetailMode}
                onCancel={closeDetailMode}
                width="82%"
                centered
                footer={[
                    <Button
                        key="btn-close-message-detail"
                        type="primary"
                        onClick={closeDetailMode}
                    >
                        {t('common.close')}
                    </Button>
                ]}
            >
                <div style={{ height: '72vh' }}>
                    <MessageDetail message={detailRecord} />
                </div>
            </Modal>
        </div>
    )
}
