import { createSlice, PayloadAction } from '@reduxjs/toolkit'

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

const loadInitialSettings = (): SettingsState => {
    try {
        const raw = localStorage.getItem(SETTINGS_STORAGE_KEY)
        if (raw) {
            const parsed = JSON.parse(raw) as Partial<SettingsState>
            return {
                maxQueryCount:
                    typeof parsed.maxQueryCount === 'number' && parsed.maxQueryCount >= 1
                        ? parsed.maxQueryCount
                        : DEFAULT_SETTINGS.maxQueryCount,
                queryTimeoutSeconds:
                    typeof parsed.queryTimeoutSeconds === 'number' &&
                    parsed.queryTimeoutSeconds >= 5
                        ? parsed.queryTimeoutSeconds
                        : DEFAULT_SETTINGS.queryTimeoutSeconds,
                maxLiveMessages:
                    typeof parsed.maxLiveMessages === 'number' && parsed.maxLiveMessages >= 10
                        ? parsed.maxLiveMessages
                        : DEFAULT_SETTINGS.maxLiveMessages,
                primaryColor:
                    typeof parsed.primaryColor === 'string' ? parsed.primaryColor : '',
                publishDock: parsed.publishDock === 'bottom' ? 'bottom' : 'right'
            }
        }
    } catch {
        // ignore storage errors
    }
    return { ...DEFAULT_SETTINGS }
}

const persistSettings = (state: SettingsState) => {
    try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(state))
    } catch {
        // ignore storage errors
    }
}

const initialState: SettingsState = loadInitialSettings()

const settingsSlice = createSlice({
    name: 'settings',
    initialState,
    reducers: {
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

export const { updateSettings, resetThemeColor, resetSettings } = settingsSlice.actions
export const settingsReducer = settingsSlice.reducer
