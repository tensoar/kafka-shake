import { useParams } from 'react-router'
import { useCallback, useEffect, useState } from 'react'
import { useDispatch } from 'react-redux'
import ServiceProxy from '@renderer/util/ServiceProxy'
import { ServiceName } from '@shared/service/Constants'
import IKafkaClusterService from '@shared/service/IKafkaClusterService'
import ISASLConfService from '@shared/service/ISASLConfService'
import SSLConf from '@shared/entity/SSLConf'
import ISSLConfService from '@shared/service/ISSLConfService'
import { Card, Form, Space, Tag, Typography, App as AntApp, theme } from 'antd'
import { SettingOutlined } from '@ant-design/icons'
import { ClusterFormValues } from '../forms/types'
import ClusterForm from '../forms/AddClusterForm'
import AbsSASALConf from '@shared/entity/AbsSASALConf'
import { useI18n } from '@renderer/i18n/useI18n'
import { actions } from '@renderer/redux/actions'

const kafkaClusterService = ServiceProxy.get<IKafkaClusterService>(
    ServiceName.KAFKA_CLUSTER_SERVICE
)
const saslConfService = ServiceProxy.get<ISASLConfService>(ServiceName.SASL_CONF_SERVICE)
const sslConfService = ServiceProxy.get<ISSLConfService>(ServiceName.SSL_CONF_SERVICE)

const normalizeBrokers = (brokers: string | string[]): string[] => {
    if (Array.isArray(brokers)) {
        return brokers.map((b) => b.trim()).filter(Boolean)
    }
    return String(brokers)
        .split(',')
        .map((b) => b.trim())
        .filter(Boolean)
}

