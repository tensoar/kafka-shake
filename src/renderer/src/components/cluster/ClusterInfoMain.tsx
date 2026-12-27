import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router'
import { useDispatch } from 'react-redux'
import { actions } from '@renderer/redux/actions'
import {
    Alert,
    Badge,
    Button,
    Card,
    Col,
    Descriptions,
    Empty,
    Form,
    Input,
    InputNumber,
    Modal,
    Popconfirm,
    Row,
    Select,
    Skeleton,
    Space,
    Switch,
    Table,
    Tabs,
    Tag,
    Tooltip,
    Typography,
    App as AntApp,
    theme
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import {
    ApartmentOutlined,
    CheckCircleOutlined,
    CloudServerOutlined,
    CopyOutlined,
    CrownOutlined,
    DashboardOutlined,
    DatabaseOutlined,
    DeleteOutlined,
    ExpandOutlined,
    ExclamationCircleOutlined,
    LockOutlined,
    MinusCircleOutlined,
    PlusOutlined,
    SafetyCertificateOutlined,
    SearchOutlined,
    SettingOutlined,
    SyncOutlined,
    TeamOutlined
} from '@ant-design/icons'
import { DateTime } from 'luxon'
import {
    IBrokerInfo,
    IConfigEntry,
    IConsumerGroupInfo,
    IKafkaClusterInfo,
    IPartitionMetadata,
    ITopicMetadataInfo,
    KafkaActionResultCreatePartitions,
    KafkaActionResultCreateTopic,
    KafkaActionResultDeleteTopic,
    KafkaActionResultFetchClusterInfo
} from '@shared/types'
import { useI18n } from '@renderer/i18n/useI18n'

const formatNumber = (n: number): string => n.toLocaleString()

export default function ClusterInfoMain(): React.JSX.Element {
    const { clusterId } = useParams<{ clusterId: string }>()
    const { t } = useI18n()
    const { message } = AntApp.useApp()
    const { token } = theme.useToken()
    const dispatch = useDispatch()

    const [loading, setLoading] = useState(false)
    const [info, setInfo] = useState<IKafkaClusterInfo | null>(null)
    const [errorMsg, setErrorMsg] = useState<string | null>(null)

    // Filter states
    const [topicSearch, setTopicSearch] = useState('')
    const [showInternalTopics, setShowInternalTopics] = useState(false)
    const [selectedBrokerId, setSelectedBrokerId] = useState<number | null>(null)
    const [configSearch, setConfigSearch] = useState('')
    const [overriddenOnly, setOverriddenOnly] = useState(false)
    const [groupSearch, setGroupSearch] = useState('')

    // Topic management states
    const [createModalOpen, setCreateModalOpen] = useState(false)
    const [createLoading, setCreateLoading] = useState(false)
    const [createForm] = Form.useForm()
    const [partitionModalTopic, setPartitionModalTopic] = useState<ITopicMetadataInfo | null>(null)
    const [partitionCount, setPartitionCount] = useState<number>(1)
    const [partitionLoading, setPartitionLoading] = useState(false)

    const fetchInfo = useCallback(async () => {
        const id = parseInt(clusterId as string, 10)
        if (Number.isNaN(id)) return
        setLoading(true)
        setErrorMsg(null)
        try {
            const res = (await window.api.callKafkaAction({
                action: 'fetch-cluster-info',
                clusterId: id
            })) as KafkaActionResultFetchClusterInfo

            if (!res.sucess || !res.info) {
                const msg = res.errMsg || 'Unknown error'
                setErrorMsg(msg)
                message.error(t('clusterInfo.fetchError', { msg }))
                return
            }

            setInfo(res.info)
            dispatch(
                actions.kafkaCluster.setClusterTopics({
                    clusterId: id,
                    topics: res.info.topics.filter((it) => !it.isInternal).map((it) => it.name)
                })
            )
            if (res.info.brokers.length > 0) {
                setSelectedBrokerId((prev) => {
                    if (prev !== null && res.info!.brokers.some((b) => b.nodeId === prev)) {
                        return prev
                    }
                    return res.info!.controllerId ?? res.info!.brokers[0].nodeId
                })
            }
        } catch (e: unknown) {
            const msg = (e as Error).message
            setErrorMsg(msg)
            message.error(t('clusterInfo.fetchError', { msg }))
        } finally {
            setLoading(false)
        }
    }, [clusterId, dispatch, message, t])

    useEffect(() => {
        setInfo(null)
        setSelectedBrokerId(null)
        fetchInfo()
    }, [clusterId, fetchInfo])

    const copyText = (text: string) => {
        navigator.clipboard?.writeText(text)
        message.success(t('common.copied'))
    }

    const filteredTopics = useMemo(() => {
        if (!info) return []
        const kw = topicSearch.trim().toLowerCase()
        return info.topics.filter((topic) => {
            if (!showInternalTopics && topic.isInternal) return false
            if (kw && !topic.name.toLowerCase().includes(kw)) return false
            return true
        })
    }, [info, topicSearch, showInternalTopics])

    const selectedBrokerConfigs = useMemo(() => {
        if (!info || selectedBrokerId === null) return []
        const entries = info.brokerConfigs[selectedBrokerId] || []
        const kw = configSearch.trim().toLowerCase()
        return entries.filter((entry) => {
            if (overriddenOnly && entry.isDefault) return false
            if (kw) {
                const matchName = entry.configName.toLowerCase().includes(kw)
                const matchVal = (entry.configValue || '').toLowerCase().includes(kw)
                return matchName || matchVal
            }
            return true
        })
    }, [info, selectedBrokerId, configSearch, overriddenOnly])

    const filteredGroups = useMemo(() => {
        if (!info) return []
        const kw = groupSearch.trim().toLowerCase()
        if (!kw) return info.consumerGroups
        return info.consumerGroups.filter(
            (g) =>
                g.groupId.toLowerCase().includes(kw) ||
                (g.state || '').toLowerCase().includes(kw) ||
                (g.protocolType || '').toLowerCase().includes(kw)
        )
    }, [info, groupSearch])

    const partitionColumns: ColumnsType<IPartitionMetadata> = [
        {
            title: t('clusterInfo.partitionId'),
            dataIndex: 'partitionId',
            width: 80,
            render: (v: number) => <span className="ks-mono">#{v}</span>
        },
        {
            title: t('clusterInfo.leader'),
            dataIndex: 'leader',
            width: 90,
            render: (v: number) =>
                v < 0 ? (
                    <Tag color="error">{t('clusterInfo.statusOffline', { count: 1 })}</Tag>
                ) : (
                    <Tag color="cyan" className="ks-mono">
                        Broker {v}
                    </Tag>
                )
        },
        {
            title: t('clusterInfo.replicas'),
            dataIndex: 'replicas',
            render: (arr: number[]) => (
                <Space size={4} wrap>
                    {arr.map((r) => (
                        <Tag key={r} className="ks-mono">
                            {r}
                        </Tag>
                    ))}
                </Space>
            )
        },
        {
            title: t('clusterInfo.isr'),
            dataIndex: 'isr',
            render: (arr: number[], rec) => {
                const isOk = arr.length >= rec.replicas.length
                return (
                    <Space size={4} wrap>
                        {arr.map((r) => (
                            <Tag key={r} color={isOk ? 'success' : 'warning'} className="ks-mono">
                                {r}
                            </Tag>
                        ))}
                    </Space>
                )
            }
        },
        {
            title: t('clusterInfo.lowOffset'),
            dataIndex: 'low',
            width: 110,
            align: 'right',
            render: (v: string | null) => (
                <span className="ks-mono">{v !== null ? formatNumber(Number(v)) : '-'}</span>
            )
        },
        {
            title: t('clusterInfo.highOffset'),
            dataIndex: 'high',
            width: 110,
            align: 'right',
            render: (v: string | null) => (
                <span className="ks-mono">{v !== null ? formatNumber(Number(v)) : '-'}</span>
            )
        },
        {
            title: t('clusterInfo.msgCount'),
            dataIndex: 'messageCount',
            width: 120,
            align: 'right',
            render: (v: number | null) => (
                <Typography.Text strong className="ks-mono">
                    {v !== null ? formatNumber(v) : '-'}
                </Typography.Text>
            )
        }
    ]

    const topicColumns: ColumnsType<ITopicMetadataInfo> = [
        {
            title: t('clusterInfo.colTopic'),
            dataIndex: 'name',
            sorter: (a, b) => a.name.localeCompare(b.name),
            render: (name: string, rec) => (
                <Space size={6}>
                    <span className="ks-mono" style={{ fontWeight: 500 }}>
                        {name}
                    </span>
                    {rec.isInternal && (
                        <Tag color="default" style={{ fontSize: 10 }}>
                            {t('clusterInfo.colInternal')}
                        </Tag>
                    )}
                </Space>
            )
        },
        {
            title: t('clusterInfo.colPartitions'),
            dataIndex: 'partitionCount',
            width: 100,
            align: 'right',
            sorter: (a, b) => a.partitionCount - b.partitionCount,
            render: (v: number) => <span className="ks-mono">{v}</span>
        },
        {
            title: t('clusterInfo.colReplicas'),
            dataIndex: 'replicationFactor',
            width: 100,
            align: 'right',
            sorter: (a, b) => a.replicationFactor - b.replicationFactor,
            render: (v: number) => <span className="ks-mono">{v}</span>
        },
        {
            title: t('clusterInfo.colMessages'),
            dataIndex: 'totalMessages',
            width: 140,
            align: 'right',
            sorter: (a, b) => a.totalMessages - b.totalMessages,
            render: (v: number, rec) => (
                <Typography.Text strong className="ks-mono">
                    {rec.isInternal ? '-' : formatNumber(v)}
                </Typography.Text>
            )
        },
        {
            title: t('clusterInfo.colHealth'),
            key: 'health',
            width: 160,
            render: (_, rec) => {
                if (rec.offlineCount > 0) {
                    return (
                        <Tag color="error" icon={<ExclamationCircleOutlined />}>
                            {t('clusterInfo.statusOffline', { count: rec.offlineCount })}
                        </Tag>
                    )
                }
                if (rec.underReplicatedCount > 0) {
                    return (
                        <Tag color="warning" icon={<ExclamationCircleOutlined />}>
                            {t('clusterInfo.statusUrp', { count: rec.underReplicatedCount })}
                        </Tag>
                    )
                }
                return (
                    <Tag color="success" icon={<CheckCircleOutlined />}>
                        {t('clusterInfo.statusHealthy')}
                    </Tag>
                )
            }
        },
        {
            title: t('common.actions'),
            key: 'actions',
            width: 110,
            align: 'center',
            render: (_, rec) =>
                rec.isInternal ? (
                    <Typography.Text type="secondary">-</Typography.Text>
                ) : (
                    <Space size={4}>
                        <Tooltip title={t('topicMgmt.addPartitions')}>
                            <Button
                                type="text"
                                size="small"
                                icon={<ExpandOutlined />}
                                onClick={() => {
                                    setPartitionModalTopic(rec)
                                    setPartitionCount(rec.partitionCount + 1)
                                }}
                            />
                        </Tooltip>
                        <Popconfirm
                            title={t('topicMgmt.deleteTopic')}
                            description={t('topicMgmt.deleteConfirm', { topic: rec.name })}
                            onConfirm={() => handleDeleteTopic(rec.name)}
                            okText={t('common.yes')}
                            cancelText={t('common.no')}
                            okButtonProps={{ danger: true }}
                        >
                            <Tooltip title={t('topicMgmt.deleteTopic')}>
                                <Button
                                    type="text"
                                    size="small"
                                    danger
                                    icon={<DeleteOutlined />}
                                />
                            </Tooltip>
                        </Popconfirm>
                    </Space>
                )
        }
    ]

    const configColumns: ColumnsType<IConfigEntry> = [
        {
            title: t('clusterInfo.colConfigName'),
            dataIndex: 'configName',
            width: '36%',
            sorter: (a, b) => a.configName.localeCompare(b.configName),
            render: (name: string, rec) => (
                <Typography.Text
                    className="ks-mono"
                    strong={!rec.isDefault}
                    style={{ color: !rec.isDefault ? token.colorPrimary : undefined }}
                >
                    {name}
                </Typography.Text>
            )
        },
        {
            title: t('clusterInfo.colConfigValue'),
            dataIndex: 'configValue',
            render: (val: string | null, rec) => {
                if (rec.isSensitive) {
                    return (
                        <Tag icon={<LockOutlined />} color="purple">
                            {t('clusterInfo.sensitiveHidden')}
                        </Tag>
                    )
                }
                return (
                    <span className="ks-mono" style={{ wordBreak: 'break-all' }}>
                        {val ?? <Typography.Text type="secondary">null</Typography.Text>}
                    </span>
                )
            }
        },
        {
            title: t('clusterInfo.colAttributes'),
            key: 'attrs',
            width: 220,
            render: (_, rec) => (
                <Space size={4} wrap>
                    {rec.isDefault ? (
                        <Tag>{t('clusterInfo.badgeDefault')}</Tag>
                    ) : (
                        <Tag color="green">{t('clusterInfo.badgeCustom')}</Tag>
                    )}
                    {rec.readOnly && <Tag color="default">{t('clusterInfo.badgeReadOnly')}</Tag>}
                    {rec.isSensitive && <Tag color="purple">{t('clusterInfo.badgeSensitive')}</Tag>}
                </Space>
            )
        }
    ]

    const groupColumns: ColumnsType<IConsumerGroupInfo> = [
        {
            title: t('clusterInfo.colGroupId'),
            dataIndex: 'groupId',
            sorter: (a, b) => a.groupId.localeCompare(b.groupId),
            render: (v: string) => <span className="ks-mono">{v}</span>
        },
        {
            title: t('clusterInfo.colState'),
            dataIndex: 'state',
            width: 170,
            render: (state?: string) => {
                if (!state) return '-'
                const color =
                    state === 'Stable'
                        ? 'success'
                        : state === 'Empty'
                          ? 'default'
                          : state.includes('Rebalance')
                            ? 'processing'
                            : 'warning'
                return <Tag color={color}>{state}</Tag>
            }
        },
        {
            title: t('clusterInfo.colProtocolType'),
            dataIndex: 'protocolType',
            width: 130,
            render: (v: string) => v || '-'
        },
        {
            title: t('clusterInfo.colProtocol'),
            dataIndex: 'protocol',
            width: 140,
            render: (v?: string) => (v ? <span className="ks-mono">{v}</span> : '-')
        },
        {
            title: t('clusterInfo.colMembers'),
            dataIndex: 'membersCount',
            width: 100,
            align: 'right',
            sorter: (a, b) => a.membersCount - b.membersCount,
            render: (v: number) => <span className="ks-mono">{v}</span>
        }
    ]

    const handleCreateTopic = async () => {
        try {
            const values = await createForm.validateFields()
            const id = parseInt(clusterId as string, 10)
            setCreateLoading(true)
            const configEntries = (values.configEntries || [])
                .filter((e: { name?: string; value?: string }) => e?.name && e?.value)
                .map((e: { name: string; value: string }) => ({
                    name: e.name.trim(),
                    value: String(e.value).trim()
                }))
            const res = (await window.api.callKafkaAction({
                action: 'create-topic',
                clusterId: id,
                topic: values.topic.trim(),
                numPartitions: values.numPartitions,
                replicationFactor: values.replicationFactor,
                configEntries
            })) as KafkaActionResultCreateTopic
            if (!res.sucess) {
                message.error(t('topicMgmt.createFailed', { msg: res.errMsg || 'Unknown' }))
                return
            }
            message.success(t('topicMgmt.createSuccess', { topic: values.topic.trim() }))
            setCreateModalOpen(false)
            createForm.resetFields()
            await fetchInfo()
        } catch (e) {
            if ((e as { errorFields?: unknown })?.errorFields) return
            message.error(t('topicMgmt.createFailed', { msg: (e as Error).message }))
        } finally {
            setCreateLoading(false)
        }
    }

    const handleDeleteTopic = async (topicName: string) => {
        const id = parseInt(clusterId as string, 10)
        try {
            const res = (await window.api.callKafkaAction({
                action: 'delete-topic',
                clusterId: id,
                topic: topicName
            })) as KafkaActionResultDeleteTopic
            if (!res.sucess) {
                message.error(t('topicMgmt.deleteFailed', { msg: res.errMsg || 'Unknown' }))
                return
            }
            message.success(t('topicMgmt.deleteSuccess', { topic: topicName }))
            await fetchInfo()
        } catch (e) {
            message.error(t('topicMgmt.deleteFailed', { msg: (e as Error).message }))
        }
    }

    const handleScalePartitions = async () => {
        if (!partitionModalTopic) return
        const id = parseInt(clusterId as string, 10)
        setPartitionLoading(true)
        try {
            const res = (await window.api.callKafkaAction({
                action: 'create-partitions',
                clusterId: id,
                topic: partitionModalTopic.name,
                count: partitionCount
            })) as KafkaActionResultCreatePartitions
            if (!res.sucess) {
                message.error(t('topicMgmt.partitionFailed', { msg: res.errMsg || 'Unknown' }))
                return
            }
            message.success(t('topicMgmt.partitionSuccess', { count: partitionCount }))
            setPartitionModalTopic(null)
            await fetchInfo()
        } catch (e) {
            message.error(t('topicMgmt.partitionFailed', { msg: (e as Error).message }))
        } finally {
            setPartitionLoading(false)
        }
    }

    const renderHeader = () => (
        <div
            style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                marginBottom: 16
            }}
        >
            <Space align="center" size={12}>
                <div
                    style={{
                        width: 40,
                        height: 40,
                        borderRadius: 11,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: 'var(--ks-brand-soft)'
                    }}
                >
                    <DashboardOutlined style={{ fontSize: 20, color: token.colorPrimary }} />
                </div>
                <div>
                    <Space size={8} align="center" wrap>
                        <Typography.Title level={4} style={{ margin: 0 }}>
                            {t('clusterInfo.title')}
                        </Typography.Title>
                        {info && (
                            <>
                                <span className="ks-status-dot live" />
                                <Tag
                                    bordered={false}
                                    style={{
                                        color: token.colorPrimary,
                                        background: 'var(--ks-brand-soft)',
                                        fontWeight: 600
                                    }}
                                >
                                    {info.clusterName}
                                </Tag>
                            </>
                        )}
                    </Space>
                    <div>
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                            {t('clusterInfo.subtitle')}
                        </Typography.Text>
                    </div>
                </div>
            </Space>

            <Space size={10} wrap>
                {info && (
                    <>
                        <span className="ks-stats-pill">
                            {t('clusterInfo.latency')}:{' '}
                            <strong className="ks-mono">{info.connectionTimeMs} ms</strong>
                        </span>
                        <span className="ks-stats-pill">
                            {t('clusterInfo.lastUpdated')}:{' '}
                            <span className="ks-mono">
                                {DateTime.fromMillis(info.fetchedAt).toFormat('HH:mm:ss')}
                            </span>
                        </span>
                    </>
                )}
                <Button
                    className="ks-action-btn"
                    type="primary"
                    icon={<SyncOutlined spin={loading} />}
                    loading={loading}
                    onClick={fetchInfo}
                >
                    {t('common.refresh')}
                </Button>
            </Space>
        </div>
    )

    if (loading && !info) {
        return (
            <div className="ks-page-enter">
                {renderHeader()}
                <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
                    {[1, 2, 3, 4].map((i) => (
                        <Col xs={12} md={6} key={i}>
                            <Card size="small">
                                <Skeleton active paragraph={{ rows: 1 }} />
                            </Card>
                        </Col>
                    ))}
                </Row>
                <Card>
                    <Skeleton active paragraph={{ rows: 8 }} />
                </Card>
            </div>
        )
    }

    if (errorMsg && !info) {
        return (
            <div className="ks-page-enter">
                {renderHeader()}
                <Alert
                    type="error"
                    showIcon
                    message={t('clusterInfo.fetchError', { msg: errorMsg })}
                    action={
                        <Button size="small" type="primary" onClick={fetchInfo}>
                            {t('common.retry')}
                        </Button>
                    }
                />
            </div>
        )
    }

    if (!info) {
        return (
            <div className="ks-page-enter">
                {renderHeader()}
                <Empty description={t('common.empty')} />
            </div>
        )
    }

    const isHealthy =
        info.summary.offlinePartitions === 0 && info.summary.underReplicatedPartitions === 0

    const kpiCards = [
        {
            key: 'brokers',
            label: t('clusterInfo.kpiBrokers'),
            value: info.summary.brokerCount,
            icon: <CloudServerOutlined style={{ color: '#10b981' }} />,
            extra:
                info.controllerId !== null
                    ? `${t('clusterInfo.controller')}: #${info.controllerId}`
                    : undefined,
            stagger: 'ks-stagger-1'
        },
        {
            key: 'topics',
            label: t('clusterInfo.kpiTopics'),
            value: info.summary.topicCount,
            icon: <DatabaseOutlined style={{ color: '#0ea5e9' }} />,
            extra:
                info.summary.internalTopicCount > 0
                    ? t('clusterInfo.kpiInternal', { count: info.summary.internalTopicCount })
                    : undefined,
            stagger: 'ks-stagger-2'
        },
        {
            key: 'partitions',
            label: t('clusterInfo.kpiPartitions'),
            value: info.summary.totalPartitions,
            icon: <ApartmentOutlined style={{ color: '#8b5cf6' }} />,
            stagger: 'ks-stagger-3'
        },
        {
            key: 'messages',
            label: t('clusterInfo.kpiMessages'),
            value: formatNumber(info.summary.totalMessages),
            icon: <DashboardOutlined style={{ color: '#f59e0b' }} />,
            stagger: 'ks-stagger-4'
        },
        {
            key: 'groups',
            label: t('clusterInfo.kpiConsumerGroups'),
            value: info.summary.consumerGroupCount,
            icon: <TeamOutlined style={{ color: '#ec4899' }} />,
            stagger: 'ks-stagger-5'
        },
        {
            key: 'health',
            label: t('clusterInfo.kpiHealth'),
            value: isHealthy
                ? t('clusterInfo.healthOk')
                : t('clusterInfo.healthWarn', {
                      urp: info.summary.underReplicatedPartitions,
                      off: info.summary.offlinePartitions
                  }),
            valueColor: isHealthy ? '#10b981' : '#ef4444',
            icon: isHealthy ? (
                <CheckCircleOutlined style={{ color: '#10b981' }} />
            ) : (
                <ExclamationCircleOutlined style={{ color: '#ef4444' }} />
            ),
            stagger: 'ks-stagger-6'
        }
    ]

    const overviewTab = (
        <Space orientation="vertical" size={16} style={{ width: '100%' }}>
            <Card
                size="small"
                title={
                    <Space size={6}>
                        <SafetyCertificateOutlined style={{ color: token.colorPrimary }} />
                        <span>{t('clusterInfo.connSectionTitle')}</span>
                    </Space>
                }
                style={{ borderColor: 'var(--ks-border-subtle)' }}
            >
                <Descriptions size="small" column={{ xs: 1, md: 2, lg: 3 }}>
                    <Descriptions.Item label={t('clusterInfo.clusterId')}>
                        <Space size={6}>
                            <Typography.Text className="ks-mono" strong>
                                {info.clusterId || t('common.unknown')}
                            </Typography.Text>
                            {info.clusterId && (
                                <Tooltip title={t('common.copy')}>
                                    <Button
                                        type="text"
                                        size="small"
                                        icon={<CopyOutlined />}
                                        onClick={() => copyText(info.clusterId!)}
                                    />
                                </Tooltip>
                            )}
                        </Space>
                    </Descriptions.Item>
                    <Descriptions.Item label={t('clusterInfo.controller')}>
                        {info.controllerId !== null ? (
                            <Tag color="gold" icon={<CrownOutlined />} className="ks-mono">
                                Broker #{info.controllerId}
                            </Tag>
                        ) : (
                            t('common.unknown')
                        )}
                    </Descriptions.Item>
                    <Descriptions.Item label={t('clusterInfo.clientId')}>
                        <span className="ks-mono">{info.clientId || '<random>'}</span>
                    </Descriptions.Item>
                    <Descriptions.Item label={t('clusterInfo.security')}>
                        <Space size={6}>
                            <Tag color={info.useSSL ? 'green' : 'default'}>
                                {info.useSSL ? t('clusterInfo.sslOn') : t('clusterInfo.sslOff')}
                            </Tag>
                            <Tag color={info.saslMechanism !== 'none' ? 'blue' : 'default'}>
                                SASL: {info.saslMechanism}
                            </Tag>
                        </Space>
                    </Descriptions.Item>
                    <Descriptions.Item label={t('clusterInfo.configuredBrokers')} span={2}>
                        <Space size={4} wrap>
                            {info.configuredBrokers.map((b) => (
                                <Tag key={b} className="ks-mono">
                                    {b}
                                </Tag>
                            ))}
                        </Space>
                    </Descriptions.Item>
                </Descriptions>
            </Card>

            <div>
                <Typography.Text strong style={{ display: 'block', marginBottom: 10 }}>
                    {t('clusterInfo.brokerNodesTitle')} ({info.brokers.length})
                </Typography.Text>
                <Row gutter={[12, 12]}>
                    {info.brokers.map((broker: IBrokerInfo, idx: number) => {
                        const cfgCount = info.brokerConfigs[broker.nodeId]?.length || 0
                        const address = `${broker.host}:${broker.port}`
                        return (
                            <Col xs={24} sm={12} lg={8} key={broker.nodeId}>
                                <Card
                                    size="small"
                                    className={`ks-card-hover ks-stagger-${Math.min(idx + 1, 6)}`}
                                    style={{
                                        borderColor: broker.isController
                                            ? 'rgba(245, 158, 11, 0.5)'
                                            : 'var(--ks-border-subtle)',
                                        background: 'var(--ks-surface-subtle)'
                                    }}
                                >
                                    <div
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            marginBottom: 8
                                        }}
                                    >
                                        <Space size={8}>
                                            <span className="ks-status-dot live" />
                                            <Typography.Text strong className="ks-mono">
                                                {t('clusterInfo.nodeId')} #{broker.nodeId}
                                            </Typography.Text>
                                        </Space>
                                        {broker.isController && (
                                            <Tag color="gold" icon={<CrownOutlined />}>
                                                {t('clusterInfo.controllerBadge')}
                                            </Tag>
                                        )}
                                    </div>
                                    <div
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between'
                                        }}
                                    >
                                        <Typography.Text className="ks-mono" type="secondary">
                                            {address}
                                        </Typography.Text>
                                        <Tooltip title={t('common.copy')}>
                                            <Button
                                                type="text"
                                                size="small"
                                                icon={<CopyOutlined />}
                                                onClick={() => copyText(address)}
                                            />
                                        </Tooltip>
                                    </div>
                                    {cfgCount > 0 && (
                                        <div style={{ marginTop: 8 }}>
                                            <Badge
                                                color={token.colorPrimary}
                                                text={
                                                    <Typography.Text
                                                        type="secondary"
                                                        style={{ fontSize: 11 }}
                                                    >
                                                        {t('clusterInfo.configsCount', {
                                                            count: cfgCount
                                                        })}
                                                    </Typography.Text>
                                                }
                                            />
                                        </div>
                                    )}
                                </Card>
                            </Col>
                        )
                    })}
                </Row>
            </div>
        </Space>
    )

    const topicsTab = (
        <Space orientation="vertical" size={12} style={{ width: '100%' }}>
            <div
                style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10
                }}
            >
                <Input
                    allowClear
                    prefix={<SearchOutlined />}
                    placeholder={t('clusterInfo.searchTopics')}
                    value={topicSearch}
                    onChange={(e) => setTopicSearch(e.target.value)}
                    style={{ maxWidth: 320 }}
                />
                <Space size={8}>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        {t('clusterInfo.showInternal')}
                    </Typography.Text>
                    <Switch
                        size="small"
                        checked={showInternalTopics}
                        onChange={setShowInternalTopics}
                    />
                    <span className="ks-stats-pill highlight">
                        {t('common.total')}: {filteredTopics.length}
                    </span>
                    <Button
                        className="ks-action-btn"
                        type="primary"
                        size="small"
                        icon={<PlusOutlined />}
                        onClick={() => {
                            createForm.setFieldsValue({
                                numPartitions: 1,
                                replicationFactor: Math.min(1, info.summary.brokerCount || 1)
                            })
                            setCreateModalOpen(true)
                        }}
                    >
                        {t('topicMgmt.createTopic')}
                    </Button>
                </Space>
            </div>
            <Table
                size="small"
                bordered
                rowKey="name"
                columns={topicColumns}
                dataSource={filteredTopics}
                pagination={{ pageSize: 15, showSizeChanger: true }}
                expandable={{
                    expandedRowRender: (record) => (
                        <Table
                            size="small"
                            rowKey="partitionId"
                            columns={partitionColumns}
                            dataSource={record.partitions}
                            pagination={false}
                        />
                    ),
                    rowExpandable: (record) => record.partitions.length > 0
                }}
            />
        </Space>
    )

    const configsTab = (
        <Space orientation="vertical" size={12} style={{ width: '100%' }}>
            <div
                style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10
                }}
            >
                <Space size={10} wrap>
                    <Select
                        style={{ width: 220 }}
                        placeholder={t('clusterInfo.selectBroker')}
                        value={selectedBrokerId}
                        onChange={(v) => setSelectedBrokerId(v)}
                        options={info.brokers.map((b) => ({
                            value: b.nodeId,
                            label: `Broker #${b.nodeId} (${b.host}:${b.port})${
                                b.isController ? ' ★' : ''
                            }`
                        }))}
                    />
                    <Input
                        allowClear
                        prefix={<SearchOutlined />}
                        placeholder={t('clusterInfo.searchConfigs')}
                        value={configSearch}
                        onChange={(e) => setConfigSearch(e.target.value)}
                        style={{ width: 260 }}
                    />
                </Space>
                <Space size={8}>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        {t('clusterInfo.overriddenOnly')}
                    </Typography.Text>
                    <Switch size="small" checked={overriddenOnly} onChange={setOverriddenOnly} />
                    <span className="ks-stats-pill highlight">
                        {t('common.total')}: {selectedBrokerConfigs.length}
                    </span>
                </Space>
            </div>
            <Table
                size="small"
                bordered
                rowKey="configName"
                columns={configColumns}
                dataSource={selectedBrokerConfigs}
                pagination={{ pageSize: 20, showSizeChanger: true }}
            />
        </Space>
    )

    const groupsTab = (
        <Space orientation="vertical" size={12} style={{ width: '100%' }}>
            <div
                style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10
                }}
            >
                <Input
                    allowClear
                    prefix={<SearchOutlined />}
                    placeholder={t('clusterInfo.searchGroups')}
                    value={groupSearch}
                    onChange={(e) => setGroupSearch(e.target.value)}
                    style={{ maxWidth: 320 }}
                />
                <span className="ks-stats-pill highlight">
                    {t('common.total')}: {filteredGroups.length}
                </span>
            </div>
            <Table
                size="small"
                bordered
                rowKey="groupId"
                columns={groupColumns}
                dataSource={filteredGroups}
                pagination={{ pageSize: 15, showSizeChanger: true }}
            />
        </Space>
    )

    return (
        <div className="ks-page-enter" style={{ paddingBottom: 20 }}>
            {renderHeader()}

            {info.warnings.length > 0 && (
                <Alert
                    type="warning"
                    showIcon
                    style={{ marginBottom: 14 }}
                    message={t('clusterInfo.warningsTitle')}
                    description={
                        <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 12 }}>
                            {info.warnings.map((w, i) => (
                                <li key={i}>{w}</li>
                            ))}
                        </ul>
                    }
                />
            )}

            <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
                {kpiCards.map((kpi) => (
                    <Col xs={12} sm={8} lg={4} key={kpi.key}>
                        <Card
                            size="small"
                            className={`ks-card-hover ${kpi.stagger}`}
                            style={{
                                height: '100%',
                                borderColor: 'var(--ks-border-subtle)',
                                background: 'var(--ks-surface-subtle)'
                            }}
                        >
                            <div
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    marginBottom: 6
                                }}
                            >
                                <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                                    {kpi.label}
                                </Typography.Text>
                                {kpi.icon}
                            </div>
                            <Typography.Text
                                strong
                                className="ks-mono"
                                style={{
                                    fontSize: kpi.key === 'health' && !isHealthy ? 13 : 19,
                                    color: kpi.valueColor
                                }}
                            >
                                {kpi.value}
                            </Typography.Text>
                            {kpi.extra && (
                                <div>
                                    <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                                        {kpi.extra}
                                    </Typography.Text>
                                </div>
                            )}
                        </Card>
                    </Col>
                ))}
            </Row>

            <Card
                size="small"
                style={{
                    borderColor: 'var(--ks-border-subtle)',
                    boxShadow: 'var(--ks-shadow-card)'
                }}
            >
                <Tabs
                    defaultActiveKey="overview"
                    items={[
                        {
                            key: 'overview',
                            label: (
                                <Space size={6}>
                                    <CloudServerOutlined />
                                    {t('clusterInfo.tabOverview')}
                                </Space>
                            ),
                            children: overviewTab
                        },
                        {
                            key: 'topics',
                            label: (
                                <Space size={6}>
                                    <DatabaseOutlined />
                                    {t('clusterInfo.tabTopics')}
                                    <Tag bordered={false} style={{ marginInlineEnd: 0 }}>
                                        {info.topics.length}
                                    </Tag>
                                </Space>
                            ),
                            children: topicsTab
                        },
                        {
                            key: 'configs',
                            label: (
                                <Space size={6}>
                                    <SettingOutlined />
                                    {t('clusterInfo.tabConfigs')}
                                </Space>
                            ),
                            children: configsTab
                        },
                        {
                            key: 'groups',
                            label: (
                                <Space size={6}>
                                    <TeamOutlined />
                                    {t('clusterInfo.tabGroups')}
                                    <Tag bordered={false} style={{ marginInlineEnd: 0 }}>
                                        {info.consumerGroups.length}
                                    </Tag>
                                </Space>
                            ),
                            children: groupsTab
                        }
                    ]}
                />
            </Card>
            {/* Create Topic Modal */}
            <Modal
                open={createModalOpen}
                title={t('topicMgmt.createTitle')}
                onCancel={() => setCreateModalOpen(false)}
                onOk={handleCreateTopic}
                confirmLoading={createLoading}
                okText={t('common.add')}
                cancelText={t('common.cancel')}
                centered
                width={520}
                destroyOnHidden
            >
                <Form form={createForm} layout="vertical" requiredMark="optional">
                    <Form.Item
                        name="topic"
                        label={t('topicMgmt.topicName')}
                        rules={[{ required: true, message: t('topicMgmt.topicNameRequired') }]}
                    >
                        <Input
                            className="ks-mono"
                            placeholder={t('topicMgmt.topicNamePlaceholder')}
                        />
                    </Form.Item>
                    <Row gutter={12}>
                        <Col span={12}>
                            <Form.Item
                                name="numPartitions"
                                label={t('topicMgmt.partitions')}
                                rules={[{ required: true }]}
                                initialValue={1}
                            >
                                <InputNumber min={1} max={1000} precision={0} style={{ width: '100%' }} />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item
                                name="replicationFactor"
                                label={t('topicMgmt.replicationFactor')}
                                rules={[{ required: true }]}
                                initialValue={1}
                            >
                                <InputNumber
                                    min={1}
                                    max={Math.max(1, info.summary.brokerCount || 1)}
                                    precision={0}
                                    style={{ width: '100%' }}
                                />
                            </Form.Item>
                        </Col>
                    </Row>
                    <Form.Item label={t('topicMgmt.configs')}>
                        <Form.List name="configEntries">
                            {(fields, { add, remove }) => (
                                <Space orientation="vertical" size={8} style={{ width: '100%' }}>
                                    {fields.map(({ key, name, ...restField }) => (
                                        <Space key={key} align="baseline" style={{ width: '100%' }}>
                                            <Form.Item
                                                {...restField}
                                                name={[name, 'name']}
                                                style={{ marginBottom: 0 }}
                                            >
                                                <Input
                                                    className="ks-mono"
                                                    placeholder={t('topicMgmt.configNamePlaceholder')}
                                                    style={{ width: 195 }}
                                                />
                                            </Form.Item>
                                            <Form.Item
                                                {...restField}
                                                name={[name, 'value']}
                                                style={{ marginBottom: 0 }}
                                            >
                                                <Input
                                                    className="ks-mono"
                                                    placeholder={t('topicMgmt.configValuePlaceholder')}
                                                    style={{ width: 195 }}
                                                />
                                            </Form.Item>
                                            <MinusCircleOutlined
                                                style={{ color: '#ef4444', cursor: 'pointer' }}
                                                onClick={() => remove(name)}
                                            />
                                        </Space>
                                    ))}
                                    <Button
                                        type="dashed"
                                        size="small"
                                        onClick={() => add()}
                                        block
                                        icon={<PlusOutlined />}
                                    >
                                        {t('topicMgmt.addConfig')}
                                    </Button>
                                </Space>
                            )}
                        </Form.List>
                    </Form.Item>
                </Form>
            </Modal>

            {/* Scale Partitions Modal */}
            <Modal
                open={Boolean(partitionModalTopic)}
                title={
                    partitionModalTopic
                        ? t('topicMgmt.addPartitionsTitle', { topic: partitionModalTopic.name })
                        : ''
                }
                onCancel={() => setPartitionModalTopic(null)}
                onOk={handleScalePartitions}
                confirmLoading={partitionLoading}
                okText={t('common.update')}
                cancelText={t('common.cancel')}
                centered
                width={420}
            >
                {partitionModalTopic && (
                    <Space orientation="vertical" size={10} style={{ width: '100%' }}>
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                            {t('topicMgmt.partitionHint', {
                                current: partitionModalTopic.partitionCount
                            })}
                        </Typography.Text>
                        <Space align="center" size={10}>
                            <Typography.Text strong>
                                {t('topicMgmt.newPartitionCount')}:
                            </Typography.Text>
                            <InputNumber
                                min={partitionModalTopic.partitionCount + 1}
                                max={1000}
                                precision={0}
                                value={partitionCount}
                                onChange={(v) =>
                                    setPartitionCount(
                                        v || partitionModalTopic.partitionCount + 1
                                    )
                                }
                            />
                        </Space>
                    </Space>
                )}
            </Modal>
        </div>
    )
}
