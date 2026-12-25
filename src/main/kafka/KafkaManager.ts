import KafkaClusterService from '@main/db/service/KafkaClusterService'
import SASLConfService from '@main/db/service/SASLService'
import {
    IKafkaMessage,
    KafkaActionResult,
    KafkaActionResultCancelFetch,
    KafkaActionResultFetchMessage,
    KafkaActionResultFetchTopics,
    KafkaActionPayloadBase,
    KafkaActionPayloadCancelFetch,
    KafkaActionPayloadFetchMessage,
    KafkaActionResultClearClient
} from '@shared/types'
import { BrowserWindow } from 'electron'
import { Consumer, Kafka, KafkaConfig, SASLOptions } from 'kafkajs'

interface ActiveFetchTask {
    canceled: boolean
    timedOut: boolean
    consumers: Set<Consumer>
    cancel: () => Promise<void>
}

export default class KafkaManager {
    private readonly kafkaClients = new Map<number, Kafka>()
    private readonly activeFetches = new Map<string, ActiveFetchTask>()
    private readonly kafkaClusterService = KafkaClusterService.instance()
    private readonly saslConfService = SASLConfService.instance()
    private readonly FETCH_TIME_OUT_SECONDS = 50
    private readonly CONTENT_MATCH_TIMEOUT_SECONDS = 10 * 60 // 10 minutes

    async getKafkaClient(clusterId: number): Promise<Kafka | null> {
        if (this.kafkaClients.get(clusterId)) {
            return this.kafkaClients.get(clusterId)!
        }
        const cluster = await this.kafkaClusterService.findOneById(clusterId)
        if (!cluster) {
            console.log(`No cluster with id: ${clusterId}`)
            return null
        }
        console.log('cluster: ', cluster)
        const saslConf = await this.saslConfService.findFirstBy({ clusterId })
        console.log('saslConf: ', saslConf)
        const kafkaConfig: KafkaConfig = {
            clientId: cluster.clientId || 'kafka-shake_' + new Date().getTime(),
            brokers: cluster.brokers,
            ssl: cluster.useSSL
        }
        if (cluster.saslMechanism != 'none') {
            if (cluster.saslMechanism == 'oauthbearer') {
                kafkaConfig.sasl = {
                    mechanism: 'oauthbearer',
                    oauthBearerProvider: async () => {
                        return {
                            value: saslConf.token
                        }
                    }
                }
            } else {
                kafkaConfig.sasl = {
                    mechanism: cluster.saslMechanism,
                    username: saslConf.username,
                    password: saslConf.password
                } as SASLOptions
            }
        }
        const kafka = new Kafka(kafkaConfig)
        return kafka
    }

    clearKafkaClient(clusterId: number): KafkaActionResultClearClient {
        console.log('Clear client for clust: ', clusterId)
        this.kafkaClients.delete(clusterId)
        return {
            clusterId,
            action: 'clear-client',
            sucess: true
        }
    }

    async cancelFetch({
        clusterId,
        requestId
    }: KafkaActionPayloadCancelFetch): Promise<KafkaActionResultCancelFetch> {
        const task = this.activeFetches.get(requestId)
        if (task) {
            await task.cancel()
        }
        return {
            action: 'cancel-fetch',
            clusterId,
            requestId,
            sucess: true
        }
    }

    async fetchTopics({
        clusterId
    }: KafkaActionPayloadBase): Promise<KafkaActionResultFetchTopics> {
        console.log('fetch topics ...')
        const kafka = await this.getKafkaClient(clusterId)
        const result: KafkaActionResultFetchTopics = {
            action: 'fetch-topics',
            sucess: true,
            clusterId,
            topics: []
        }
        if (!kafka) {
            result.sucess = false
            result.errMsg = 'Kafka cluster was not found'
            console.error(`No kafka cluster with id ${clusterId}`)
            return result
        }
        try {
            const admin = kafka!.admin()
            await admin.connect()
            const topics = await admin.listTopics()
            result.topics = topics.filter((t) => !t.startsWith('__consumer_offsets'))
            console.log('topic list: ', topics)
            await admin.disconnect()
            return result
        } catch (e: unknown) {
            result.sucess = false
            result.errMsg = `Fetch topics errored: ${(e as Error).message}`
            return result
        }
    }

