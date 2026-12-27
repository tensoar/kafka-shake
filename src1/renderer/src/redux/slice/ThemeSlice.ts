import { createSlice, PayloadAction } from '@reduxjs/toolkit'

type ThemeStyle = 'dark' | 'light'

const THEME_STORAGE_KEY = 'kafka-shake-theme'

const getInitialTheme = (): ThemeStyle => {
    try {
        const saved = localStorage.getItem(THEME_STORAGE_KEY)
        if (saved === 'dark' || saved === 'light') {
            return saved
        }
    } catch {
        // ignore
    }
    return 'light'
}

export interface ThemeState {
    themeStyle: ThemeStyle
}

export const initialThemeState: ThemeState = {
    themeStyle: getInitialTheme()
}

const themeSlice = createSlice({
    name: 'theme',
    initialState: initialThemeState,
    reducers: {
        setThemeStyle: (state, action: PayloadAction<ThemeStyle>) => {
            state.themeStyle = action.payload
            try {
                localStorage.setItem(THEME_STORAGE_KEY, action.payload)
            } catch {
                // ignore
            }
        }
    }
})

export const { setThemeStyle } = themeSlice.actions
export const themeReducer = themeSlice.reducer
