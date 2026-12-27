import {
    Button,
    Form,
    Modal,
    Popconfirm,
    Space,
    theme,
    Tooltip,
    Typography,
    App as AntApp
} from 'antd'
import {
    DeleteOutlined,
    GithubOutlined,
    GlobalOutlined,
    MoonOutlined,
    PlusOutlined,
    SettingOutlined,
    SunOutlined
} from '@ant-design/icons'
import KafkaFullLogo from '../svg/KafkaFullLogo'
import { useDispatch, useSelector } from 'react-redux'
import { RootState } from '../../redux/store'
import { actions } from '@renderer/redux/actions'
import { useState } from 'react'
import ClusterForm from '../forms/AddClusterForm'
import { ClusterFormValues } from '../forms/types'
import AbsKafkaCluster from '@shared/entity/AbsKafkaCluster'
import ServiceProxy from '@renderer/util/ServiceProxy'
import IKafkaClusterService from '@shared/service/IKafkaClusterService'
import { ServiceName } from '@shared/service/Constants'
import AbsSASALConf from '@shared/entity/AbsSASALConf'
import ISASLConfService from '@shared/service/ISASLConfService'
import SSLConf from '@shared/entity/SSLConf'
import ISSLConfService from '@shared/service/ISSLConfService'
import { useI18n } from '@renderer/i18n/useI18n'
import SettingsModal from '../settings/SettingsModal'

export type SiderHeaderProps = {
    checkedClusterKeys: number[]
}

const normalizeBrokers = (brokers: string | string[]): string[] => {
    if (Array.isArray(brokers)) {
        return brokers.map((b) => b.trim()).filter(Boolean)
    }
    return String(brokers)
        .split(',')
        .map((b) => b.trim())
        .filter(Boolean)
}