export default function ClusterMain() {
    const { clusterId } = useParams<{ clusterId: string }>()
    const { message } = AntApp.useApp()
    const { t } = useI18n()
    const { token } = theme.useToken()
    const dispatch = useDispatch()

    const [clusterForm] = Form.useForm<ClusterFormValues>()
    const [clusterFormLoading, setClusterFormLoading] = useState(false)
    const [currentName, setCurrentName] = useState('')

    useEffect(() => {
        const setFieldValues = async () => {
            const id = parseInt(clusterId as string, 10)
            if (Number.isNaN(id)) return
            const [cluster, saslConf, sslConf] = await Promise.all([
                kafkaClusterService.findOneById(id),
                saslConfService.findFirstBy({ clusterId: id }),
                sslConfService.findFirstBy({ clusterId: id })
            ])
            const formValue: ClusterFormValues = {
                clusterName: '',
                brokers: '',
                useSSL: false,
                clientId: '',
                saslMechanism: 'none',
                saslUsername: '',
                saslPassword: '',
                saslToken: '',
                sslRejectUnauthorized: true,
                sslCa: '',
                sslCert: '',
                sslKey: '',
                sslPassphrase: ''
            }
            if (cluster) {
                setCurrentName(cluster.clusterName)
                formValue.clusterName = cluster.clusterName
                formValue.brokers = Array.isArray(cluster.brokers)
                    ? cluster.brokers.join(',')
                    : String(cluster.brokers || '')
                formValue.useSSL = Boolean(cluster.useSSL)
                formValue.clientId = cluster.clientId
                formValue.saslMechanism = cluster.saslMechanism
            }
            if (saslConf) {
                formValue.saslUsername = saslConf.username
            }
            if (sslConf) {
                formValue.sslRejectUnauthorized = sslConf.rejectUnauthorized !== false
                formValue.sslCa = sslConf.ca || ''
                formValue.sslCert = sslConf.cert || ''
            }
            clusterForm.setFieldsValue(formValue)
        }
        setFieldValues()
    }, [clusterForm, clusterId])

    const onClusterFormFinished = useCallback(
        async (formValue: ClusterFormValues) => {
            const id = parseInt(clusterId as string, 10)
            setClusterFormLoading(true)
            try {
                const [cluster, saslConf, sslConf] = await Promise.all([
                    kafkaClusterService.findOneById(id),
                    saslConfService.findFirstBy({ clusterId: id }),
                    sslConfService.findFirstBy({ clusterId: id })
                ])
                if (!cluster) {
                    throw new Error('Cluster not found')
                }
                cluster.brokers = normalizeBrokers(formValue.brokers)
                cluster.clientId = formValue.clientId || ''
                cluster.clusterName = formValue.clusterName
                cluster.saslMechanism = formValue.saslMechanism
                cluster.useSSL = Boolean(formValue.useSSL)

                const clusterUpdated = await kafkaClusterService.saveOne(cluster)
                if (cluster.saslMechanism !== 'none') {
                    const saslConfToUpdate = saslConf || AbsSASALConf.createDefault()
                    saslConfToUpdate.clusterId = clusterUpdated.id!
                    if (cluster.saslMechanism === 'oauthbearer') {
                        if (formValue.saslToken) {
                            saslConfToUpdate.token = formValue.saslToken
                        }
                    } else {
                        saslConfToUpdate.username = formValue.saslUsername || ''
                        if (formValue.saslPassword) {
                            saslConfToUpdate.password = formValue.saslPassword
                        }
                    }
                    await saslConfService.saveOne(saslConfToUpdate)
                }
                if (cluster.useSSL) {
                    const sslConfToUpdate = sslConf || SSLConf.createDefault()
                    sslConfToUpdate.clusterId = clusterUpdated.id!
                    sslConfToUpdate.rejectUnauthorized = formValue.sslRejectUnauthorized !== false
                    sslConfToUpdate.ca = formValue.sslCa || ''
                    sslConfToUpdate.cert = formValue.sslCert || ''
                    if (formValue.sslKey) {
                        sslConfToUpdate.key = formValue.sslKey
                    }
                    if (formValue.sslPassphrase) {
                        sslConfToUpdate.passphrase = formValue.sslPassphrase
                    }
                    await sslConfService.saveOne(sslConfToUpdate)
                }
                await window.api.callKafkaAction({
                    clusterId: id,
                    action: 'clear-client'
                })
                setCurrentName(clusterUpdated.clusterName)
                dispatch(actions.kafkaCluster.updateCluster(clusterUpdated))
                message.success(t('clusterConfig.updateSuccess'))
            } catch (e: unknown) {
                message.error(t('clusterConfig.updateError', { msg: (e as Error).message }))
            } finally {
                setClusterFormLoading(false)
            }
        },
        [clusterId, dispatch, message, t]
    )

    return (
        <div
            className="ks-page-enter"
            style={{ maxWidth: 820, margin: '0 auto', padding: '4px 0 24px' }}
        >
            <div style={{ marginBottom: 18 }}>
                <Space align="center" size={10} style={{ marginBottom: 4 }}>
                    <div
                        style={{
                            width: 36,
                            height: 36,
                            borderRadius: 10,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: 'var(--ks-brand-soft)'
                        }}
                    >
                        <SettingOutlined style={{ fontSize: 18, color: token.colorPrimary }} />
                    </div>
                    <div>
                        <Space size={8} align="center">
                            <Typography.Title level={4} style={{ margin: 0 }}>
                                {t('clusterConfig.title')}
                            </Typography.Title>
                            {currentName && (
                                <Tag color="emerald" bordered={false} style={{ color: token.colorPrimary, background: 'var(--ks-brand-soft)' }}>
                                    {currentName}
                                </Tag>
                            )}
                        </Space>
                        <div>
                            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                {t('clusterConfig.subtitle')}
                            </Typography.Text>
                        </div>
                    </div>
                </Space>
            </div>

            <Card
                className="ks-stagger-1"
                style={{
                    borderColor: 'var(--ks-border-subtle)',
                    boxShadow: 'var(--ks-shadow-card)'
                }}
            >
                <ClusterForm
                    type="update"
                    clusterId={parseInt(clusterId as string, 10)}
                    form={clusterForm}
                    onfinish={onClusterFormFinished}
                    loading={clusterFormLoading}
                />
            </Card>
        </div>
    )
}
