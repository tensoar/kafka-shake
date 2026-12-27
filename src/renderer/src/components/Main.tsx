import { Layout, theme } from 'antd'
import { Content } from 'antd/es/layout/layout'
import SiderMain from './sider/SiderMain'
import Sider from 'antd/es/layout/Sider'
import { Outlet } from 'react-router'

export default function Main(): React.JSX.Element {
    const {
        token: { colorBgContainer, borderRadiusLG, colorBgLayout }
    } = theme.useToken()

    return (
        <Layout
            style={{
                height: '100vh',
                width: '100vw',
                padding: '8px',
                background: colorBgLayout,
                gap: '8px'
            }}
        >
            <Sider
                width={296}
                style={{
                    height: '100%',
                    borderRadius: borderRadiusLG,
                    overflow: 'hidden',
                    background: 'transparent'
                }}
            >
                <SiderMain />
            </Sider>
            <Content
                className="ks-panel-shell common-scroll-container"
                style={{
                    height: '100%',
                    width: '100%',
                    background: colorBgContainer,
                    borderRadius: borderRadiusLG,
                    padding: '16px',
                    overflow: 'auto'
                }}
            >
                <Outlet />
            </Content>
        </Layout>
    )
}
