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
    maxSize?: number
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
    | 'publish-message'
    | 'fetch-topics'
    | 'fetch-cluster-info'
    | 'test-connection'
    | 'create-topic'
    | 'delete-topic'
    | 'create-partitions'
    | 'clear-client'

export interface KafkaActionPayloadBase {
    clusterId: number
}

export interface KafkaActionPayloadStartConsumer extends KafkaActionPayloadBase {
    action: 'start-consumer'
    topic: string
}

export interface KafkaActionPayloadStopConsumer extends KafkaActionPayloadBase {
    action: 'stop-consumer'
    topic: string
}

export interface KafkaActionPayloadPublishMessage extends KafkaActionPayloadBase {
    action: 'publish-message'
    topic: string
    key?: string
    value: string
    partition?: number
}

export interface KafkaActionPayloadFetchMessage extends KafkaActionPayloadBase {
    action: 'fetch-message'
    requestId?: string
    queryMode: FetchQueryMode
    offset?: number
    direction: 'latest' | 'oldest'
    count: number
    timeoutSeconds?: number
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


export interface KafkaActionPayloadTestConnection {
    action: 'test-connection'
    clusterId?: number
    brokers: string[]
    clientId?: string
    useSSL: boolean
    saslMechanism: 'none' | 'plain' | 'scram-sha-256' | 'scram-sha-512' | 'oauthbearer'
    saslUsername?: string
    saslPassword?: string
    saslToken?: string
    sslRejectUnauthorized?: boolean
    sslCa?: string
    sslCert?: string
    sslKey?: string
    sslPassphrase?: string
}

export interface KafkaActionPayloadCreateTopic extends KafkaActionPayloadBase {
    action: 'create-topic'
    topic: string
    numPartitions: number
    replicationFactor: number
    configEntries?: Array<{ name: string; value: string }>
}

export interface KafkaActionPayloadDeleteTopic extends KafkaActionPayloadBase {
    action: 'delete-topic'
    topic: string
}

export interface KafkaActionPayloadCreatePartitions extends KafkaActionPayloadBase {
    action: 'create-partitions'
    topic: string
    count: number
}

export interface KafkaActionResultTestConnection {
    action: 'test-connection'
    sucess: boolean
    latencyMs?: number
    clusterIdStr?: string | null
    brokerCount?: number
    controllerId?: number | null
    errMsg?: string
}

export interface KafkaActionResultCreateTopic extends KafkaActionResultBase {
    action: 'create-topic'
    topic: string
}

export interface KafkaActionResultDeleteTopic extends KafkaActionResultBase {
    action: 'delete-topic'
    topic: string
}

export interface KafkaActionResultCreatePartitions extends KafkaActionResultBase {
    action: 'create-partitions'
    topic: string
}

export type KafkaActionPayload =
    | KafkaActionPayloadStartConsumer
    | KafkaActionPayloadStopConsumer
    | KafkaActionPayloadPublishMessage
    | KafkaActionPayloadFetchMessage
    | KafkaActionPayloadCancelFetch
    | KafkaActionPayloadFectchTopics
    | KafkaActionPayloadFetchClusterInfo
    | KafkaActionPayloadTestConnection
    | KafkaActionPayloadCreateTopic
    | KafkaActionPayloadDeleteTopic
    | KafkaActionPayloadCreatePartitions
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

export interface KafkaActionResultStopConsumer extends KafkaActionResultBase {
    action: 'stop-consumer'
    topic: string
}

export interface KafkaActionResultPublishMessage extends KafkaActionResultBase {
    action: 'publish-message'
    topic: string
    partition?: number
    baseOffset?: string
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
    | KafkaActionResultStopConsumer
    | KafkaActionResultPublishMessage
    | KafkaActionResultFetchMessage
    | KafkaActionResultCancelFetch
    | KafkaActionResultFetchTopics
    | KafkaActionResultFetchClusterInfo
    | KafkaActionResultTestConnection
    | KafkaActionResultCreateTopic
    | KafkaActionResultDeleteTopic
    | KafkaActionResultCreatePartitions
    | KafkaActionResultClearClient
