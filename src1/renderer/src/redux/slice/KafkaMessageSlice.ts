import { createSlice, PayloadAction } from '@reduxjs/toolkit'
import { IKafkaMessage, IKafkaMessageDiaptchType } from '@shared/types'
import _ from 'lodash'

export interface KafkaMessageState {
    [topicId: string]: IKafkaMessage[]
}

const DEFAULT_MAX_CACHE_SIZE = 10000

const initialState: KafkaMessageState = {}

const kafkaMessageSlice = createSlice({
    name: 'kafka-message',
    initialState: initialState,
    reducers: {
        addMessage: (state, action: PayloadAction<IKafkaMessageDiaptchType>) => {
            const { topicId, message, maxSize } = action.payload
            const limit = typeof maxSize === 'number' && maxSize > 0 ? maxSize : DEFAULT_MAX_CACHE_SIZE
            const existingMessages = state[topicId] || []
            let newMessages: IKafkaMessage[]
            if (_.isArray(message)) {
                newMessages = [...message, ...existingMessages]
            } else {
                newMessages = [message, ...existingMessages]
            }
            if (newMessages.length > limit) {
                newMessages = newMessages.slice(0, limit)
            }
            state[topicId] = newMessages
        },

        initMessage: (state, action: PayloadAction<IKafkaMessageDiaptchType>) => {
            const { topicId, message } = action.payload
            if (_.isArray(message)) {
                state[topicId] = message
            } else {
                state[topicId] = [message]
            }
        },

        clearMessage: (state, action: PayloadAction<string>) => {
            state[action.payload] = []
        }
    }
})

export const { initMessage, addMessage, clearMessage } = kafkaMessageSlice.actions
export const kafkaMessageReducer = kafkaMessageSlice.reducer
