import { Card, Col, Row, Space, Typography, theme } from 'antd'
import {
    DashboardOutlined,
    GlobalOutlined,
    ThunderboltOutlined
} from '@ant-design/icons'
import { useI18n } from '@renderer/i18n/useI18n'
import KafkaIconLogo from './svg/KafkaIconLogo'

export default function Welcome(): React.JSX.Element {
    const { t } = useI18n()
    const { token } = theme.useToken()

    const features = [
        {
            icon: <DashboardOutlined style={{ fontSize: 22, color: token.colorPrimary }} />,
            title: t('welcome.featureInfo'),
            desc: t('welcome.featureInfoDesc'),
            delay: 'ks-stagger-2'
        },
        {
            icon: <ThunderboltOutlined style={{ fontSize: 22, color: token.colorPrimary }} />,
            title: t('welcome.featureQuery'),
            desc: t('welcome.featureQueryDesc'),
            delay: 'ks-stagger-3'
        },
        {
            icon: <GlobalOutlined style={{ fontSize: 22, color: token.colorPrimary }} />,
            title: t('welcome.featureI18n'),
            desc: t('welcome.featureI18nDesc'),
            delay: 'ks-stagger-4'
        }
    ]

    return (
        <div
            className="ks-page-enter"
            style={{
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '32px 24px',
                textAlign: 'center'
            }}
        >
            <div className="ks-float-logo" style={{ marginBottom: 16 }}>
                <div
                    style={{
                        width: 84,
                        height: 84,
                        borderRadius: 22,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: 'var(--ks-brand-soft)',
                        border: '1px solid rgba(16, 185, 129, 0.25)',
                        boxShadow: '0 10px 30px rgba(16, 185, 129, 0.12)'
                    }}
                >
                    <KafkaIconLogo width={52} height={52} color={token.colorPrimary} />
                </div>
            </div>

            <Typography.Title
                level={2}
                className="ks-brand-gradient"
                style={{ marginBottom: 8, fontWeight: 700, letterSpacing: '-0.02em' }}
            >
                {t('welcome.title')}
            </Typography.Title>
            <Typography.Paragraph
                type="secondary"
                style={{ maxWidth: 520, fontSize: 14, marginBottom: 8 }}
            >
                {t('welcome.subtitle')}
            </Typography.Paragraph>
            <Typography.Text type="secondary" style={{ fontSize: 12, marginBottom: 32 }}>
                {t('welcome.tipSelect')}
            </Typography.Text>

            <Row gutter={[16, 16]} style={{ maxWidth: 820, width: '100%' }}>
                {features.map((f) => (
                    <Col xs={24} md={8} key={f.title}>
                        <Card
                            className={`ks-card-hover ${f.delay}`}
                            style={{
                                height: '100%',
                                textAlign: 'left',
                                borderColor: 'var(--ks-border-subtle)',
                                background: 'var(--ks-surface-subtle)'
                            }}
                        >
                            <Space orientation="vertical" size={8}>
                                <div
                                    style={{
                                        width: 40,
                                        height: 40,
                                        borderRadius: 10,
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        background: 'var(--ks-brand-soft)'
                                    }}
                                >
                                    {f.icon}
                                </div>
                                <Typography.Text strong style={{ fontSize: 14 }}>
                                    {f.title}
                                </Typography.Text>
                                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                    {f.desc}
                                </Typography.Text>
                            </Space>
                        </Card>
                    </Col>
                ))}
            </Row>
        </div>
    )
}
