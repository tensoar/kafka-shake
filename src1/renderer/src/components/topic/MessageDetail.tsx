import { IKafkaMessage } from '@shared/types'
import { Button, Descriptions, DescriptionsProps, Segmented, Space, App as AntApp } from 'antd'
import { CopyOutlined } from '@ant-design/icons'
import { useEffect, useState } from 'react'
import AceEditor from 'react-ace'
import 'ace-builds/src-noconflict/mode-json'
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

export default function MessageDetail({ message }: MessageDetailProps) {
    const themeStyle = useSelector((state: RootState) => state.theme.themeStyle)
    const { t } = useI18n()
    const { message: antMessage } = AntApp.useApp()
    const [formatedValue, setFormatedValue] = useState('')
    const [showOrigin, setShowOrigin] = useState(false)
    const [editorTheme, setEditorTheme] = useState('github')

    const copyText = (text: string) => {
        navigator.clipboard?.writeText(text)
        antMessage.success(t('common.copied'))
    }

    const descItems: DescriptionsProps['items'] = [
        {
            key: 'detail-key',
            label: t('detail.key'),
            children: <span className="ks-mono">{message?.key || ''}</span>
        },
        {
            key: 'detail-offset',
            label: t('detail.offset'),
            children: (
                <span className="ks-mono">
                    {_.isNil(message?.offset) ? '' : message?.offset}
                </span>
            )
        },
        {
            key: 'detail-partition',
            label: t('detail.partition'),
            children: (
                <span className="ks-mono">
                    {_.isNil(message?.partition) ? '' : message?.partition}
                </span>
            )
        },
        {
            key: 'Timestamp',
            label: t('detail.timestamp'),
            children: (
                <span className="ks-mono">
                    {message?.timestamp
                        ? DateTime.fromMillis(message.timestamp).toFormat('yyyy-LL-dd HH:mm:ss')
                        : ''}
                </span>
            )
        }
    ]

    useEffect(() => {
        if (!message || !message.value) {
            setFormatedValue('')
            return
        }
        try {
            setFormatedValue(JSON.stringify(JSON.parse(message.value), null, 4))
        } catch {
            setFormatedValue(message?.value || '')
        }
    }, [message])

    useEffect(() => {
        setEditorTheme(themeStyle === 'dark' ? 'monokai' : 'github')
    }, [themeStyle])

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
            <Descriptions bordered size="small" items={descItems} column={{ xs: 1, sm: 2, lg: 4 }} />

            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 8
                }}
            >
                <Segmented
                    size="small"
                    value={showOrigin ? 'raw' : 'formatted'}
                    onChange={(v) => setShowOrigin(v === 'raw')}
                    options={[
                        { label: t('detail.showFormatted'), value: 'formatted' },
                        { label: t('detail.showRaw'), value: 'raw' }
                    ]}
                />
                <Space size={8}>
                    {message?.key && (
                        <Button
                            size="small"
                            icon={<CopyOutlined />}
                            onClick={() => copyText(message.key)}
                        >
                            {t('detail.copyKey')}
                        </Button>
                    )}
                    <Button
                        size="small"
                        type="primary"
                        ghost
                        icon={<CopyOutlined />}
                        onClick={() =>
                            copyText(showOrigin ? message?.value || '' : formatedValue)
                        }
                    >
                        {t('detail.copyValue')}
                    </Button>
                </Space>
            </div>

            <div
                style={{
                    flex: 1,
                    minHeight: 0,
                    borderRadius: 8,
                    overflow: 'hidden',
                    border: '1px solid var(--ks-border-subtle)'
                }}
            >
                <AceEditor
                    name="message-detail-viewer"
                    mode="json"
                    value={showOrigin ? message?.value || '' : formatedValue}
                    readOnly
                    width="100%"
                    height="100%"
                    theme={editorTheme}
                    className="common-scroll-container"
                    setOptions={{
                        tabSize: 4,
                        enableSnippets: true,
                        fontSize: 12,
                        showPrintMargin: false
                    }}
                />
            </div>
        </div>
    )
}
