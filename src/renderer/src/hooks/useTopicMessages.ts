import kafkaUtil from '@renderer/util/KafkaUtil'
import { useDispatch, useSelector } from 'react-redux'
import { RootState } from '../redux/store'
import { useEffect, useRef } from 'react'
import { IKafkaMessage, IKafkaMessageDiaptchType } from '@shared/types'
import { actions } from '@renderer/redux/actions'

const EMPTY_MESSAGE: IKafkaMessage[] = []

export default function useTopicMessages(clusterId: number, topicName: string) {
    const dispatch = useDispatch()
    const topicId = kafkaUtil.buildTopicId(clusterId, topicName)
    const messages = useSelector((state: RootState) => state.kafkaMessage[topicId] || EMPTY_MESSAGE)
    const maxLiveMessages = useSelector((state: RootState) => state.settings.maxLiveMessages)
    const maxLiveRef = useRef(maxLiveMessages)

    useEffect(() => {
        maxLiveRef.current = maxLiveMessages
    }, [maxLiveMessages])

    useEffect(() => {
        if (!window.api?.onLiveMessage) return
        const unsubscribe = window.api.onLiveMessage((data: IKafkaMessageDiaptchType) => {
            if (data.topicId === topicId) {
                dispatch(
                    actions.kafkaMessage.addMessage({
                        topicId: data.topicId,
                        message: data.message,
                        maxSize: maxLiveRef.current
                    })
                )
            }
        })
        return () => {
            unsubscribe()
        }
    }, [dispatch, topicId])

    return messages
}
