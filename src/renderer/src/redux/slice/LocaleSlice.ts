import { createSlice, PayloadAction } from '@reduxjs/toolkit'
import { AppLocale } from '@renderer/i18n/translations'

const LOCALE_STORAGE_KEY = 'kafka-shake-locale'

const getInitialLocale = (): AppLocale => {
    try {
        const saved = localStorage.getItem(LOCALE_STORAGE_KEY)
        if (saved === 'en' || saved === 'zh') {
            return saved
        }
    } catch {
        // ignore storage access errors
    }
    return 'zh'
}

export interface LocaleState {
    locale: AppLocale
}

const initialLocaleState: LocaleState = {
    locale: getInitialLocale()
}

const localeSlice = createSlice({
    name: 'locale',
    initialState: initialLocaleState,
    reducers: {
        setLocale: (state, action: PayloadAction<AppLocale>) => {
            state.locale = action.payload
            try {
                localStorage.setItem(LOCALE_STORAGE_KEY, action.payload)
            } catch {
                // ignore storage access errors
            }
        }
    }
})

export const { setLocale } = localeSlice.actions
export const localeReducer = localeSlice.reducer
