import { useState } from 'react'
import { ClusterFormProps } from './types'
import { Alert, Button, Col, Form, Input, Row, Select, Space, Switch, Tag, Typography } from 'antd'
import { ApiOutlined, PlusOutlined, SafetyCertificateOutlined, SaveOutlined } from '@ant-design/icons'
import { useI18n } from '@renderer/i18n/useI18n'
import { KafkaActionResultTestConnection } from '@shared/types'

const parseBrokers = (brokers: string | string[] | undefined): string[] => {
    if (!brokers) return []
    if (Array.isArray(brokers)) return brokers.map((b) => b.trim()).filter(Boolean)
    return String(brokers)
        .split(',')
        .map((b) => b.trim())
        .filter(Boolean)
}

export default function ClusterForm({
    form,
    onfinish,
    type,
    loading = false,
    clusterId
}: ClusterFormProps) {
    const { t } = useI18n()
    const saslMechanism = Form.useWatch('saslMechanism', form)
    const useSSL = Form.useWatch('useSSL', form)
    const showSaslUserPass =
        saslMechanism && saslMechanism !== 'none' && saslMechanism !== 'oauthbearer'
    const showOAuthToken = saslMechanism === 'oauthbearer'

    const [testing, setTesting] = useState(false)
    const [testResult, setTestResult] = useState<{
        ok: boolean
        text: string
    } | null>(null)

    const saslOptions = [
        { label: t('common.none'), value: 'none' },
        { label: 'PLAIN', value: 'plain' },
        { label: 'SCRAM-SHA-256', value: 'scram-sha-256' },
        { label: 'SCRAM-SHA-512', value: 'scram-sha-512' },
        { label: 'OAUTHBEARER', value: 'oauthbearer' }
    ]

    const handleTestConnection = async () => {
        try {
            const values = await form.validateFields(['brokers', 'saslMechanism'])
            const brokers = parseBrokers(values.brokers)
            if (brokers.length === 0) {
                setTestResult({ ok: false, text: t('form.brokersRequired') })
                return
            }

            setTesting(true)
            setTestResult(null)
            const allValues = form.getFieldsValue()

            const res = (await window.api.callKafkaAction({
                action: 'test-connection',
                clusterId: type === 'update' ? clusterId : undefined,
                brokers,
                clientId: allValues.clientId || undefined,
                useSSL: Boolean(allValues.useSSL),
                saslMechanism: allValues.saslMechanism || 'none',
                saslUsername: allValues.saslUsername,
                saslPassword: allValues.saslPassword,
                saslToken: allValues.saslToken,
                sslRejectUnauthorized: allValues.sslRejectUnauthorized !== false,
                sslCa: allValues.sslCa,
                sslCert: allValues.sslCert,
                sslKey: allValues.sslKey,
                sslPassphrase: allValues.sslPassphrase
            })) as KafkaActionResultTestConnection

            if (res.sucess) {
                setTestResult({
                    ok: true,
                    text: t('form.testSuccess', {
                        latency: res.latencyMs ?? 0,
                        brokers: res.brokerCount ?? 0
                    })
                })
            } else {
                setTestResult({
                    ok: false,
                    text: t('form.testFailed', { msg: res.errMsg || 'Unknown error' })
                })
            }
        } catch (e) {
            if ((e as { errorFields?: unknown })?.errorFields) return
            setTestResult({
                ok: false,
                text: t('form.testFailed', { msg: (e as Error).message })
            })
        } finally {
            setTesting(false)
        }
    }

    return (
        <Form form={form} layout="vertical" onFinish={onfinish} requiredMark="optional">
            <Row gutter={16}>
                <Col xs={24} md={12}>
                    <Form.Item
                        name="clusterName"
                        label={t('form.clusterName')}
                        rules={[{ required: true, message: t('form.clusterNameRequired') }]}
                    >
                        <Input placeholder={t('form.clusterNamePlaceholder')} />
                    </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                    <Form.Item
                        name="clientId"
                        label={t('form.clientId')}
                        tooltip={t('form.clientIdTooltip')}
                    >
                        <Input placeholder={t('form.clientIdPlaceholder')} />
                    </Form.Item>
                </Col>
            </Row>

            <Form.Item
                name="brokers"
                label={t('form.brokers')}
                rules={[{ required: true, message: t('form.brokersRequired') }]}
                tooltip={t('form.brokersTooltip')}
            >
                <Input className="ks-mono" placeholder={t('form.brokersPlaceholder')} />
            </Form.Item>

            <Row gutter={16} align="middle">
                <Col xs={24} md={12}>
                    <Form.Item
                        name="saslMechanism"
                        label={t('form.saslMechanism')}
                        rules={[{ required: true, message: t('form.saslRequired') }]}
                        initialValue="none"
                    >
                        <Select options={saslOptions} />
                    </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                    <Form.Item
                        name="useSSL"
                        label={t('form.useSSL')}
                        tooltip={t('form.useSSLTooltip')}
                    >
                        <Space size={10} align="center">
                            <Form.Item name="useSSL" valuePropName="checked" noStyle>
                                <Switch />
                            </Form.Item>
                            {useSSL && (
                                <Tag color="green" icon={<SafetyCertificateOutlined />}>
                                    {t('form.sslEnabledTag')}
                                </Tag>
                            )}
                        </Space>
                    </Form.Item>
                </Col>
            </Row>

            {showSaslUserPass && (
                <Row gutter={16} className="ks-page-enter">
                    <Col xs={24} md={12}>
                        <Form.Item
                            name="saslUsername"
                            label={t('form.username')}
                            rules={[{ required: true, message: t('form.usernameRequired') }]}
                        >
                            <Input />
                        </Form.Item>
                    </Col>
                    <Col xs={24} md={12}>
                        <Form.Item
                            name="saslPassword"
                            label={t('form.password')}
                            rules={[{ required: type === 'add', message: t('form.passwordRequired') }]}
                        >
                            <Input.Password
                                placeholder={type === 'update' ? t('form.passwordKeepSecret') : ''}
                            />
                        </Form.Item>
                    </Col>
                </Row>
            )}

            {showOAuthToken && (
                <div className="ks-page-enter">
                    <Form.Item
                        name="saslToken"
                        label={t('form.oauthToken')}
                        tooltip={t('form.oauthTokenTooltip')}
                        rules={[{ required: type === 'add', message: t('form.oauthTokenRequired') }]}
                    >
                        <Input.Password
                            className="ks-mono"
                            placeholder={
                                type === 'update'
                                    ? t('form.tokenKeepSecret')
                                    : t('form.oauthTokenPlaceholder')
                            }
                        />
                    </Form.Item>
                </div>
            )}

            {useSSL && (
                <div
                    className="ks-page-enter"
                    style={{
                        marginBottom: 16,
                        padding: '12px 14px 4px',
                        borderRadius: 10,
                        background: 'var(--ks-surface-subtle)',
                        border: '1px solid var(--ks-border-subtle)'
                    }}
                >
                    <div
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            marginBottom: 10
                        }}
                    >
                        <Space size={6}>
                            <SafetyCertificateOutlined style={{ color: '#10b981' }} />
                            <Typography.Text strong style={{ fontSize: 12 }}>
                                {t('form.sslConfigTitle')}
                            </Typography.Text>
                        </Space>
                        <Space size={8}>
                            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                {t('form.sslRejectUnauthorized')}
                            </Typography.Text>
                            <Form.Item
                                name="sslRejectUnauthorized"
                                valuePropName="checked"
                                initialValue={true}
                                noStyle
                            >
                                <Switch size="small" />
                            </Form.Item>
                        </Space>
                    </div>

                    <Form.Item
                        name="sslCa"
                        label={t('form.sslCa')}
                        tooltip={t('form.sslPemTooltip')}
                        style={{ marginBottom: 10 }}
                    >
                        <Input.TextArea
                            className="ks-mono"
                            rows={2}
                            placeholder="-----BEGIN CERTIFICATE-----"
                            style={{ fontSize: 11 }}
                        />
                    </Form.Item>

                    <Row gutter={12}>
                        <Col xs={24} md={12}>
                            <Form.Item
                                name="sslCert"
                                label={t('form.sslCert')}
                                tooltip={t('form.sslMtlsTooltip')}
                                style={{ marginBottom: 10 }}
                            >
                                <Input.TextArea
                                    className="ks-mono"
                                    rows={2}
                                    placeholder="-----BEGIN CERTIFICATE-----"
                                    style={{ fontSize: 11 }}
                                />
                            </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                            <Form.Item
                                name="sslKey"
                                label={t('form.sslKey')}
                                tooltip={t('form.sslMtlsTooltip')}
                                style={{ marginBottom: 10 }}
                            >
                                <Input.TextArea
                                    className="ks-mono"
                                    rows={2}
                                    placeholder={
                                        type === 'update'
                                            ? t('form.sslKeyKeepSecret')
                                            : '-----BEGIN PRIVATE KEY-----'
                                    }
                                    style={{ fontSize: 11 }}
                                />
                            </Form.Item>
                        </Col>
                    </Row>

                    <Form.Item
                        name="sslPassphrase"
                        label={t('form.sslPassphrase')}
                        style={{ marginBottom: 10 }}
                    >
                        <Input.Password
                            size="small"
                            placeholder={
                                type === 'update'
                                    ? t('form.passphraseKeepSecret')
                                    : t('form.sslPassphrasePlaceholder')
                            }
                        />
                    </Form.Item>
                </div>
            )}

            {testResult && (
                <Alert
                    showIcon
                    closable
                    onClose={() => setTestResult(null)}
                    type={testResult.ok ? 'success' : 'error'}
                    message={testResult.text}
                    style={{ marginBottom: 14 }}
                />
            )}

            <Form.Item style={{ marginBottom: 0, marginTop: 8 }}>
                <Space size={10}>
                    <Button
                        className="ks-action-btn"
                        type="primary"
                        htmlType="submit"
                        loading={loading}
                        icon={type === 'add' ? <PlusOutlined /> : <SaveOutlined />}
                    >
                        {type === 'add' ? t('common.add') : t('clusterConfig.saveChanges')}
                    </Button>
                    <Button
                        className="ks-action-btn"
                        icon={<ApiOutlined />}
                        loading={testing}
                        onClick={handleTestConnection}
                    >
                        {t('form.testConnection')}
                    </Button>
                </Space>
            </Form.Item>
        </Form>
    )
}
