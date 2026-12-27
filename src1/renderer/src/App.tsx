import { ConfigProvider, theme, App as AntApp } from 'antd'
import enUS from 'antd/locale/en_US'
import zhCN from 'antd/locale/zh_CN'
import { RootState } from './redux/store'
import { useSelector } from 'react-redux'
import { RouterProvider } from 'react-router'
import router from './router'
import { useEffect } from 'react'

export default function App(): React.JSX.Element {
    const themeStyle = useSelector((state: RootState) => state.theme.themeStyle)
    const locale = useSelector((state: RootState) => state.locale.locale)
    const isDark = themeStyle === 'dark'

    useEffect(() => {
        const root = document.documentElement
        root.setAttribute('data-theme', themeStyle)
        if (isDark) {
            root.style.setProperty('--color-scroll-track', 'rgba(255, 255, 255, 0.04)')
            root.style.setProperty('--color-scroll-thumb', 'rgba(16, 185, 129, 0.28)')
            root.style.setProperty('--color-scroll-thumb-hover', 'rgba(16, 185, 129, 0.5)')
            root.style.setProperty('--ks-surface-subtle', 'rgba(255, 255, 255, 0.03)')
            root.style.setProperty('--ks-surface-elevated', '#1c2128')
            root.style.setProperty('--ks-border-subtle', 'rgba(255, 255, 255, 0.08)')
            root.style.setProperty('--ks-brand', '#10b981')
            root.style.setProperty('--ks-brand-soft', 'rgba(16, 185, 129, 0.14)')
            root.style.setProperty('--ks-shadow-card', '0 4px 20px rgba(0, 0, 0, 0.28)')
        } else {
            root.style.setProperty('--color-scroll-track', 'rgba(15, 23, 42, 0.04)')
            root.style.setProperty('--color-scroll-thumb', 'rgba(13, 122, 71, 0.24)')
            root.style.setProperty('--color-scroll-thumb-hover', 'rgba(13, 122, 71, 0.45)')
            root.style.setProperty('--ks-surface-subtle', '#f7faf8')
            root.style.setProperty('--ks-surface-elevated', '#ffffff')
            root.style.setProperty('--ks-border-subtle', 'rgba(15, 23, 42, 0.08)')
            root.style.setProperty('--ks-brand', '#0d7a47')
            root.style.setProperty('--ks-brand-soft', 'rgba(13, 122, 71, 0.09)')
            root.style.setProperty('--ks-shadow-card', '0 4px 18px rgba(15, 23, 42, 0.05)')
        }
    }, [themeStyle, isDark])

    return (
        <ConfigProvider
            locale={locale === 'zh' ? zhCN : enUS}
            theme={{
                algorithm: isDark ? theme.darkAlgorithm : theme.defaultAlgorithm,
                token: {
                    fontSize: 13,
                    colorPrimary: isDark ? '#10b981' : '#0d7a47',
                    borderRadius: 9,
                    borderRadiusLG: 12,
                    borderRadiusSM: 6,
                    colorBgLayout: isDark ? '#0d1117' : '#f1f5f3',
                    colorBgContainer: isDark ? '#161b22' : '#ffffff',
                    colorBgElevated: isDark ? '#1c2128' : '#ffffff',
                    colorBorderSecondary: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.07)'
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
