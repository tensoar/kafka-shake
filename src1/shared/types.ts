export type Mechainsm = 'plain' | 'scram-sha-256' | 'scram-sha-512' | 'oauthbearer'

export type SSLSourceType = 'file' | 'value'

export type FetchQueryMode = 'count' | 'timestamp' | 'content'
export type ContentMatchMode = 'contains' | 'regex'

export interface IKafkaMessage {
    offset: number
    partition: number
    key: string
    value: string
    timestamp: number
}

export interface IKafkaMessageDiaptchType {
    topicId: string
    message: IKafkaMessage | IKafkaMessage[]
}

export interface IBrokerInfo {
    nodeId: number
    host: string
    port: number
    isController: boolean
}

export interface IConfigEntry {
    configName: string
    configValue: string | null
    isDefault: boolean
    isSensitive: boolean
    readOnly: boolean
    configSource?: string
}

export interface IPartitionMetadata {
    partitionId: number
    leader: number
    replicas: number[]
    isr: number[]
    offlineReplicas: number[]
    low: string | null
    high: string | null
    messageCount: number | null
}

export interface ITopicMetadataInfo {
    name: string
    isInternal: boolean
    partitionCount: number
    replicationFactor: number
    totalMessages: number
    underReplicatedCount: number
    offlineCount: number
    partitions: IPartitionMetadata[]
}

export interface IConsumerGroupInfo {
    groupId: string
    protocolType: string
    state?: string
    protocol?: string
    membersCount: number
}

export interface IKafkaClusterInfoSummary {
    brokerCount: number
    topicCount: number
    internalTopicCount: number
    totalPartitions: number
    totalMessages: number
    underReplicatedPartitions: number
    offlinePartitions: number
    consumerGroupCount: number
}

export interface IKafkaClusterInfo {
    clusterId: string | null
    controllerId: number | null
    connectionTimeMs: number
    fetchedAt: number
    clusterName: string
    configuredBrokers: string[]
    clientId: string
    useSSL: boolean
    saslMechanism: string
    brokers: IBrokerInfo[]
    brokerConfigs: Record<number, IConfigEntry[]>
    topics: ITopicMetadataInfo[]
    consumerGroups: IConsumerGroupInfo[]
    summary: IKafkaClusterInfoSummary
    warnings: string[]
}

export type KafkaAction =
    | 'fetch-message'
    | 'cancel-fetch'
    | 'disconnect'
    | 'start-consumer'
    | 'stop-consumer'
    | 'fetch-topics'
    | 'fetch-cluster-info'
    | 'clear-client'

export interface KafkaActionPayloadBase {
    clusterId: number
}

export interface KafkaActionPayloadStartConsumer extends KafkaActionPayloadBase {
    action: 'start-consumer'
    topic: string
}

export interface KafkaActionPayloadFetchMessage extends KafkaActionPayloadBase {
    action: 'fetch-message'
    requestId?: string
    queryMode: FetchQueryMode
    offset?: number
    direction: 'latest' | 'oldest'
    count: number
    targetTimestamp?: number
    matchMode?: ContentMatchMode
    matchPattern?: string
    topic: string
}

export interface KafkaActionPayloadCancelFetch extends KafkaActionPayloadBase {
    action: 'cancel-fetch'
    requestId: string
}

export interface KafkaActionPayloadFectchTopics extends KafkaActionPayloadBase {
    action: 'fetch-topics'
}

export interface KafkaActionPayloadFetchClusterInfo extends KafkaActionPayloadBase {
    action: 'fetch-cluster-info'
}

export interface KafkaActionPayloadClearClient extends KafkaActionPayloadBase {
    action: 'clear-client'
}

export type KafkaActionPayload =
    | KafkaActionPayloadStartConsumer
    | KafkaActionPayloadFetchMessage
    | KafkaActionPayloadCancelFetch
    | KafkaActionPayloadFectchTopics
    | KafkaActionPayloadFetchClusterInfo
    | KafkaActionPayloadClearClient

export interface KafkaActionResultBase {
    clusterId: number
    sucess: boolean
    errMsg?: string
}

export interface KafkaActionResultStartConsumer extends KafkaActionResultBase {
    action: 'start-consumer'
    topic: string
    success: boolean
}

export interface KafkaActionResultFetchMessage extends KafkaActionResultBase {
    action: 'fetch-message'
    topic: string
    messages: IKafkaMessage[]
    canceled?: boolean
    timeout?: boolean
    elapsedMs?: number
}

export interface KafkaActionResultCancelFetch extends KafkaActionResultBase {
    action: 'cancel-fetch'
    requestId: string
}

export interface KafkaActionResultFetchTopics extends KafkaActionResultBase {
    action: 'fetch-topics'
    topics: string[]
}

export interface KafkaActionResultFetchClusterInfo extends KafkaActionResultBase {
    action: 'fetch-cluster-info'
    info: IKafkaClusterInfo | null
}

export interface KafkaActionResultClearClient extends KafkaActionResultBase {
    action: 'clear-client'
}

export type KafkaActionResult =
    | KafkaActionResultStartConsumer
    | KafkaActionResultFetchMessage
    | KafkaActionResultCancelFetch
    | KafkaActionResultFetchTopics
    | KafkaActionResultFetchClusterInfo
    | KafkaActionResultClearClient
