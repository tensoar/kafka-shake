import { TreeDataNode } from 'antd'

export type ClusterTreeNodeType =
    | 'cluster-node'
    | 'cluster-info'
    | 'cluster-config'
    | 'cluster-topic'
    | 'cluster-consumer'
    | 'topic-item'

export type ClusterTreeNode = TreeDataNode & {
    type: ClusterTreeNodeType
    children?: Array<{ type: ClusterTreeNodeType } & TreeDataNode>
}
