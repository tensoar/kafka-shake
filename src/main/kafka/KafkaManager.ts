import KafkaClusterService from '@main/db/service/KafkaClusterService'
import SASLConfService from '@main/db/service/SASLService'
import {
    IBrokerInfo,
    IConfigEntry,
    IConsumerGroupInfo,
    IKafkaClusterInfo,
    IKafkaMessage,
    IPartitionMetadata,
    ITopicMetadataInfo,
    IKafkaMessageDiaptchType,
    KafkaActionPayloadBase,
    KafkaActionPayloadCancelFetch,
    KafkaActionPayloadCreatePartitions,
    KafkaActionPayloadCreateTopic,
    KafkaActionPayloadDeleteTopic,
    KafkaActionPayloadFetchMessage,
    KafkaActionPayloadPublishMessage,
    KafkaActionPayloadStartConsumer,
    KafkaActionPayloadStopConsumer,
    KafkaActionPayloadTestConnection,
    KafkaActionResult,
    KafkaActionResultCancelFetch,
    KafkaActionResultClearClient,
    KafkaActionResultCreatePartitions,
    KafkaActionResultCreateTopic,
    KafkaActionResultDeleteTopic,
    KafkaActionResultFetchClusterInfo,
    KafkaActionResultFetchMessage,
    KafkaActionResultFetchTopics,
    KafkaActionResultPublishMessage,
    KafkaActionResultStartConsumer,
    KafkaActionResultStopConsumer,
    KafkaActionResultTestConnection
} from '@shared/types'
import { BrowserWindow } from 'electron'
import { ConfigResourceTypes, Consumer, Kafka, KafkaConfig, Producer, SASLOptions } from 'kafkajs'

interface ActiveFetchTask {
    canceled: boolean
    timedOut: boolean
    consumers: Set<Consumer>
    cancel: () => Promise<void>
}

