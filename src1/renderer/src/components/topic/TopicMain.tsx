import '../../assets/topic.css'
import useTopicMessages from '@renderer/hooks/useTopicMessages'
import { actions } from '@renderer/redux/actions'
import kafkaUtil from '@renderer/util/KafkaUtil'
import {
    ContentMatchMode,
    FetchQueryMode,
    IKafkaMessage,
    KafkaActionPayloadFetchMessage,
    KafkaActionResultFetchMessage
} from '@shared/types'
import {
    Button,
    Card,
    DatePicker,
    Input,
    InputNumber,
    Modal,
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
    FilterOutlined,
    SearchOutlined,
    SendOutlined,
    StopOutlined
} from '@ant-design/icons'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useDispatch } from 'react-redux'
import { useParams } from 'react-router'
import _ from 'lodash'
import { DateTime } from 'luxon'
import { ResizeCallbackData } from 'react-resizable'
import ResizableTitle from './ResizableTitle'
import { ColumnsType } from 'antd/es/table'
import MessageDetail from './MessageDetail'
import { useI18n } from '@renderer/i18n/useI18n'

type QueryStatus = 'ready' | 'fetching' | 'completed' | 'canceled' | 'timeout' | 'error'

export default function TopicMain() {
    const { clusterId, topicName } = useParams<{ clusterId: string; topicName: string }>()
    const messages = useTopicMessages(parseInt(clusterId as string, 10), topicName as string)
    const { message } = AntApp.useApp()
    const { t } = useI18n()
    const { token } = theme.useToken()

    const [filteredMessages, setFilteredMessages] = useState<IKafkaMessage[]>([])
    const [detailRecord, setDetailRecord] = useState<IKafkaMessage | null>(null)
    const [detailModeOpen, setDetailModeOpen] = useState(false)
    const [fetchLoading, setFetchLoading] = useState(false)
    const [queryStatus, setQueryStatus] = useState<QueryStatus>('ready')
    const [lastElapsedMs, setLastElapsedMs] = useState<number | null>(null)
    const [countAnimKey, setCountAnimKey] = useState(0)
    const currentRequestIdRef = useRef<string | null>(null)

    const [payload, setPayload] = useState<KafkaActionPayloadFetchMessage>({
        action: 'fetch-message',
        queryMode: 'count',
        direction: 'latest',
        count: 500,
        matchMode: 'contains',
        matchPattern: '',
        topic: topicName as string,
        clusterId: parseInt(clusterId as string, 10)
    })

    const [searchOptions, setSearchOptions] = useState<{
        key: string
        value: string
        startTime: number
        endTime: number
    }>({ key: '', value: '', startTime: 0, endTime: 0 })

    const [colWidths, setColWidths] = useState<Record<string, number>>({
        partition: 76,
        offset: 96,
        key: 140,
        timestamp: 158,
        control: 52
    })

    const dispatch = useDispatch()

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

    const fetchMessages = useCallback(async () => {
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

        try {
            setFetchLoading(true)
            setQueryStatus('fetching')
            const data = (await window.api.callKafkaAction({
                ...payload,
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
                    topicId: kafkaUtil.buildTopicId(clusterId as string, topicName as string),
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
    }, [payload, clusterId, topicName, dispatch, message, t])

    const cancelFetch = useCallback(async () => {
        const requestId = currentRequestIdRef.current
        if (!requestId) return
        try {
            await window.api.callKafkaAction({
                action: 'cancel-fetch',
                clusterId: parseInt(clusterId as string, 10),
                requestId
            })
        } catch (e) {
            message.error(t('topic.errCancel', { msg: (e as Error).message }))
        }
    }, [clusterId, message, t])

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
        setPayload((pre) => ({
            ...pre,
            clusterId: parseInt(clusterId as string, 10),
            topic: topicName!
        }))
        setQueryStatus('ready')
        setLastElapsedMs(null)
    }, [clusterId, topicName])

    const statusMeta = useMemo(() => {
        switch (queryStatus) {
            case 'fetching':
                return { dotClass: 'fetching', label: t('topic.statusFetching') }
            case 'completed':
                return { dotClass: 'live', label: t('topic.statusCompleted') }
            case 'canceled':
                return { dotClass: 'idle', label: t('topic.statusCanceled') }
            case 'timeout':
                return { dotClass: 'fetching', label: t('topic.statusTimeout') }
            case 'error':
                return { dotClass: 'error', label: t('topic.statusCanceled') }
            default:
                return { dotClass: 'idle', label: t('topic.statusReady') }
        }
    }, [queryStatus, t])

    const formattedElapsed =
        lastElapsedMs !== null
            ? lastElapsedMs >= 1000
                ? `${(lastElapsedMs / 1000).toFixed(2)}s`
                : `${lastElapsedMs}ms`
            : null

    return (
        <div
            className="ks-page-enter"
            style={{
                display: 'flex',
                flexDirection: 'column',
                height: '100%',
                width: '100%',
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
                        gap: 12
                    }}
                >
                    <Space size={12} align="center" wrap>
                        <Space size={6} align="center">
                            <Typography.Text strong>{t('topic.queryMode')}:</Typography.Text>
                            <Select
                                size="small"
                                value={payload.queryMode}
                                disabled={fetchLoading}
                                onChange={(v: FetchQueryMode) => setPayloadValue(v, 'queryMode')}
                                style={{ width: 130 }}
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
                                    disabled={fetchLoading}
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
                                        disabled={fetchLoading}
                                        onChange={(v: ContentMatchMode) =>
                                            setPayloadValue(v, 'matchMode')
                                        }
                                        style={{ width: 100 }}
                                        options={[
                                            { value: 'contains', label: t('topic.matchContains') },
                                            { value: 'regex', label: t('topic.matchRegex') }
                                        ]}
                                    />
                                </Space>
                                <Space size={6} align="center">
                                    <Typography.Text strong>{t('topic.keyword')}:</Typography.Text>
                                    <Input
                                        size="small"
                                        disabled={fetchLoading}
                                        value={payload.matchPattern}
                                        placeholder={
                                            payload.matchMode === 'regex'
                                                ? t('topic.enterRegex')
                                                : t('topic.enterKeyword')
                                        }
                                        style={{ width: 180 }}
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
                                disabled={fetchLoading}
                                value={payload.count}
                                min={1}
                                max={1000000}
                                precision={0}
                                onChange={(v) => setPayloadValue(v as number, 'count')}
                                style={{ width: 96 }}
                            />
                        </Space>

                        <Space size={6} align="center">
                            <Typography.Text strong>{t('topic.direction')}:</Typography.Text>
                            <Select
                                size="small"
                                disabled={fetchLoading}
                                value={payload.direction}
                                onChange={(v) => setPayloadValue(v as string, 'direction')}
                                style={{ width: 92 }}
                                options={[
                                    { value: 'latest', label: t('topic.latest') },
                                    { value: 'oldest', label: t('topic.oldest') }
                                ]}
                            />
                        </Space>
                    </Space>

                    <Space size={8}>
                        <Button
                            className="ks-action-btn"
                            type="primary"
                            size="small"
                            loading={fetchLoading}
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
                    </Space>
                </div>
            </Card>

            {/* Filter & Query Result Stats Card */}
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

                        {/* Query Result Summary & Total Count */}
                        <Space size={8} wrap>
                            <span className="ks-stats-pill">
                                <span className={`ks-status-dot ${statusMeta.dotClass}`} />
                                <span>{statusMeta.label}</span>
                            </span>
                            <span className="ks-stats-pill highlight">
                                <span>{t('topic.totalFetched')}:</span>
                                <span key={countAnimKey} className="ks-count-pop ks-mono">
                                    {messages.length.toLocaleString()}
                                </span>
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
                            {formattedElapsed && (
                                <span className="ks-stats-pill">
                                    <span>{t('topic.queryElapsed')}:</span>
                                    <strong className="ks-mono">{formattedElapsed}</strong>
                                </span>
                            )}
                        </Space>
                    </div>
                }
            >
                <Space size={12} wrap align="center">
                    <Space size={6}>
                        <Typography.Text type="secondary">{t('topic.colKey')}:</Typography.Text>
                        <Input
                            allowClear
                            value={searchOptions.key}
                            placeholder={t('topic.searchKey')}
                            size="small"
                            style={{ width: 130 }}
                            onChange={(v) => setSearchOptionsValue(v.target.value, 'key')}
                        />
                    </Space>
                    <Space size={6}>
                        <Typography.Text type="secondary">{t('topic.colValue')}:</Typography.Text>
                        <Input
                            allowClear
                            value={searchOptions.value}
                            placeholder={t('topic.searchValue')}
                            size="small"
                            style={{ width: 210 }}
                            onChange={(v) => setSearchOptionsValue(v.target.value, 'value')}
                        />
                    </Space>
                    <Space size={6}>
                        <Typography.Text type="secondary">
                            {t('topic.colTimestamp')}:
                        </Typography.Text>
                        <DatePicker.RangePicker
                            style={{ width: 320 }}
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
                            icon={<ClearOutlined />}
                            onClick={clearFilters}
                        >
                            {t('topic.clearFilters')}
                        </Button>
                    )}
                </Space>
            </Card>

            {/* Messages Table */}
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
                <Table
                    bordered
                    rowKey={(record) => `${record.partition}-${record.offset}`}
                    size="small"
                    components={components}
                    columns={mergedColumns}
                    dataSource={filteredMessages}
                    tableLayout="fixed"
                    pagination={{
                        placement: ['topEnd', 'bottomEnd'],
                        pageSizeOptions: [20, 50, 100, 200],
                        defaultPageSize: 50,
                        showSizeChanger: true,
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
            </div>

            <Modal
                title={t('detail.title')}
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
