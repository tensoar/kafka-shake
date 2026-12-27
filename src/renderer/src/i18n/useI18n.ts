import { useCallback } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { RootState } from '@renderer/redux/store'
import { actions } from '@renderer/redux/actions'
import { AppLocale, TranslationKey, translations } from './translations'

export function useI18n() {
    const locale = useSelector((state: RootState) => state.locale.locale)
    const dispatch = useDispatch()

    const t = useCallback(
        (key: TranslationKey, params?: Record<string, string | number>): string => {
            const template = translations[locale]?.[key] ?? translations.en[key] ?? key
            if (!params) return template
            return Object.entries(params).reduce(
                (str, [k, v]) => str.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v)),
                template
            )
        },
        [locale]
    )

    const setLocale = useCallback(
        (nextLocale: AppLocale) => {
            dispatch(actions.locale.setLocale(nextLocale))
        },
        [dispatch]
    )

    const toggleLocale = useCallback(() => {
        dispatch(actions.locale.setLocale(locale === 'en' ? 'zh' : 'en'))
    }, [dispatch, locale])

    return {
        locale,
        t,
        setLocale,
        toggleLocale
    }
}
