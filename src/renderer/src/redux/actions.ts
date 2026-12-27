import {
    addCluster,
    initClusters,
    removeCluster,
    setClusterTopics,
    setSelectedClusterId,
    setSelectedTopic,
    updateCluster
} from './slice/KafkaClusterSlice'
import { initMessage, addMessage, clearMessage } from './slice/KafkaMessageSlice'
import { setLocale } from './slice/LocaleSlice'
import { resetSettings, resetThemeColor, updateSettings } from './slice/SettingsSlice'
import { setThemeStyle } from './slice/ThemeSlice'

export const actions = {
    theme: {
        setThemeStyle
    },
    locale: {
        setLocale
    },
    settings: {
        updateSettings,
        resetThemeColor,
        resetSettings
    },
    kafkaCluster: {
        initClusters,
        addCluster,
        updateCluster,
        removeCluster,
        setSelectedClusterId,
        setSelectedTopic,
        setClusterTopics
    },
    kafkaMessage: {
        initMessage,
        addMessage,
        clearMessage
    }
}