export default function SiderHeader({ checkedClusterKeys }: SiderHeaderProps): React.JSX.Element {
    const {
        token: { colorBgContainer, borderRadiusLG, colorPrimary }
    } = theme.useToken()
    const { message } = AntApp.useApp()
    const { t, locale, toggleLocale } = useI18n()
    const themeStyle = useSelector((state: RootState) => state.theme.themeStyle)
    const dispatch = useDispatch()
    const reversedThemeStyle = themeStyle === 'light' ? 'dark' : 'light'
    const kafkaClusterService = ServiceProxy.get<IKafkaClusterService>(
        ServiceName.KAFKA_CLUSTER_SERVICE
    )
    const saslConfService = ServiceProxy.get<ISASLConfService>(ServiceName.SASL_CONF_SERVICE)
    const sslConfService = ServiceProxy.get<ISSLConfService>(ServiceName.SSL_CONF_SERVICE)

    const [addClusterForm] = Form.useForm<ClusterFormValues>()
    const [addClusterModeOpen, setAddClusterModeOpen] = useState(false)
    const [addClusterFormLoading, setAddClusterFormLoading] = useState(false)
    const [settingsOpen, setSettingsOpen] = useState(false)

    const onAddClusterFormFinished = async (formValue: ClusterFormValues) => {
        setAddClusterFormLoading(true)
        const cluster = AbsKafkaCluster.createDefault()
        cluster.brokers = normalizeBrokers(formValue.brokers)
        cluster.clientId = formValue.clientId || ''
        cluster.clusterName = formValue.clusterName
        cluster.saslMechanism = formValue.saslMechanism
        cluster.useSSL = Boolean(formValue.useSSL)

        try {
            const clusterAdded = await kafkaClusterService.saveOne(cluster)
            if (cluster.saslMechanism !== 'none') {
                const saslConf = AbsSASALConf.createDefault()
                saslConf.clusterId = clusterAdded.id!
                saslConf.username = formValue.saslUsername || ''
                saslConf.password = formValue.saslPassword || ''
                saslConf.token = formValue.saslToken || ''
                await saslConfService.saveOne(saslConf)
            }
            if (cluster.useSSL) {
                const sslConf = SSLConf.createDefault()
                sslConf.clusterId = clusterAdded.id!
                sslConf.rejectUnauthorized = formValue.sslRejectUnauthorized !== false
                sslConf.ca = formValue.sslCa || ''
                sslConf.cert = formValue.sslCert || ''
                sslConf.key = formValue.sslKey || ''
                sslConf.passphrase = formValue.sslPassphrase || ''
                await sslConfService.saveOne(sslConf)
            }
            message.success(t('sider.addClusterSuccess'))
            dispatch(actions.kafkaCluster.addCluster(clusterAdded))
            addClusterForm.resetFields()
            setAddClusterModeOpen(false)
        } catch (e: unknown) {
            console.log(e)
            message.error(t('sider.addClusterError', { msg: (e as Error).message || String(e) }))
        } finally {
            setAddClusterFormLoading(false)
        }
    }

    const deleteClusters = async () => {
        if (checkedClusterKeys.length < 1) {
            message.info(t('sider.noClusterSelected'))
            return
        }
        await kafkaClusterService.deleteById(checkedClusterKeys)
        dispatch(actions.kafkaCluster.removeCluster(checkedClusterKeys))
        message.success(t('sider.clusterDeleted'))
    }

    return (
        <div
            className="ks-panel-shell"
            style={{
                borderRadius: borderRadiusLG,
                background: colorBgContainer,
                padding: '12px 12px 14px'
            }}
        >
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    marginBottom: 10
                }}
            >
                <KafkaFullLogo height="56px" width="106px" color={colorPrimary} />
                <Typography.Title
                    italic
                    level={4}
                    className="ks-brand-gradient"
                    style={{ margin: 0, fontWeight: 700, letterSpacing: '-0.02em' }}
                >
                    Shake
                </Typography.Title>
            </div>

            <Space
                size={6}
                style={{
                    width: '100%',
                    alignItems: 'center',
                    justifyContent: 'center',
                    display: 'flex'
                }}
            >
                <Tooltip title={t('sider.addCluster')}>
                    <Button
                        className="ks-action-btn"
                        type="primary"
                        icon={<PlusOutlined />}
                        size="small"
                        style={{ borderRadius: 8 }}
                        onClick={() => setAddClusterModeOpen(true)}
                    />
                </Tooltip>
                <Tooltip title={t('sider.deleteClusters')}>
                    <Popconfirm
                        title={t('sider.deleteConfirmTitle')}
                        description={t('sider.deleteConfirmDesc', {
                            count: checkedClusterKeys.length
                        })}
                        onConfirm={deleteClusters}
                        okText={t('common.yes')}
                        cancelText={t('common.no')}
                    >
                        <Button
                            className="ks-action-btn"
                            icon={<DeleteOutlined />}
                            size="small"
                            danger
                            style={{ borderRadius: 8 }}
                        />
                    </Popconfirm>
                </Tooltip>
                <Tooltip
                    title={
                        reversedThemeStyle === 'dark'
                            ? t('sider.switchToDark')
                            : t('sider.switchToLight')
                    }
                >
                    <Button
                        className="ks-action-btn"
                        icon={themeStyle === 'dark' ? <SunOutlined /> : <MoonOutlined />}
                        size="small"
                        style={{ borderRadius: 8 }}
                        onClick={() => dispatch(actions.theme.setThemeStyle(reversedThemeStyle))}
                    />
                </Tooltip>
                <Tooltip title={t('sider.openSettings')}>
                    <Button
                        className="ks-action-btn"
                        icon={<SettingOutlined />}
                        size="small"
                        style={{ borderRadius: 8 }}
                        onClick={() => setSettingsOpen(true)}
                    />
                </Tooltip>
                <Tooltip title={t('sider.switchLanguage')}>
                    <Button
                        className="ks-action-btn"
                        icon={<GlobalOutlined />}
                        size="small"
                        style={{ borderRadius: 8, fontSize: 11, fontWeight: 600 }}
                        onClick={toggleLocale}
                    >
                        {locale === 'en' ? '中' : 'EN'}
                    </Button>
                </Tooltip>
                <Tooltip title={t('sider.openGithub')}>
                    <Button
                        className="ks-action-btn"
                        icon={<GithubOutlined />}
                        size="small"
                        style={{ borderRadius: 8 }}
                        onClick={() => window.open('https://github.com/tensoar/kafka-shake')}
                    />
                </Tooltip>
            </Space>

            <Modal
                open={addClusterModeOpen}
                footer={null}
                title={t('sider.addModalTitle')}
                onCancel={() => setAddClusterModeOpen(false)}
                width={640}
                centered
                destroyOnHidden
            >
                <ClusterForm
                    type="add"
                    form={addClusterForm}
                    onfinish={onAddClusterFormFinished}
                    loading={addClusterFormLoading}
                />
            </Modal>

            <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
        </div>
    )
}
