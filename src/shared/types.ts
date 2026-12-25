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

export type KafkaAction =
    | 'fetch-message'
    | 'cancel-fetch'
    | 'disconnect'
    | 'start-consumer'
    | 'stop-consumer'
    | 'fetch-topics'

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

export interface KafkaActionPayloadClearClient extends KafkaActionPayloadBase {
    action: 'clear-client'
}

export type KafkaActionPayload =
    | KafkaActionPayloadStartConsumer
    | KafkaActionPayloadFetchMessage
    | KafkaActionPayloadCancelFetch
    | KafkaActionPayloadFectchTopics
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
}

export interface KafkaActionResultCancelFetch extends KafkaActionResultBase {
    action: 'cancel-fetch'
    requestId: string
}

export interface KafkaActionResultFetchTopics extends KafkaActionResultBase {
    action: 'fetch-topics'
    topics: string[]
}

export interface KafkaActionResultClearClient extends KafkaActionResultBase {
    action: 'clear-client'
}

export type KafkaActionResult =
    | KafkaActionResultStartConsumer
    | KafkaActionResultFetchMessage
    | KafkaActionResultCancelFetch
    | KafkaActionResultFetchTopics
    | KafkaActionResultClearClient