export default class KafkaManager {
    private readonly kafkaClients = new Map<number, Kafka>()
    private readonly kafkaProducers = new Map<number, Producer>()
    private readonly liveConsumers = new Map<string, Consumer>()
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
                            value: saslConf?.token || ''
                        }
                    }
                }
            } else {
                kafkaConfig.sasl = {
                    mechanism: cluster.saslMechanism,
                    username: saslConf?.username || '',
                    password: saslConf?.password || ''
                } as SASLOptions
            }
        }
        const kafka = new Kafka(kafkaConfig)
        this.kafkaClients.set(clusterId, kafka)
        return kafka
    }

    clearKafkaClient(clusterId: number): KafkaActionResultClearClient {
        console.log('Clear client for clust: ', clusterId)
        const producer = this.kafkaProducers.get(clusterId)
        if (producer) {
            producer.disconnect().catch(() => {})
            this.kafkaProducers.delete(clusterId)
        }
        const prefix = `${clusterId}:`
        for (const [key, consumer] of this.liveConsumers.entries()) {
            if (key.startsWith(prefix)) {
                consumer.disconnect().catch(() => {})
                this.liveConsumers.delete(key)
            }
        }
        this.kafkaClients.delete(clusterId)
        return {
            clusterId,
            action: 'clear-client',
            sucess: true
        }
    }

    async cleanupAll(): Promise<void> {
        const tasks: Promise<unknown>[] = []
        for (const task of this.activeFetches.values()) {
            tasks.push(task.cancel())
        }
        for (const consumer of this.liveConsumers.values()) {
            tasks.push(consumer.disconnect().catch(() => {}))
        }
        this.liveConsumers.clear()
        for (const producer of this.kafkaProducers.values()) {
            tasks.push(producer.disconnect().catch(() => {}))
        }
        this.kafkaProducers.clear()
        await Promise.allSettled(tasks)
    }

    private async getProducer(clusterId: number): Promise<Producer | null> {
        const cached = this.kafkaProducers.get(clusterId)
        if (cached) return cached
        const kafka = await this.getKafkaClient(clusterId)
        if (!kafka) return null
        const producer = kafka.producer()
        await producer.connect()
        this.kafkaProducers.set(clusterId, producer)
        return producer
    }

    async publishMessage({
        clusterId,
        topic,
        key,
        value,
        partition
    }: KafkaActionPayloadPublishMessage): Promise<KafkaActionResultPublishMessage> {
        const result: KafkaActionResultPublishMessage = {
            action: 'publish-message',
            clusterId,
            topic,
            sucess: true
        }
        try {
            const producer = await this.getProducer(clusterId)
            if (!producer) {
                result.sucess = false
                result.errMsg = 'Kafka cluster was not found'
                return result
            }
            const recordMeta = await producer.send({
                topic,
                messages: [
                    {
                        key: key ? key : undefined,
                        value,
                        partition: typeof partition === 'number' ? partition : undefined
                    }
                ]
            })
            if (recordMeta && recordMeta.length > 0) {
                result.partition = recordMeta[0].partition
                result.baseOffset = recordMeta[0].baseOffset
            }
            return result
        } catch (e: unknown) {
            result.sucess = false
            result.errMsg = `Publish message failed: ${(e as Error).message}`
            // Reset producer cache on connection failure so next send reconnects cleanly
            const old = this.kafkaProducers.get(clusterId)
            if (old) {
                old.disconnect().catch(() => {})
                this.kafkaProducers.delete(clusterId)
            }
            return result
        }
    }

    async startConsumer({
        clusterId,
        topic
    }: KafkaActionPayloadStartConsumer): Promise<KafkaActionResultStartConsumer> {
        const topicId = `${clusterId}:${topic}`
        const result: KafkaActionResultStartConsumer = {
            action: 'start-consumer',
            clusterId,
            topic,
            sucess: true,
            success: true
        }

        // Stop any existing consumer on the same topic
        await this.stopConsumer({ action: 'stop-consumer', clusterId, topic })

        const kafka = await this.getKafkaClient(clusterId)
        if (!kafka) {
            result.sucess = false
            result.success = false
            result.errMsg = 'Kafka cluster was not found'
            return result
        }

        const groupId = `kafka-shake-live-${topic}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
        const consumer = kafka.consumer({ groupId, sessionTimeout: 30 * 1000 })

        try {
            await consumer.connect()
            await consumer.subscribe({ topic, fromBeginning: false })
            this.liveConsumers.set(topicId, consumer)

            await consumer.run({
                eachBatch: async ({ batch, isRunning, isStale }) => {
                    if (!isRunning() || isStale()) return
                    const parsed: IKafkaMessage[] = batch.messages.map((message) => ({
                        partition: batch.partition,
                        offset: parseInt(message.offset, 10),
                        key: message.key?.toString() || '',
                        value: message.value?.toString() || '',
                        timestamp: parseInt(message.timestamp, 10)
                    }))
                    if (parsed.length > 0) {
                        const payload: IKafkaMessageDiaptchType = {
                            topicId,
                            message: parsed.reverse()
                        }
                        BrowserWindow.getAllWindows().forEach((win) => {
                            if (!win.isDestroyed()) {
                                win.webContents.send('kafka-live-message', payload)
                            }
                        })
                    }
                }
            })

            return result
        } catch (e: unknown) {
            this.liveConsumers.delete(topicId)
            await consumer.disconnect().catch(() => {})
            result.sucess = false
            result.success = false
            result.errMsg = `Start live consumer failed: ${(e as Error).message}`
            return result
        }
    }

    async stopConsumer({
        clusterId,
        topic
    }: KafkaActionPayloadStopConsumer): Promise<KafkaActionResultStopConsumer> {
        const topicId = `${clusterId}:${topic}`
        const consumer = this.liveConsumers.get(topicId)
        if (consumer) {
            this.liveConsumers.delete(topicId)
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
        }
        return {
            action: 'stop-consumer',
            clusterId,
            topic,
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
        const admin = kafka.admin()
        try {
            await admin.connect()
            const topics = await admin.listTopics()
            result.topics = topics.filter((t) => !t.startsWith('__consumer_offsets'))
            console.log('topic list: ', topics)
            return result
        } catch (e: unknown) {
            result.sucess = false
            result.errMsg = `Fetch topics errored: ${(e as Error).message}`
            return result
        } finally {
            await admin.disconnect().catch(() => {})
        }
    }

    async fetchClusterInfo({
        clusterId
    }: KafkaActionPayloadBase): Promise<KafkaActionResultFetchClusterInfo> {
        const startTime = Date.now()
        const result: KafkaActionResultFetchClusterInfo = {
            action: 'fetch-cluster-info',
            sucess: true,
            clusterId,
            info: null
        }

        const cluster = await this.kafkaClusterService.findOneById(clusterId)
        if (!cluster) {
            result.sucess = false
            result.errMsg = 'Kafka cluster was not found'
            return result
        }

        const kafka = await this.getKafkaClient(clusterId)
        if (!kafka) {
            result.sucess = false
            result.errMsg = 'Failed to create Kafka client'
            return result
        }

        const warnings: string[] = []
        const admin = kafka.admin()

        try {
            await admin.connect()
            const connectionTimeMs = Date.now() - startTime

            // 1. Describe cluster (clusterId, controller, brokers)
            const clusterDesc = await admin.describeCluster()
            const controllerId =
                typeof clusterDesc.controller === 'number' ? clusterDesc.controller : null
            const brokers: IBrokerInfo[] = (clusterDesc.brokers || [])
                .map((b) => ({
                    nodeId: b.nodeId,
                    host: b.host,
                    port: b.port,
                    isController: controllerId !== null && b.nodeId === controllerId
                }))
                .sort((a, b) => a.nodeId - b.nodeId)

            // 2. Describe broker configs
            const brokerConfigs: Record<number, IConfigEntry[]> = {}
            if (brokers.length > 0) {
                try {
                    const descConfigs = await admin.describeConfigs({
                        includeSynonyms: false,
                        resources: brokers.map((b) => ({
                            type: ConfigResourceTypes.BROKER,
                            name: String(b.nodeId)
                        }))
                    })
                    for (const resource of descConfigs.resources || []) {
                        const nodeId = parseInt(resource.resourceName, 10)
                        if (Number.isNaN(nodeId)) continue
                        if (resource.errorCode && resource.errorCode !== 0) {
                            warnings.push(
                                `Broker ${nodeId} config warning: ${resource.errorMessage || `errorCode ${resource.errorCode}`}`
                            )
                            brokerConfigs[nodeId] = []
                            continue
                        }
                        brokerConfigs[nodeId] = (resource.configEntries || [])
                            .map((entry) => ({
                                configName: entry.configName,
                                configValue: entry.configValue ?? null,
                                isDefault: Boolean(entry.isDefault),
                                isSensitive: Boolean(entry.isSensitive),
                                readOnly: Boolean(entry.readOnly)
                            }))
                            .sort((a, b) => a.configName.localeCompare(b.configName))
                    }
                } catch (e: unknown) {
                    warnings.push(`Failed to describe broker configs: ${(e as Error).message}`)
                }
            }

            // 3. Fetch topic metadata and offsets
            let topics: ITopicMetadataInfo[] = []
            let internalTopicCount = 0
            try {
                const topicMeta = await admin.fetchTopicMetadata()
                const rawTopics = topicMeta.topics || []

                const topicInfos = await Promise.all(
                    rawTopics.map(async (t): Promise<ITopicMetadataInfo> => {
                        const isInternal = t.name.startsWith('__')
                        if (isInternal) {
                            internalTopicCount++
                        }

                        const offsetMap = new Map<number, { low: string; high: string }>()
                        if (!isInternal && t.partitions && t.partitions.length > 0) {
                            try {
                                const offsets = await admin.fetchTopicOffsets(t.name)
                                for (const o of offsets) {
                                    offsetMap.set(o.partition, { low: o.low, high: o.high })
                                }
                            } catch {
                                // Ignore individual topic offset errors (e.g. ACL restricted)
                            }
                        }

                        let totalMessages = 0
                        let underReplicatedCount = 0
                        let offlineCount = 0
                        let replicationFactor = 0

                        const partitions: IPartitionMetadata[] = (t.partitions || [])
                            .map((p) => {
                                const replicas = p.replicas || []
                                const isr = p.isr || []
                                const offlineReplicas = (
                                    p as { offlineReplicas?: number[] }
                                ).offlineReplicas || []

                                if (replicas.length > replicationFactor) {
                                    replicationFactor = replicas.length
                                }
                                if (isr.length < replicas.length) {
                                    underReplicatedCount++
                                }
                                if (p.leader < 0) {
                                    offlineCount++
                                }

                                const off = offsetMap.get(p.partitionId)
                                let messageCount: number | null = null
                                if (off) {
                                    const lowNum = parseInt(off.low, 10)
                                    const highNum = parseInt(off.high, 10)
                                    if (!Number.isNaN(lowNum) && !Number.isNaN(highNum)) {
                                        messageCount = Math.max(0, highNum - lowNum)
                                        totalMessages += messageCount
                                    }
                                }

                                return {
                                    partitionId: p.partitionId,
                                    leader: p.leader,
                                    replicas,
                                    isr,
                                    offlineReplicas,
                                    low: off?.low ?? null,
                                    high: off?.high ?? null,
                                    messageCount
                                }
                            })
                            .sort((a, b) => a.partitionId - b.partitionId)

                        return {
                            name: t.name,
                            isInternal,
                            partitionCount: partitions.length,
                            replicationFactor,
                            totalMessages,
                            underReplicatedCount,
                            offlineCount,
                            partitions
                        }
                    })
                )

                topics = topicInfos.sort((a, b) => {
                    if (a.isInternal !== b.isInternal) return a.isInternal ? 1 : -1
                    return a.name.localeCompare(b.name)
                })
            } catch (e: unknown) {
                warnings.push(`Failed to fetch topic metadata: ${(e as Error).message}`)
            }

            // 4. List & describe consumer groups
            let consumerGroups: IConsumerGroupInfo[] = []
            try {
                const listed = await admin.listGroups()
                const groups = listed.groups || []
                const groupIds = groups.map((g) => g.groupId)
                const descMap = new Map<
                    string,
                    { state?: string; protocol?: string; membersCount: number }
                >()

                if (groupIds.length > 0 && groupIds.length <= 200) {
                    try {
                        const described = await admin.describeGroups(groupIds)
                        for (const dg of described.groups || []) {
                            descMap.set(dg.groupId, {
                                state: dg.state,
                                protocol: dg.protocol,
                                membersCount: dg.members ? dg.members.length : 0
                            })
                        }
                    } catch (e: unknown) {
                        warnings.push(
                            `Failed to describe consumer groups: ${(e as Error).message}`
                        )
                    }
                }

                consumerGroups = groups
                    .map((g) => {
                        const detail = descMap.get(g.groupId)
                        return {
                            groupId: g.groupId,
                            protocolType: g.protocolType || '',
                            state: detail?.state,
                            protocol: detail?.protocol,
                            membersCount: detail?.membersCount ?? 0
                        }
                    })
                    .sort((a, b) => a.groupId.localeCompare(b.groupId))
            } catch (e: unknown) {
                warnings.push(`Failed to list consumer groups: ${(e as Error).message}`)
            }

            const totalPartitions = topics.reduce((acc, t) => acc + t.partitionCount, 0)
            const totalMessages = topics.reduce(
                (acc, t) => acc + (t.isInternal ? 0 : t.totalMessages),
                0
            )
            const underReplicatedPartitions = topics.reduce(
                (acc, t) => acc + t.underReplicatedCount,
                0
            )
            const offlinePartitions = topics.reduce((acc, t) => acc + t.offlineCount, 0)

            const info: IKafkaClusterInfo = {
                clusterId: clusterDesc.clusterId || null,
                controllerId,
                connectionTimeMs,
                fetchedAt: Date.now(),
                clusterName: cluster.clusterName,
                configuredBrokers: cluster.brokers || [],
                clientId: cluster.clientId || '',
                useSSL: Boolean(cluster.useSSL),
                saslMechanism: cluster.saslMechanism || 'none',
                brokers,
                brokerConfigs,
                topics,
                consumerGroups,
                summary: {
                    brokerCount: brokers.length,
                    topicCount: topics.filter((t) => !t.isInternal).length,
                    internalTopicCount,
                    totalPartitions,
                    totalMessages,
                    underReplicatedPartitions,
                    offlinePartitions,
                    consumerGroupCount: consumerGroups.length
                },
                warnings
            }

            result.info = info
            return result
        } catch (e: unknown) {
            result.sucess = false
            result.errMsg = `Fetch cluster info errored: ${(e as Error).message}`
            return result
        } finally {
            await admin.disconnect().catch(() => {})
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
        timeoutSeconds: customTimeoutSeconds,
        targetTimestamp,
        matchMode = 'contains',
        matchPattern = '',
        topic,
        clusterId
    }: KafkaActionPayloadFetchMessage): Promise<KafkaActionResultFetchMessage> {
        const startTime = Date.now()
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
        const timeOffsetsMap = new Map<number, number>()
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

        const defaultTimeout =
            queryMode === 'content'
                ? this.CONTENT_MATCH_TIMEOUT_SECONDS
                : this.FETCH_TIME_OUT_SECONDS
        const timeoutSeconds =
            typeof customTimeoutSeconds === 'number' && customTimeoutSeconds >= 5
                ? customTimeoutSeconds
                : defaultTimeout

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
                    startOffset = low
                    maxOffset = high - 1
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
            result.elapsedMs = Date.now() - startTime

            if (task.timedOut) {
                result.timeout = true
                result.sucess = false
                result.errMsg =
                    queryMode === 'content'
                        ? `Content match timeout after ${timeoutSeconds}s (${allMessages.length} matched messages returned)`
                        : `Fetch messages timeout (${timeoutSeconds}s)`
            } else if (task.canceled) {
                result.canceled = true
            }
        } finally {
            clearTimeout(globalTimeout)
            this.activeFetches.delete(taskKey)
        }

        return result
    }


    async testConnection(
        payload: KafkaActionPayloadTestConnection
    ): Promise<KafkaActionResultTestConnection> {
        const startTime = Date.now()
        try {
            let password = payload.saslPassword || ''
            if (
                payload.saslMechanism !== 'none' &&
                !password &&
                typeof payload.clusterId === 'number' &&
                !Number.isNaN(payload.clusterId)
            ) {
                const existingSasl = await this.saslConfService.findFirstBy({
                    clusterId: payload.clusterId
                })
                if (existingSasl?.password) {
                    password = existingSasl.password
                }
            }

            const kafkaConfig: KafkaConfig = {
                clientId: payload.clientId || 'kafka-shake-test_' + Date.now(),
                brokers: payload.brokers,
                ssl: payload.useSSL ? true : false,
                connectionTimeout: 8000,
                requestTimeout: 8000
            }

            if (payload.saslMechanism !== 'none') {
                if (payload.saslMechanism === 'oauthbearer') {
                    kafkaConfig.sasl = {
                        mechanism: 'oauthbearer',
                        oauthBearerProvider: async () => ({ value: password })
                    }
                } else {
                    kafkaConfig.sasl = {
                        mechanism: payload.saslMechanism,
                        username: payload.saslUsername || '',
                        password
                    } as SASLOptions
                }
            }

            const testKafka = new Kafka(kafkaConfig)
            const admin = testKafka.admin()
            try {
                await admin.connect()
                const desc = await admin.describeCluster()
                return {
                    action: 'test-connection',
                    sucess: true,
                    latencyMs: Date.now() - startTime,
                    clusterIdStr: desc.clusterId || null,
                    brokerCount: desc.brokers?.length || 0,
                    controllerId: typeof desc.controller === 'number' ? desc.controller : null
                }
            } finally {
                await admin.disconnect().catch(() => {})
            }
        } catch (e: unknown) {
            return {
                action: 'test-connection',
                sucess: false,
                latencyMs: Date.now() - startTime,
                errMsg: (e as Error).message
            }
        }
    }

    async createTopic({
        clusterId,
        topic,
        numPartitions,
        replicationFactor,
        configEntries
    }: KafkaActionPayloadCreateTopic): Promise<KafkaActionResultCreateTopic> {
        const result: KafkaActionResultCreateTopic = {
            action: 'create-topic',
            clusterId,
            topic,
            sucess: true
        }
        const kafka = await this.getKafkaClient(clusterId)
        if (!kafka) {
            result.sucess = false
            result.errMsg = 'Kafka cluster was not found'
            return result
        }
        const admin = kafka.admin()
        try {
            await admin.connect()
            const created = await admin.createTopics({
                waitForLeaders: true,
                topics: [
                    {
                        topic,
                        numPartitions,
                        replicationFactor,
                        configEntries: (configEntries || []).filter(
                            (e) => e.name.trim() && e.value.trim()
                        )
                    }
                ]
            })
            if (!created) {
                result.sucess = false
                result.errMsg = `Topic "${topic}" already exists or could not be created`
            }
            return result
        } catch (e: unknown) {
            result.sucess = false
            result.errMsg = `Create topic failed: ${(e as Error).message}`
            return result
        } finally {
            await admin.disconnect().catch(() => {})
        }
    }

    async deleteTopic({
        clusterId,
        topic
    }: KafkaActionPayloadDeleteTopic): Promise<KafkaActionResultDeleteTopic> {
        const result: KafkaActionResultDeleteTopic = {
            action: 'delete-topic',
            clusterId,
            topic,
            sucess: true
        }
        const kafka = await this.getKafkaClient(clusterId)
        if (!kafka) {
            result.sucess = false
            result.errMsg = 'Kafka cluster was not found'
            return result
        }
        const admin = kafka.admin()
        try {
            await admin.connect()
            await admin.deleteTopics({ topics: [topic] })
            return result
        } catch (e: unknown) {
            result.sucess = false
            result.errMsg = `Delete topic failed: ${(e as Error).message}`
            return result
        } finally {
            await admin.disconnect().catch(() => {})
        }
    }

    async createPartitions({
        clusterId,
        topic,
        count
    }: KafkaActionPayloadCreatePartitions): Promise<KafkaActionResultCreatePartitions> {
        const result: KafkaActionResultCreatePartitions = {
            action: 'create-partitions',
            clusterId,
            topic,
            sucess: true
        }
        const kafka = await this.getKafkaClient(clusterId)
        if (!kafka) {
            result.sucess = false
            result.errMsg = 'Kafka cluster was not found'
            return result
        }
        const admin = kafka.admin()
        try {
            await admin.connect()
            await admin.createPartitions({
                topicPartitions: [{ topic, count }]
            })
            return result
        } catch (e: unknown) {
            result.sucess = false
            result.errMsg = `Create partitions failed: ${(e as Error).message}`
            return result
        } finally {
            await admin.disconnect().catch(() => {})
        }
    }

    handleWokerMessage(message: KafkaActionResult) {
        BrowserWindow.getAllWindows().forEach((win) => {
            win.webContents.send(message.action, message)
        })
    }
}
