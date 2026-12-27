import { ConfigProvider, theme, App as AntApp } from 'antd'
import enUS from 'antd/locale/en_US'
import zhCN from 'antd/locale/zh_CN'
import { RootState } from './redux/store'
import { useDispatch, useSelector } from 'react-redux'
import { actions } from './redux/actions'
import ServiceProxy from './util/ServiceProxy'
import { ServiceName } from '@shared/service/Constants'
import IAppSettingService from '@shared/service/IAppSettingService'
import { RouterProvider } from 'react-router'
import router from './router'
import { useEffect, useMemo } from 'react'
import { resolveAdaptiveBrand } from './util/colorUtil'

export default function App(): React.JSX.Element {
    const dispatch = useDispatch()
    const themeStyle = useSelector((state: RootState) => state.theme.themeStyle)
    const locale = useSelector((state: RootState) => state.locale.locale)
    const primaryColor = useSelector((state: RootState) => state.settings.primaryColor)
    const isDark = themeStyle === 'dark'

    const brand = useMemo(
        () => resolveAdaptiveBrand(primaryColor, isDark),
        [primaryColor, isDark]
    )

    useEffect(() => {
        const settingService = ServiceProxy.get<IAppSettingService>(
            ServiceName.APP_SETTING_SERVICE
        )
        settingService
            .getSettings()
            .then((dbSettings) => {
                if (dbSettings) {
                    dispatch(actions.settings.hydrateSettings(dbSettings))
                }
            })
            .catch((err) => {
                console.error('Failed to load settings from DB:', err)
            })
    }, [dispatch])

    useEffect(() => {
        const root = document.documentElement
        root.setAttribute('data-theme', themeStyle)
        root.style.setProperty('--ks-brand', brand.primary)
        root.style.setProperty('--ks-brand-soft', brand.soft)
        root.style.setProperty('--ks-brand-border', brand.border)
        root.style.setProperty('--ks-brand-gradient', brand.gradient)
        root.style.setProperty('--color-scroll-thumb', brand.thumb)
        root.style.setProperty('--color-scroll-thumb-hover', brand.thumbHover)

        if (isDark) {
            root.style.setProperty('--color-scroll-track', 'rgba(255, 255, 255, 0.04)')
            root.style.setProperty('--ks-surface-subtle', 'rgba(255, 255, 255, 0.03)')
            root.style.setProperty('--ks-surface-elevated', '#1c2128')
            root.style.setProperty('--ks-border-subtle', 'rgba(255, 255, 255, 0.08)')
            root.style.setProperty('--ks-shadow-card', '0 4px 20px rgba(0, 0, 0, 0.28)')
        } else {
            root.style.setProperty('--color-scroll-track', 'rgba(15, 23, 42, 0.04)')
            root.style.setProperty('--ks-surface-subtle', '#f7faf8')
            root.style.setProperty('--ks-surface-elevated', '#ffffff')
            root.style.setProperty('--ks-border-subtle', 'rgba(15, 23, 42, 0.08)')
            root.style.setProperty('--ks-shadow-card', '0 4px 18px rgba(15, 23, 42, 0.05)')
        }
    }, [themeStyle, isDark, brand])

    return (
        <ConfigProvider
            locale={locale === 'zh' ? zhCN : enUS}
            theme={{
                algorithm: isDark ? theme.darkAlgorithm : theme.defaultAlgorithm,
                token: {
                    fontSize: 13,
                    colorPrimary: brand.primary,
                    borderRadius: 9,
                    borderRadiusLG: 12,
                    borderRadiusSM: 6,
                    colorBgLayout: isDark ? '#0d1117' : '#f1f5f3',
                    colorBgContainer: isDark ? '#161b22' : '#ffffff',
                    colorBgElevated: isDark ? '#1c2128' : '#ffffff',
                    colorBorderSecondary: isDark
                        ? 'rgba(255,255,255,0.08)'
                        : 'rgba(15,23,42,0.07)'
                },
                components: {
                    Card: {
                        paddingLG: 16
                    },
                    Table: {
                        borderRadius: 8,
                        headerBg: isDark ? '#1c222b' : '#f6f9f7'
                    },
                    Button: {
                        fontWeight: 500
                    },
                    Modal: {
                        borderRadiusLG: 14
                    }
                }
            }}
        >
            <AntApp>
                <RouterProvider router={router} />
            </AntApp>
        </ConfigProvider>
    )
}
