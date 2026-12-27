import { Badge, Button, Empty, Space, Tooltip, Tree, TreeProps, Typography, App as AntApp } from 'antd'
import { useCallback, useEffect, useState } from 'react'
import {
    ClusterOutlined,
    DashboardOutlined,
    DatabaseOutlined,
    SettingOutlined,
    MessageOutlined,
    SyncOutlined
} from '@ant-design/icons'
import ServiceProxy from '@renderer/util/ServiceProxy'
import { ServiceName } from '@shared/service/Constants'
import IKafkaClusterService from '@shared/service/IKafkaClusterService'
import { useDispatch, useSelector } from 'react-redux'
import { RootState } from '@renderer/redux/store'
import { actions } from '@renderer/redux/actions'
import { ClusterTreeNode } from './types'
import { useNavigate } from 'react-router'
import { KafkaActionResultFetchTopics } from '@shared/types'
import { useI18n } from '@renderer/i18n/useI18n'

export type ClusterTreeProps = {
    onClusterChecked: TreeProps['onCheck']
}

export default function ClusterTree({ onClusterChecked }: ClusterTreeProps): React.JSX.Element {
    const treeData = useSelector((rootState: RootState) => rootState.kafkaCluster.clustersTree)
    const { message } = AntApp.useApp()
    const { t } = useI18n()
    const [expandedKeys, setExpandedKeys] = useState<React.Key[]>([])
    const [selectedKeys, setSelectedKeys] = useState<React.Key[]>([])
    const [loadingTopicKeys, setLoadingTopicKeys] = useState<Set<React.Key>>(new Set())
    const navigate = useNavigate()
    const dispatch = useDispatch()
    const kafkaClusterService = ServiceProxy.get<IKafkaClusterService>(
        ServiceName.KAFKA_CLUSTER_SERVICE
    )

    const onClusterClick = (__, node: ClusterTreeNode) => {
        setSelectedKeys([node.key])
        if (node.type === 'topic-item') {
            const key = node.key.toString()
            const spliteIndex = key.indexOf(':')
            const topic = key.substring(spliteIndex + 1)
            const clusterId = key.substring(0, spliteIndex)
            dispatch(actions.kafkaCluster.setSelectedTopic(topic))
            navigate(`cluster/topic/${clusterId}/${topic}`)
        } else if (node.type === 'cluster-info') {
            const key = node.key.toString()
            const spliteIndex = key.indexOf('-')
            const clusterId = parseInt(key.slice(spliteIndex + 1))
            navigate(`cluster/info/${clusterId}`)
        } else if (node.type === 'cluster-config') {
            const key = node.key.toString()
            const spliteIndex = key.indexOf('-')
            const clusterId = parseInt(key.slice(spliteIndex + 1))
            navigate(`cluster/config/${clusterId}`)
        }
    }

    const refreshTopics = useCallback(
        async (node: ClusterTreeNode) => {
            const key = node.key
            if (node.type !== 'cluster-topic') {
                return
            }
            const clusterId = parseInt((key as string).split('-')[1])
            setLoadingTopicKeys((prev) => new Set(prev).add(key))
            try {
                const result = (await window.api.callKafkaAction({
                    clusterId: clusterId,
                    action: 'fetch-topics'
                })) as KafkaActionResultFetchTopics
                if (!result.sucess) {
                    message.error(result.errMsg || t('sider.fetchTopicsError', { msg: '' }))
                    setExpandedKeys((prev) => prev.filter((k) => k !== node.key))
                    return
                }
                dispatch(
                    actions.kafkaCluster.setClusterTopics({
                        clusterId: clusterId,
                        topics: result.topics
                    })
                )
                setExpandedKeys((prev) => (prev.includes(node.key) ? prev : [...prev, node.key]))
            } catch (e) {
                message.error(t('sider.fetchTopicsError', { msg: (e as Error).message }))
            } finally {
                setLoadingTopicKeys((prev) => {
                    const next = new Set(prev)
                    next.delete(key)
                    return next
                })
            }
        },
        [dispatch, message, t]
    )

    const titleRender = (node: ClusterTreeNode): React.ReactNode => {
        if (node.type === 'cluster-node') {
            return (
                <Space size={6}>
                    <ClusterOutlined style={{ color: 'var(--ks-brand)' }} />
                    <Typography.Text strong style={{ whiteSpace: 'nowrap' }}>
                        {node.title as string}
                    </Typography.Text>
                </Space>
            )
        } else if (node.type === 'cluster-info') {
            return (
                <Space size={6}>
                    <DashboardOutlined style={{ color: '#10b981' }} />
                    <span style={{ whiteSpace: 'nowrap' }}>{t('sider.clusterInfo')}</span>
                </Space>
            )
        } else if (node.type === 'cluster-config') {
            return (
                <Space size={6}>
                    <SettingOutlined style={{ color: '#64748b' }} />
                    <span style={{ whiteSpace: 'nowrap' }}>{t('sider.clusterConfig')}</span>
                </Space>
            )
        } else if (node.type === 'cluster-topic') {
            const isLoading = loadingTopicKeys.has(node.key)
            const count = node.children?.length || 0
            return (
                <Space size={6}>
                    <DatabaseOutlined style={{ color: '#0ea5e9' }} />
                    <span style={{ whiteSpace: 'nowrap' }}>{t('sider.topics')}</span>
                    {count > 0 && (
                        <Badge
                            count={count}
                            overflowCount={999}
                            size="small"
                            color="rgba(16, 185, 129, 0.16)"
                            style={{ color: 'var(--ks-brand)', fontWeight: 600, boxShadow: 'none' }}
                        />
                    )}
                    <Tooltip title={t('sider.refreshTopics')}>
                        <Button
                            icon={<SyncOutlined spin={isLoading} />}
                            type="text"
                            size="small"
                            onClick={async (e) => {
                                e.stopPropagation()
                                e.preventDefault()
                                await refreshTopics(node)
                            }}
                            onMouseDown={(e) => e.stopPropagation()}
                            onMouseUp={(e) => e.stopPropagation()}
                        />
                    </Tooltip>
                </Space>
            )
        } else if (node.type === 'topic-item') {
            return (
                <Space size={6}>
                    <MessageOutlined style={{ color: selectedKeys.includes(node.key) ? 'var(--ks-brand)' : undefined, opacity: selectedKeys.includes(node.key) ? 1 : 0.72, fontSize: 12 }} />
                    <span
                        className="ks-mono"
                        style={{ whiteSpace: 'nowrap', fontSize: 12 }}
                    >
                        {node.title as string}
                    </span>
                </Space>
            )
        }
        return <span style={{ whiteSpace: 'nowrap' }}>{node.title as string}</span>
    }

    const onLoadData = useCallback(
        async (node: ClusterTreeNode) => {
            if (node.children && node.children.length > 0) {
                return
            }
            if (node.type === 'cluster-topic') {
                await refreshTopics(node)
            }
        },
        [refreshTopics]
    )

    const onExpand = (keys: React.Key[]) => {
        setExpandedKeys(keys)
    }

    useEffect(() => {
        const loadTreeData = async () => {
            const clusters = await kafkaClusterService.findAll()
            dispatch(actions.kafkaCluster.initClusters(clusters))
        }
        loadTreeData()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    if (!treeData || treeData.length === 0) {
        return (
            <div
                style={{
                    height: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 16
                }}
            >
                <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={
                        <Space orientation="vertical" size={2}>
                            <Typography.Text type="secondary">
                                {t('sider.emptyClusters')}
                            </Typography.Text>
                            <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                                {t('sider.emptyClustersHint')}
                            </Typography.Text>
                        </Space>
                    }
                />
            </div>
        )
    }

    return (
        <Tree
            checkable
            blockNode
            selectedKeys={selectedKeys}
            onSelect={(keys) => {
                if (keys.length > 0) {
                    setSelectedKeys(keys)
                }
            }}
            expandedKeys={expandedKeys}
            onExpand={onExpand}
            showLine={false}
            showIcon={false}
            onCheck={onClusterChecked}
            onClick={onClusterClick}
            loadData={onLoadData}
            treeData={treeData}
            titleRender={titleRender}
        />
    )
}