    private buildMatcher(
        matchMode: 'contains' | 'regex' = 'contains',
        pattern: string = ''
    ): (msg: IKafkaMessage) => boolean {
        if (matchMode === 'regex') {
            const reg = new RegExp(pattern)
            return (msg) => reg.test(msg.value) || reg.test(msg.key)
        }
        const lower = pattern.toLowerCase()
        return (msg) =>
            msg.value.toLowerCase().includes(lower) || msg.key.toLowerCase().includes(lower)
    }

    async fetchMessage({
        requestId,
        queryMode = 'count',
        direction,
        count,
        targetTimestamp,
        matchMode = 'contains',
        matchPattern = '',
        topic,
        clusterId
    }: KafkaActionPayloadFetchMessage): Promise<KafkaActionResultFetchMessage> {
        const kafka = await this.getKafkaClient(clusterId)
        const result: KafkaActionResultFetchMessage = {
            action: 'fetch-message',
            sucess: true,
            clusterId,
            topic,
            messages: []
        }
        if (!kafka) {
            result.sucess = false
            result.errMsg = 'Kafka cluster was not found'
            console.error(`No kafka cluster with id ${clusterId}`)
            return result
        }

        // Validate regex before connecting
        let matcher: ((msg: IKafkaMessage) => boolean) | null = null
        if (queryMode === 'content') {
            try {
                matcher = this.buildMatcher(matchMode, matchPattern)
            } catch (e: unknown) {
                result.sucess = false
                result.errMsg = `Invalid regex: ${(e as Error).message}`
                return result
            }
        }

        const admin = kafka.admin()
        await admin.connect()
        let topicOffsets: { partition: number; low: string; high: string }[] = []
        let timeOffsetsMap = new Map<number, number>()
        try {
            topicOffsets = await admin.fetchTopicOffsets(topic)
            if (queryMode === 'timestamp' && typeof targetTimestamp === 'number') {
                const timeOffsets = await admin.fetchTopicOffsetsByTimestamp(topic, targetTimestamp)
                timeOffsets.forEach((item) => {
                    timeOffsetsMap.set(item.partition, parseInt(item.offset, 10))
                })
            }
        } finally {
            await admin.disconnect()
        }

        if (topicOffsets.length === 0) {
            result.sucess = false
            result.errMsg = `Offsets of topic ${topic} is empty`
            return result
        }

        const taskKey = requestId || `fetch-${Date.now()}-${Math.random()}`
        const partitionResolvers = new Set<() => void>()
        const task: ActiveFetchTask = {
            canceled: false,
            timedOut: false,
            consumers: new Set<Consumer>(),
            cancel: async () => {
                if (task.canceled) return
                task.canceled = true
                const stops = Array.from(task.consumers).map(async (c) => {
                    try {
                        await c.stop()
                    } catch {
                        // ignore
                    }
                    try {
                        await c.disconnect()
                    } catch {
                        // ignore
                    }
                })
                task.consumers.clear()
                partitionResolvers.forEach((resolve) => resolve())
                partitionResolvers.clear()
                await Promise.allSettled(stops)
            }
        }
        this.activeFetches.set(taskKey, task)

        const timeoutSeconds =
            queryMode === 'content'
                ? this.CONTENT_MATCH_TIMEOUT_SECONDS
                : this.FETCH_TIME_OUT_SECONDS

        const globalTimeout = setTimeout(() => {
            if (!task.canceled) {
                task.timedOut = true
                task.cancel().catch(() => {})
            }
        }, timeoutSeconds * 1000)

        try {
            const fetchPromises = topicOffsets.map(async (partitionInfo) => {
                const partition = partitionInfo.partition
                const low = parseInt(partitionInfo.low, 10)
                const high = parseInt(partitionInfo.high, 10)

                if (low >= high) {
                    return []
                }

                let startOffset: number
                let maxOffset: number

                if (queryMode === 'timestamp') {
                    const tsOffset = timeOffsetsMap.get(partition)
                    if (tsOffset === undefined || tsOffset < 0) {
                        return []
                    }
                    if (direction === 'oldest') {
                        startOffset = Math.max(low, Math.min(tsOffset, high))
                        maxOffset = Math.min(startOffset + count - 1, high - 1)
                    } else {
                        const endExclusive = Math.min(tsOffset, high)
                        startOffset = Math.max(low, endExclusive - count)
                        maxOffset = endExclusive - 1
                    }
                } else if (queryMode === 'content') {
                    if (direction === 'oldest') {
                        startOffset = low
                        maxOffset = high - 1
                    } else {
                        // Content match from latest starts from recent end; Kafka reads forward so scan from low..high-1
                        startOffset = low
                        maxOffset = high - 1
                    }
                } else {
                    if (direction === 'oldest') {
                        startOffset = low
                        maxOffset = Math.min(startOffset + count - 1, high - 1)
                    } else {
                        startOffset = Math.max(low, high - count)
                        maxOffset = Math.min(startOffset + count - 1, high - 1)
                    }
                }

                if (startOffset > maxOffset || startOffset >= high) {
                    return []
                }
                if (task.canceled) {
                    return []
                }

                const groupId = `kafka-shake-fetch-${topic}-${partition}-${Date.now()}-${Math.random()}`
                const consumer = kafka.consumer({ groupId, sessionTimeout: 30 * 1000 })
                task.consumers.add(consumer)
                await consumer.connect()
                await consumer.subscribe({ topic, fromBeginning: false })

                const messages: IKafkaMessage[] = []
                let matchedCount = 0
                let finished = false
                let resolvePromise!: (value: IKafkaMessage[]) => void
                const promise = new Promise<IKafkaMessage[]>((resolve) => {
                    resolvePromise = resolve
                })

                const finish = () => {
                    if (finished) return
                    finished = true
                    partitionResolvers.delete(finish)
                    consumer.pause([{ topic, partitions: [partition] }])
                    setImmediate(async () => {
                        try {
                            await consumer.stop()
                        } catch {
                            // ignore
                        }
                        try {
                            await consumer.disconnect()
                        } catch {
                            // ignore
                        }
                        task.consumers.delete(consumer)
                        resolvePromise(messages)
                    })
                }
                partitionResolvers.add(finish)

                await consumer.run({
                    eachMessage: async ({ message }) => {
                        if (finished || task.canceled) {
                            finish()
                            return
                        }
                        const msgOffset = parseInt(message.offset, 10)
                        const parsedMsg: IKafkaMessage = {
                            partition,
                            offset: msgOffset,
                            key: message.key?.toString() || '',
                            value: message.value?.toString() || '',
                            timestamp: parseInt(message.timestamp, 10)
                        }

                        if (queryMode === 'content') {
                            if (matcher && matcher(parsedMsg)) {
                                messages.push(parsedMsg)
                                matchedCount++
                            }
                            if (matchedCount >= count || msgOffset >= maxOffset) {
                                finish()
                            }
                        } else {
                            messages.push(parsedMsg)
                            matchedCount++
                            if (msgOffset >= maxOffset || matchedCount >= count) {
                                finish()
                            }
                        }
                    }
                })

                consumer.seek({ topic, partition, offset: startOffset.toString() })
                return promise
            })

            const results = await Promise.allSettled(fetchPromises)
            const allMessages: IKafkaMessage[] = []
            results.forEach((res, index) => {
                if (res.status === 'fulfilled') {
                    allMessages.push(...res.value)
                } else {
                    console.error(
                        `Failed to fetch from partition ${topicOffsets[index].partition}:`,
                        res.reason
                    )
                }
            })

            allMessages.sort((a, b) => b.timestamp - a.timestamp)
            result.messages = allMessages

            if (task.timedOut) {
                result.timeout = true
                result.sucess = false
                result.errMsg =
                    queryMode === 'content'
                        ? `Content match timeout after 10 minutes (${allMessages.length} matched messages returned)`
                        : `Fetch messages timeout`
            } else if (task.canceled) {
                result.canceled = true
            }
        } finally {
            clearTimeout(globalTimeout)
            this.activeFetches.delete(taskKey)
        }

        return result
    }

    handleWokerMessage(message: KafkaActionResult) {
        BrowserWindow.getAllWindows().forEach((win) => {
            win.webContents.send(message.action, message)
        })
    }
}
