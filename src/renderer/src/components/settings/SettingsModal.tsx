import {
    Button,
    Col,
    Divider,
    Form,
    InputNumber,
    Modal,
    Row,
    Space,
    Tooltip,
    Typography,
    App as AntApp,
    theme
} from 'antd'
import {
    BgColorsOutlined,
    CheckOutlined,
    ReloadOutlined,
    SettingOutlined,
    ThunderboltOutlined
} from '@ant-design/icons'
import { useDispatch, useSelector } from 'react-redux'
import { RootState } from '@renderer/redux/store'
import { actions } from '@renderer/redux/actions'
import {
    DEFAULT_DARK_PRIMARY,
    DEFAULT_LIGHT_PRIMARY,
    DEFAULT_SETTINGS
} from '@renderer/redux/slice/SettingsSlice'
import { useI18n } from '@renderer/i18n/useI18n'
import { PRESET_THEME_COLORS, resolveAdaptiveBrand } from '@renderer/util/colorUtil'
import { useEffect } from 'react'

export interface SettingsModalProps {
    open: boolean
    onClose: () => void
}

export default function SettingsModal({ open, onClose }: SettingsModalProps): React.JSX.Element {
    const { t, locale } = useI18n()
    const { message } = AntApp.useApp()
    const { token } = theme.useToken()
    const dispatch = useDispatch()

    const settings = useSelector((state: RootState) => state.settings)
    const themeStyle = useSelector((state: RootState) => state.theme.themeStyle)
    const isDark = themeStyle === 'dark'

    const [form] = Form.useForm()

    useEffect(() => {
        if (open) {
            form.setFieldsValue({
                maxQueryCount: settings.maxQueryCount,
                queryTimeoutSeconds: settings.queryTimeoutSeconds,
                maxLiveMessages: settings.maxLiveMessages
            })
        }
    }, [open, settings, form])

    const activeColorHex =
        settings.primaryColor || (isDark ? DEFAULT_DARK_PRIMARY : DEFAULT_LIGHT_PRIMARY)
    const lightPreview = resolveAdaptiveBrand(settings.primaryColor, false)
    const darkPreview = resolveAdaptiveBrand(settings.primaryColor, true)

    const handleSave = async () => {
        const values = await form.validateFields()
        dispatch(
            actions.settings.updateSettings({
                maxQueryCount: Number(values.maxQueryCount) || DEFAULT_SETTINGS.maxQueryCount,
                queryTimeoutSeconds:
                    Number(values.queryTimeoutSeconds) || DEFAULT_SETTINGS.queryTimeoutSeconds,
                maxLiveMessages: Number(values.maxLiveMessages) || DEFAULT_SETTINGS.maxLiveMessages
            })
        )
        message.success(t('settings.saved'))
        onClose()
    }

    const handleSelectColor = (hex: string, isDefault?: boolean) => {
        dispatch(
            actions.settings.updateSettings({
                primaryColor: isDefault ? '' : hex
            })
        )
    }

    const handleResetColor = () => {
        dispatch(actions.settings.resetThemeColor())
        message.info(t('settings.colorReset'))
    }

    const handleResetAll = () => {
        dispatch(actions.settings.resetSettings())
        form.setFieldsValue({
            maxQueryCount: DEFAULT_SETTINGS.maxQueryCount,
            queryTimeoutSeconds: DEFAULT_SETTINGS.queryTimeoutSeconds,
            maxLiveMessages: DEFAULT_SETTINGS.maxLiveMessages
        })
        message.info(t('settings.allReset'))
    }

    return (
        <Modal
            open={open}
            onCancel={onClose}
            width={580}
            centered
            title={
                <Space size={8}>
                    <SettingOutlined style={{ color: token.colorPrimary }} />
                    <span>{t('settings.title')}</span>
                </Space>
            }
            footer={
                <div
                    style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center'
                    }}
                >
                    <Button icon={<ReloadOutlined />} onClick={handleResetAll}>
                        {t('settings.resetAll')}
                    </Button>
                    <Space size={8}>
                        <Button onClick={onClose}>{t('common.cancel')}</Button>
                        <Button type="primary" onClick={handleSave}>
                            {t('clusterConfig.saveChanges')}
                        </Button>
                    </Space>
                </div>
            }
        >
            <Typography.Text
                type="secondary"
                style={{ display: 'block', fontSize: 12, marginBottom: 16 }}
            >
                {t('settings.subtitle')}
            </Typography.Text>

            <Space size={6} style={{ marginBottom: 10 }}>
                <ThunderboltOutlined style={{ color: token.colorPrimary }} />
                <Typography.Text strong>{t('settings.sectionQuery')}</Typography.Text>
            </Space>

            <Form form={form} layout="vertical" requiredMark="optional">
                <Row gutter={14}>
                    <Col span={8}>
                        <Form.Item
                            name="maxQueryCount"
                            label={t('settings.maxQueryCount')}
                            tooltip={t('settings.maxQueryCountTip')}
                            rules={[{ required: true }]}
                        >
                            <InputNumber
                                min={1}
                                max={1000000}
                                precision={0}
                                style={{ width: '100%' }}
                            />
                        </Form.Item>
                    </Col>
                    <Col span={8}>
                        <Form.Item
                            name="queryTimeoutSeconds"
                            label={t('settings.queryTimeout')}
                            tooltip={t('settings.queryTimeoutTip')}
                            rules={[{ required: true }]}
                        >
                            <InputNumber
                                min={5}
                                max={3600}
                                precision={0}
                                style={{ width: '100%' }}
                            />
                        </Form.Item>
                    </Col>
                    <Col span={8}>
                        <Form.Item
                            name="maxLiveMessages"
                            label={t('settings.maxLiveMessages')}
                            tooltip={t('settings.maxLiveMessagesTip')}
                            rules={[{ required: true }]}
                        >
                            <InputNumber
                                min={10}
                                max={1000000}
                                precision={0}
                                style={{ width: '100%' }}
                            />
                        </Form.Item>
                    </Col>
                </Row>
            </Form>

            <Divider style={{ margin: '8px 0 16px' }} />

            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 10
                }}
            >
                <Space size={6}>
                    <BgColorsOutlined style={{ color: token.colorPrimary }} />
                    <Typography.Text strong>{t('settings.sectionTheme')}</Typography.Text>
                </Space>
                <Button
                    size="small"
                    type="link"
                    icon={<ReloadOutlined />}
                    disabled={!settings.primaryColor}
                    onClick={handleResetColor}
                >
                    {t('settings.resetColor')}
                </Button>
            </div>

            <Typography.Text
                type="secondary"
                style={{ display: 'block', fontSize: 12, marginBottom: 12 }}
            >
                {t('settings.themeColorTip')}
            </Typography.Text>

            <Space size={10} wrap align="center" style={{ marginBottom: 14 }}>
                {PRESET_THEME_COLORS.map((preset) => {
                    const isDefault = preset.key === 'emerald'
                    const active = isDefault
                        ? !settings.primaryColor
                        : settings.primaryColor.toLowerCase() === preset.color.toLowerCase()
                    return (
                        <Tooltip
                            key={preset.key}
                            title={locale === 'zh' ? preset.labelZh : preset.labelEn}
                        >
                            <button
                                type="button"
                                className={`ks-swatch${active ? ' active' : ''}`}
                                style={{ background: preset.color }}
                                onClick={() => handleSelectColor(preset.color, isDefault)}
                            >
                                {active && (
                                    <CheckOutlined style={{ color: '#fff', fontSize: 13 }} />
                                )}
                            </button>
                        </Tooltip>
                    )
                })}

                <Tooltip title={t('settings.customColor')}>
                    <label
                        style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '2px 8px',
                            borderRadius: 8,
                            border: '1px solid var(--ks-border-subtle)',
                            background: 'var(--ks-surface-subtle)',
                            cursor: 'pointer',
                            height: 28
                        }}
                    >
                        <input
                            type="color"
                            value={activeColorHex}
                            onChange={(e) => handleSelectColor(e.target.value, false)}
                            style={{
                                width: 18,
                                height: 18,
                                border: 'none',
                                padding: 0,
                                background: 'transparent',
                                cursor: 'pointer'
                            }}
                        />
                        <span className="ks-mono" style={{ fontSize: 11 }}>
                            {activeColorHex.toUpperCase()}
                        </span>
                    </label>
                </Tooltip>
            </Space>

            {/* Light / Dark adaptive preview strip */}
            <Row gutter={10}>
                <Col span={12}>
                    <div
                        style={{
                            padding: '8px 12px',
                            borderRadius: 8,
                            background: '#ffffff',
                            border: `1px solid ${lightPreview.border}`,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between'
                        }}
                    >
                        <span style={{ fontSize: 11, color: '#334155', fontWeight: 500 }}>
                            Light Mode
                        </span>
                        <span
                            className="ks-mono"
                            style={{
                                fontSize: 11,
                                padding: '2px 8px',
                                borderRadius: 999,
                                background: lightPreview.soft,
                                color: lightPreview.primary,
                                fontWeight: 600
                            }}
                        >
                            {lightPreview.primary}
                        </span>
                    </div>
                </Col>
                <Col span={12}>
                    <div
                        style={{
                            padding: '8px 12px',
                            borderRadius: 8,
                            background: '#161b22',
                            border: `1px solid ${darkPreview.border}`,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between'
                        }}
                    >
                        <span style={{ fontSize: 11, color: '#cbd5e1', fontWeight: 500 }}>
                            Dark Mode
                        </span>
                        <span
                            className="ks-mono"
                            style={{
                                fontSize: 11,
                                padding: '2px 8px',
                                borderRadius: 999,
                                background: darkPreview.soft,
                                color: darkPreview.primary,
                                fontWeight: 600
                            }}
                        >
                            {darkPreview.primary}
                        </span>
                    </div>
                </Col>
            </Row>
        </Modal>
    )
}
