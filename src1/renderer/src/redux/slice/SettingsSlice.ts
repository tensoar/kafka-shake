import { createSlice, PayloadAction } from '@reduxjs/toolkit'
import { ServiceName } from '@shared/service/Constants'
import IAppSettingService from '@shared/service/IAppSettingService'
import ServiceProxy from '@renderer/util/ServiceProxy'

export type PublishDockDirection = 'right' | 'bottom'

export interface SettingsState {
    maxQueryCount: number
    queryTimeoutSeconds: number
    maxLiveMessages: number
    /** Empty string means default adaptive emerald theme */
    primaryColor: string
    publishDock: PublishDockDirection
}

const SETTINGS_STORAGE_KEY = 'kafka-shake-settings'

export const DEFAULT_LIGHT_PRIMARY = '#0d7a47'
export const DEFAULT_DARK_PRIMARY = '#10b981'

export const DEFAULT_SETTINGS: SettingsState = {
    maxQueryCount: 50000,
    queryTimeoutSeconds: 50,
    maxLiveMessages: 10000,
    primaryColor: '',
    publishDock: 'right'
}

const normalizeSettings = (parsed?: Partial<SettingsState> | null): SettingsState => {
    if (!parsed) return { ...DEFAULT_SETTINGS }
    return {
        maxQueryCount:
            typeof parsed.maxQueryCount === 'number' && parsed.maxQueryCount >= 1
                ? parsed.maxQueryCount
                : DEFAULT_SETTINGS.maxQueryCount,
        queryTimeoutSeconds:
            typeof parsed.queryTimeoutSeconds === 'number' && parsed.queryTimeoutSeconds >= 5
                ? parsed.queryTimeoutSeconds
                : DEFAULT_SETTINGS.queryTimeoutSeconds,
        maxLiveMessages:
            typeof parsed.maxLiveMessages === 'number' && parsed.maxLiveMessages >= 10
                ? parsed.maxLiveMessages
                : DEFAULT_SETTINGS.maxLiveMessages,
        primaryColor: typeof parsed.primaryColor === 'string' ? parsed.primaryColor : '',
        publishDock: parsed.publishDock === 'bottom' ? 'bottom' : 'right'
    }
}

const loadInitialSettings = (): SettingsState => {
    try {
        const raw = localStorage.getItem(SETTINGS_STORAGE_KEY)
        if (raw) {
            return normalizeSettings(JSON.parse(raw) as Partial<SettingsState>)
        }
    } catch {
        // ignore storage errors
    }
    return { ...DEFAULT_SETTINGS }
}

const cacheSettings = (state: SettingsState): SettingsState => {
    const snapshot: SettingsState = {
        maxQueryCount: state.maxQueryCount,
        queryTimeoutSeconds: state.queryTimeoutSeconds,
        maxLiveMessages: state.maxLiveMessages,
        primaryColor: state.primaryColor,
        publishDock: state.publishDock
    }
    try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(snapshot))
    } catch {
        // ignore storage errors
    }
    return snapshot
}

const persistSettingsToDB = (snapshot: SettingsState) => {
    try {
        const service = ServiceProxy.get<IAppSettingService>(ServiceName.APP_SETTING_SERVICE)
        Promise.resolve(service.saveSettings(snapshot)).catch((err) => {
            console.error('Failed to persist settings to DB:', err)
        })
    } catch (err) {
        console.error('Failed to invoke AppSettingService:', err)
    }
}

const persistSettings = (state: SettingsState) => {
    const snapshot = cacheSettings(state)
    persistSettingsToDB(snapshot)
}

const initialState: SettingsState = loadInitialSettings()

const settingsSlice = createSlice({
    name: 'settings',
    initialState,
    reducers: {
        hydrateSettings: (_state, action: PayloadAction<Partial<SettingsState>>) => {
            const next = normalizeSettings(action.payload)
            cacheSettings(next)
            return next
        },
        updateSettings: (state, action: PayloadAction<Partial<SettingsState>>) => {
            Object.assign(state, action.payload)
            persistSettings(state)
        },
        resetThemeColor: (state) => {
            state.primaryColor = ''
            persistSettings(state)
        },
        resetSettings: () => {
            const next = { ...DEFAULT_SETTINGS }
            persistSettings(next)
            return next
        }
    }
})

export const { hydrateSettings, updateSettings, resetThemeColor, resetSettings } =
    settingsSlice.actions
export const settingsReducer = settingsSlice.reducer
