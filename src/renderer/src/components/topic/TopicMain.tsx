import '../../assets/topic.css'
import useTopicMessages from '@renderer/hooks/useTopicMessages'
import { actions } from '@renderer/redux/actions'
import kafkaUtil from '@renderer/util/KafkaUtil'
import {
    ContentMatchMode,
    FetchQueryMode,
    IKafkaMessage,
    KafkaActionResultFetchMessage,
    KafkaActionPayloadFetchMessage
} from '@shared/types'
import {
    Button,
    Input,
    InputNumber,
    Select,
    Space,
    Typography,
    Table,
    TableProps,
    DatePicker,
    Card,
    App as AntApp,
    Tooltip,
    Modal,
    Tag
} from 'antd'
import {
    ControlOutlined,
    SearchOutlined,
    SendOutlined,
    StopOutlined
} from '@ant-design/icons'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { useParams } from 'react-router'
import _ from 'lodash'
import { DateTime } from 'luxon'
import { ResizeCallbackData } from 'react-resizable'
import ResizableTitle from './ResizableTitle'
import { ColumnsType } from 'antd/es/table'
import MessageDetail from './MessageDetail'
import { RootState } from '@renderer/redux/store'

export default function TopicMain() {
    const { clusterId, topicName } = useParams<{ clusterId: string; topicName: string }>()
    const messages = useTopicMessages(parseInt(clusterId as string), topicName as string)
    const selectedTopic = useSelector((state: RootState) => state.kafkaCluster.selectedTopic)
    const { message } = AntApp.useApp()
    const [filteredMessages, setFilteredMessages] = useState<IKafkaMessage[]>([])
    const [detailRecord, setDetailRecord] = useState<IKafkaMessage | null>(null)
    const [detailModeOpen, setDetailModeOpen] = useState(false)
    const [fetchLoading, setFetchLoading] = useState(false)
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

    const dispath = useDispatch()

    const [tableColums, setTableColums] = useState<TableProps<IKafkaMessage>['columns']>([
        {
            title: (
                <span
                    style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                >
                    Partition
                </span>
            ),
            dataIndex: 'partition',
            key: 'partition',
            width: 60,
            onCell: () => ({
                style: {
                    overflow: 'hidden',
                    whiteSpace: 'normal',
                    textOverflow: 'ellipsis'
                }
            })
        },
        {
            title: (
                <span
                    style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                >
                    Offset
                </span>
            ),
            dataIndex: 'offset',
            key: 'offset',
            width: 90,
            sortDirections: ['ascend', 'descend'],
            onCell: () => ({
                style: {
                    overflow: 'hidden',
                    whiteSpace: 'normal',
                    textOverflow: 'ellipsis'
                }
            })
        },
        {
            title: (
                <span
                    style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                >
                    Key
                </span>
            ),
            dataIndex: 'key',
            key: 'key',
            sortDirections: ['ascend', 'descend'],
            width: 80,
            render: (key: string) => (
                <div
                    style={{
                        whiteSpace: 'nowrap',
                        overflowX: 'auto',
                        maxWidth: '100%',
                        scrollbarWidth: 'thin'
                    }}
                >
                    <Tooltip title={key}>{key}</Tooltip>
                </div>
            )
        },
        {
            title: (
                <span
                    style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                >
                    Value
                </span>
            ),
            dataIndex: 'value',
            key: 'value',
            render: (value: string) => (
                <div
                    style={{
                        whiteSpace: 'nowrap',
                        overflowX: 'auto',
                        maxWidth: '100%',
                        scrollbarWidth: 'thin'
                    }}
                >
                    {value}
                </div>
            )
        },
        {
            title: (
                <span
                    style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                >
                    Timestamp
                </span>
            ),
            dataIndex: 'timestamp',
            key: 'timestamp',
            sortDirections: ['ascend', 'descend'],
            width: 140,
            onCell: () => ({
                style: {
                    overflow: 'hidden',
                    whiteSpace: 'normal',
                    textOverflow: 'ellipsis'
                }
            }),
            render: (value: number) => (
                <span
                    style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                >
                    {DateTime.fromMillis(value).toFormat('yyyy-LL-dd HH:mm:ss')}
                </span>
            )
        },
        {
            title: <ControlOutlined />,
            key: 'control',
            width: 40,
            render: (__, record: IKafkaMessage) => (
                <Tooltip title="View detail">
                    <Button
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
    ])

    const closeDetailMode = () => {
        setDetailRecord(null)
        setDetailModeOpen(false)
    }

    const fetchMessages = useCallback(async () => {
        if (payload.queryMode === 'timestamp' && !payload.targetTimestamp) {
            message.warning('Please select a target timestamp')
            return
        }
        if (payload.queryMode === 'content') {
            if (!payload.matchPattern) {
                message.warning('Please enter match content')
                return
            }
            if (payload.matchMode === 'regex') {
                try {
                    new RegExp(payload.matchPattern)
                } catch (e) {
                    message.error(`Invalid regex: ${(e as Error).message}`)
                    return
                }
            }
        }

        const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        currentRequestIdRef.current = requestId

        try {
            setFetchLoading(true)
            const data = (await window.api.callKafkaAction({
                ...payload,
                requestId
            })) as KafkaActionResultFetchMessage

            if (data.timeout) {
                message.warning(data.errMsg || 'Fetch timeout (exceeded 10 minutes)')
            } else if (data.canceled) {
                message.info('Fetch canceled')
            } else if (!data.sucess) {
                message.error(data.errMsg)
            }

            dispath(
                actions.kafkaMessage.initMessage({
                    topicId: kafkaUtil.buildTopicId(clusterId as string, topicName as string),
                    message: (data.messages || []) as IKafkaMessage[]
                })
            )
        } catch (e) {
            message.error(`Fetch errred: ${(e as Error).message}`)
        } finally {
            if (currentRequestIdRef.current === requestId) {
                currentRequestIdRef.current = null
            }
            setFetchLoading(false)
        }
    }, [payload, clusterId, topicName, dispath, message])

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
            message.error(`Cancel failed: ${(e as Error).message}`)
        }
    }, [clusterId, message])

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
        if (key == 'value') {
            setSearchOptions((pre) => ({
                ...pre,
                value: (v as string) || ''
            }))
        } else if (key == 'key') {
            setSearchOptions((pre) => ({
                ...pre,
                key: (v as string) || ''
            }))
        } else {
            if (v && v.length > 1 && _.isNumber(v[0]) && _.isNumber(v[1])) {
                setSearchOptions((pre) => ({
                    key: pre.key,
                    value: pre.value,
                    startTime: v[0] as number,
                    endTime: v[1] as number
                }))
            } else {
                setSearchOptions((pre) => ({
                    key: pre.key,
                    value: pre.value,
                    startTime: 0,
                    endTime: 0
                }))
            }
        }
    }

    const handleResize =
        (index: number) =>
        (__: React.SyntheticEvent, { size }: ResizeCallbackData) => {
            setTableColums((prevColumns) => {
                const newColumns = [...prevColumns!]
                newColumns[index] = {
                    ...newColumns[index],
                    width: size.width
                }
                return newColumns
            })
        }
    const mergedColumns = tableColums!.map((col, index) => ({
        ...col,
        onHeaderCell: (column: ColumnsType<IKafkaMessage>[number]) => ({
            width: column!.width,
            onResize: handleResize(index)
        })
    }))

    const components: TableProps<IKafkaMessage>['components'] = {
        header: {
            cell: ResizableTitle
        }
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
        // eslint-disable-next-line react-hooks/set-state-in-effect
        filterMessages()
    }, [messages, filterMessages])

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setPayload((pre) => ({
            ...pre,
            clusterId: parseInt(clusterId as string),
            topic: topicName!
        }))
    }, [clusterId, topicName])

    return (
        <div
            style={{
                display: 'flex',
                flexDirection: 'column',
                height: '100%',
                width: '100%',
                overflow: 'hidden'
            }}
        >
            <Space orientation="vertical" size="large">
                <Space size="middle" align="center" wrap>
                    <Space size="small" align="center">
                        <Typography.Text strong>Query Mode:</Typography.Text>
                        <Select
                            size="small"
                            value={payload.queryMode}
                            disabled={fetchLoading}
                            onChange={(v: FetchQueryMode) => setPayloadValue(v, 'queryMode')}
                            style={{ width: 120 }}
                            options={[
                                { value: 'count', label: 'By Count' },
                                { value: 'timestamp', label: 'By Time' },
                                { value: 'content', label: 'Content Match' }
                            ]}
                        />
                    </Space>

                    {payload.queryMode === 'timestamp' && (
                        <Space size="small" align="center">
                            <Typography.Text strong>Time:</Typography.Text>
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
                            <Space size="small" align="center">
                                <Typography.Text strong>Match:</Typography.Text>
                                <Select
                                    size="small"
                                    value={payload.matchMode}
                                    disabled={fetchLoading}
                                    onChange={(v: ContentMatchMode) =>
                                        setPayloadValue(v, 'matchMode')
                                    }
                                    style={{ width: 95 }}
                                    options={[
                                        { value: 'contains', label: 'Contains' },
                                        { value: 'regex', label: 'Regex' }
                                    ]}
                                />
                            </Space>
                            <Space size="small" align="center">
                                <Typography.Text strong>Keyword:</Typography.Text>
                                <Input
                                    size="small"
                                    disabled={fetchLoading}
                                    value={payload.matchPattern}
                                    placeholder={
                                        payload.matchMode === 'regex'
                                            ? 'Enter regex...'
                                            : 'Enter keyword...'
                                    }
                                    style={{ width: 180 }}
                                    onChange={(e) =>
                                        setPayloadValue(e.target.value, 'matchPattern')
                                    }
                                />
                            </Space>
                        </>
                    )}

                    <Space size="small" align="center">
                        <Typography.Text strong>
                            {payload.queryMode === 'content' ? 'Match Count:' : 'Count/Partition:'}
                        </Typography.Text>
                        <InputNumber
                            size="small"
                            disabled={fetchLoading}
                            value={payload.count}
                            min={1}
                            max={1000000}
                            precision={0}
                            onChange={(v) => setPayloadValue(v as number, 'count')}
                        />
                    </Space>

                    <Space size="small" align="center">
                        <Typography.Text strong>Direction:</Typography.Text>
                        <Select
                            size="small"
                            disabled={fetchLoading}
                            value={payload.direction}
                            onChange={(v) => setPayloadValue(v as string, 'direction')}
                            style={{ width: 85 }}
                            options={[
                                { value: 'latest', label: 'latest' },
                                { value: 'oldest', label: 'oldest' }
                            ]}
                        />
                    </Space>

                    <Space size="small">
                        <Button
                            type="primary"
                            size="small"
                            loading={fetchLoading}
                            icon={<SendOutlined />}
                            onClick={fetchMessages}
                        >
                            Fetch
                        </Button>
                        {fetchLoading && (
                            <Button
                                danger
                                size="small"
                                icon={<StopOutlined />}
                                onClick={cancelFetch}
                            >
                                Cancel
                            </Button>
                        )}
                    </Space>
                </Space>

                <Card
                    title={
                        <Space>
                            <Typography.Text strong>Filter Messages</Typography.Text>
                            <Tag key="topic-value" color="cyan" variant="filled">
                                {selectedTopic}
                            </Tag>
                        </Space>
                    }
                    size="small"
                >
                    <Space>
                        <Space>
                            <Typography.Text strong>Key:</Typography.Text>
                            <Input
                                placeholder="Search Key"
                                size="small"
                                style={{ width: 90 }}
                                onChange={(v) => setSearchOptionsValue(v.target.value, 'key')}
                            />
                        </Space>
                        <Space>
                            <Typography.Text strong>Value:</Typography.Text>
                            <Input
                                placeholder="Search Value"
                                size="small"
                                style={{ width: 180 }}
                                onChange={(v) => setSearchOptionsValue(v.target.value, 'value')}
                            />
                        </Space>
                        <Space>
                            <Typography.Text strong>Timestamp:</Typography.Text>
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
                    </Space>
                </Card>
            </Space>
            <div
                style={{
                    flex: 1,
                    minHeight: 0,
                    padding: '8px 8px 8px 8px',
                    overflow: 'auto',
                    display: 'flex',
                    flexDirection: 'column',
                    marginTop: 15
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
                        placement: ['topEnd', 'bottomEnd']
                    }}
                    sticky={{ offsetHeader: -10 }}
                    style={{ height: '100%', width: '100%' }}
                />
            </div>
            <Modal
                title="Message Detail"
                open={detailModeOpen}
                onOk={closeDetailMode}
                onCancel={closeDetailMode}
                width="80%"
                height="60vh"
                style={{
                    maxWidth: '80%',
                    marginTop: -80
                }}
                footer={[
                    <Button key="btn-close-message-detail" type="primary" onClick={closeDetailMode}>
                        Close
                    </Button>
                ]}
            >
                <div
                    style={{
                        height: '75vh'
                    }}
                >
                    <MessageDetail message={detailRecord} />
                </div>
            </Modal>
        </div>
    )
}
