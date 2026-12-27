import { ClusterFormProps } from './types'
import { Button, Col, Form, Input, Row, Select, Switch } from 'antd'
import { SaveOutlined, PlusOutlined } from '@ant-design/icons'
import { useI18n } from '@renderer/i18n/useI18n'

export default function ClusterForm({ form, onfinish, type, loading = false }: ClusterFormProps) {
    const { t } = useI18n()
    const saslMechanism = Form.useWatch('saslMechanism', form)
    const showSaslCreds = saslMechanism && saslMechanism !== 'none'

    const saslOptions = [
        { label: t('common.none'), value: 'none' },
        { label: 'PLAIN', value: 'plain' },
        { label: 'SCRAM-SHA-256', value: 'scram-sha-256' },
        { label: 'SCRAM-SHA-512', value: 'scram-sha-512' }
    ]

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
                        valuePropName="checked"
                        tooltip={t('form.useSSLTooltip')}
                    >
                        <Switch disabled />
                    </Form.Item>
                </Col>
            </Row>

            {showSaslCreds && (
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

            <Form.Item style={{ marginBottom: 0, marginTop: 8 }}>
                <Button
                    className="ks-action-btn"
                    type="primary"
                    htmlType="submit"
                    loading={loading}
                    icon={type === 'add' ? <PlusOutlined /> : <SaveOutlined />}
                >
                    {type === 'add' ? t('common.add') : t('clusterConfig.saveChanges')}
                </Button>
            </Form.Item>
        </Form>
    )
}
