import { IKafkaMessage } from '@shared/types'
import { Button, Col, Row, Segmented, Space, Switch, Tag, Tooltip, Typography, App as AntApp, theme } from 'antd'
import {
    CheckOutlined,
    ClockCircleOutlined,
    CodeOutlined,
    CopyOutlined,
    FieldNumberOutlined,
    FileTextOutlined,
    KeyOutlined,
    PartitionOutlined
} from '@ant-design/icons'
import { useEffect, useMemo, useState } from 'react'
import AceEditor from 'react-ace'
import 'ace-builds/src-noconflict/mode-json'
import 'ace-builds/src-noconflict/mode-text'
import 'ace-builds/src-noconflict/theme-github'
import 'ace-builds/src-noconflict/theme-monokai'
import 'ace-builds/src-noconflict/ext-language_tools'
import '../../assets/topic.css'
import { useSelector } from 'react-redux'
import { RootState } from '@renderer/redux/store'
import { DateTime } from 'luxon'
import _ from 'lodash'
import { useI18n } from '@renderer/i18n/useI18n'

interface MessageDetailProps {
    message: IKafkaMessage | null
}

function formatByteSize(text: string): string {
    const bytes = new Blob([text]).size
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
    if (bytes >= 1024) return `${(bytes / 1024).toFixed(2)} KB`
    return `${bytes} B`
}

export default function MessageDetail({ message }: MessageDetailProps) {
    const themeStyle = useSelector((state: RootState) => state.theme.themeStyle)
    const { t } = useI18n()
    const { message: antMessage } = AntApp.useApp()
    const { token } = theme.useToken()
    const [showOrigin, setShowOrigin] = useState(false)
    const [wordWrap, setWordWrap] = useState(true)
    const [copiedWhich, setCopiedWhich] = useState<'key' | 'value' | null>(null)

    const { formattedValue, isJson } = useMemo(() => {
        if (!message || !message.value) {
            return { formattedValue: '', isJson: false }
        }
        try {
            const parsed = JSON.parse(message.value)
            return { formattedValue: JSON.stringify(parsed, null, 4), isJson: true }
        } catch {
            return { formattedValue: message.value, isJson: false }
        }
    }, [message])

    const editorTheme = themeStyle === 'dark' ? 'monokai' : 'github'
    const payloadSize = useMemo(() => formatByteSize(message?.value || ''), [message?.value])

    useEffect(() => {
        setCopiedWhich(null)
    }, [message])

    const copyText = (text: string, which: 'key' | 'value') => {
        navigator.clipboard?.writeText(text)
        setCopiedWhich(which)
        antMessage.success(t('common.copied'))
        setTimeout(() => setCopiedWhich(null), 1600)
    }

    const metaCards = [
        {
            key: 'partition',
            label: t('detail.partition'),
            value: _.isNil(message?.partition) ? '-' : String(message!.partition),
            icon: <PartitionOutlined style={{ color: '#0ea5e9' }} />
        },
        {
            key: 'offset',
            label: t('detail.offset'),
            value: _.isNil(message?.offset) ? '-' : message!.offset.toLocaleString(),
            icon: <FieldNumberOutlined style={{ color: '#8b5cf6' }} />
        },
        {
            key: 'timestamp',
            label: t('detail.timestamp'),
            value: message?.timestamp
                ? DateTime.fromMillis(message.timestamp).toFormat('yyyy-LL-dd HH:mm:ss.SSS')
                : '-',
            icon: <ClockCircleOutlined style={{ color: '#f59e0b' }} />
        },
        {
            key: 'size',
            label: t('detail.payloadSize'),
            value: payloadSize,
            icon: <FileTextOutlined style={{ color: token.colorPrimary }} />
        }
    ]

    return (
        <div
            style={{
                width: '100%',
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                gap: 12
            }}
        >
            {/* Modern Metadata Pill Grid */}
            <Row gutter={[10, 10]} style={{ flexShrink: 0 }}>
                {metaCards.map((card) => (
                    <Col xs={12} md={6} key={card.key}>
                        <div
                            style={{
                                padding: '8px 12px',
                                borderRadius: 10,
                                background: 'var(--ks-surface-subtle)',
                                border: '1px solid var(--ks-border-subtle)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 3
                            }}
                        >
                            <Space size={5}>
                                {card.icon}
                                <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                                    {card.label}
                                </Typography.Text>
                            </Space>
                            <Typography.Text
                                strong
                                className="ks-mono"
                                style={{ fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                            >
                                {card.value}
                            </Typography.Text>
                        </div>
                    </Col>
                ))}
            </Row>

            {/* Key Bar */}
            {message?.key ? (
                <div
                    style={{
                        flexShrink: 0,
                        padding: '7px 12px',
                        borderRadius: 10,
                        background: 'var(--ks-brand-soft)',
                        border: '1px solid var(--ks-brand-border)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10
                    }}
                >
                    <Space size={8} style={{ minWidth: 0, flex: 1 }}>
                        <KeyOutlined style={{ color: token.colorPrimary, flexShrink: 0 }} />
                        <Typography.Text strong style={{ fontSize: 12, flexShrink: 0 }}>
                            {t('detail.key')}:
                        </Typography.Text>
                        <Typography.Text
                            className="ks-mono"
                            ellipsis={{ tooltip: message.key }}
                            style={{ fontSize: 12 }}
                        >
                            {message.key}
                        </Typography.Text>
                    </Space>
                    <Tooltip title={t('detail.copyKey')}>
                        <Button
                            size="small"
                            type="text"
                            icon={
                                copiedWhich === 'key' ? (
                                    <CheckOutlined style={{ color: '#10b981' }} />
                                ) : (
                                    <CopyOutlined />
                                )
                            }
                            onClick={() => copyText(message.key, 'key')}
                        />
                    </Tooltip>
                </div>
            ) : null}

            {/* Editor Container with Integrated Header Toolbar */}
            <div
                style={{
                    flex: 1,
                    minHeight: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    borderRadius: 10,
                    overflow: 'hidden',
                    border: '1px solid var(--ks-border-subtle)',
                    boxShadow: 'var(--ks-shadow-card)'
                }}
            >
                <div
                    style={{
                        flexShrink: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 8,
                        padding: '7px 12px',
                        background: 'var(--ks-surface-subtle)',
                        borderBottom: '1px solid var(--ks-border-subtle)'
                    }}
                >
                    <Space size={8}>
                        <CodeOutlined style={{ color: token.colorPrimary }} />
                        <Tag
                            bordered={false}
                            color={isJson ? 'green' : 'default'}
                            style={{ marginInlineEnd: 0, fontWeight: 600, fontSize: 11 }}
                        >
                            {isJson ? 'JSON' : 'TEXT'}
                        </Tag>
                        <Segmented
                            size="small"
                            value={showOrigin ? 'raw' : 'formatted'}
                            onChange={(v) => setShowOrigin(v === 'raw')}
                            options={[
                                { label: t('detail.showFormatted'), value: 'formatted' },
                                { label: t('detail.showRaw'), value: 'raw' }
                            ]}
                        />
                    </Space>

                    <Space size={10}>
                        <Space size={5}>
                            <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                                {t('detail.wordWrap')}
                            </Typography.Text>
                            <Switch size="small" checked={wordWrap} onChange={setWordWrap} />
                        </Space>
                        <Button
                            size="small"
                            type="primary"
                            ghost
                            icon={
                                copiedWhich === 'value' ? (
                                    <CheckOutlined />
                                ) : (
                                    <CopyOutlined />
                                )
                            }
                            onClick={() =>
                                copyText(showOrigin ? message?.value || '' : formattedValue, 'value')
                            }
                        >
                            {t('detail.copyValue')}
                        </Button>
                    </Space>
                </div>

                <div style={{ flex: 1, minHeight: 0 }}>
                    <AceEditor
                        name="message-detail-viewer"
                        mode={isJson ? 'json' : 'text'}
                        value={showOrigin ? message?.value || '' : formattedValue}
                        readOnly
                        wrapEnabled={wordWrap}
                        width="100%"
                        height="100%"
                        theme={editorTheme}
                        className="common-scroll-container"
                        setOptions={{
                            tabSize: 4,
                            enableSnippets: true,
                            fontSize: 12.5,
                            showPrintMargin: false,
                            useWorker: false
                        }}
                    />
                </div>
            </div>
        </div>
    )
}
