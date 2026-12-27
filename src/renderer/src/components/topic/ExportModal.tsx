import { useMemo, useState } from 'react'
import {
    Button,
    Divider,
    Input,
    Modal,
    Segmented,
    Space,
    Switch,
    Table,
    Typography,
    App as AntApp,
    theme
} from 'antd'
import {
    DeleteOutlined,
    DownloadOutlined,
    FileExcelOutlined,
    FileTextOutlined,
    PlusOutlined
} from '@ant-design/icons'
import { IKafkaMessage } from '@shared/types'
import { useI18n } from '@renderer/i18n/useI18n'
import {
    buildExportTable,
    CustomExportColumn,
    exportMessagesToCsv,
    exportMessagesToXlsx
} from '@renderer/util/exportUtil'

interface EditableColumn extends CustomExportColumn {
    id: string
}

export interface ExportModalProps {
    open: boolean
    messages: IKafkaMessage[]
    topicName: string
    onClose: () => void
}

export default function ExportModal({
    open,
    messages,
    topicName,
    onClose
}: ExportModalProps): React.JSX.Element {
    const { t } = useI18n()
    const { message } = AntApp.useApp()
    const { token } = theme.useToken()

    const [format, setFormat] = useState<'csv' | 'xlsx'>('xlsx')
    const [unwindArray, setUnwindArray] = useState(false)
    const [keepRawValue, setKeepRawValue] = useState(true)
    const [columns, setColumns] = useState<EditableColumn[]>([])

    const addColumn = () => {
        setColumns((prev) => [
            ...prev,
            {
                id: `col-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                path: '',
                header: ''
            }
        ])
    }

    const updateColumn = (id: string, patch: Partial<CustomExportColumn>) => {
        setColumns((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)))
    }

    const removeColumn = (id: string) => {
        setColumns((prev) => prev.filter((c) => c.id !== id))
    }

    const activeColumns = useMemo(
        () => columns.filter((c) => c.path.trim().length > 0),
        [columns]
    )

    const preview = useMemo(() => {
        if (!open) return { headers: [], rows: [] }
        const sample = messages.slice(0, 5)
        const table = buildExportTable(sample, {
            customColumns: activeColumns,
            unwindArray,
            keepRawValue
        })
        return {
            headers: table.headers,
            rows: table.rows.slice(0, 5)
        }
    }, [open, messages, activeColumns, unwindArray, keepRawValue])

    const handleConfirmExport = () => {
        if (messages.length === 0) {
            message.warning(t('export.empty'))
            return
        }
        const opts = {
            customColumns: activeColumns,
            unwindArray,
            keepRawValue
        }
        const rowCount =
            format === 'csv'
                ? exportMessagesToCsv(messages, topicName, opts)
                : exportMessagesToXlsx(messages, topicName, opts)
        message.success(
            t('export.success', {
                count: rowCount,
                format: format.toUpperCase()
            })
        )
        onClose()
    }

    return (
        <Modal
            open={open}
            onCancel={onClose}
            width={720}
            centered
            title={
                <Space size={8}>
                    <DownloadOutlined style={{ color: token.colorPrimary }} />
                    <span>{t('export.customTitle')}</span>
                </Space>
            }
            footer={
                <Space size={8}>
                    <Button onClick={onClose}>{t('common.cancel')}</Button>
                    <Button
                        type="primary"
                        icon={<DownloadOutlined />}
                        disabled={messages.length === 0}
                        onClick={handleConfirmExport}
                    >
                        {t('export.confirmExport')}
                    </Button>
                </Space>
            }
        >
            <Space orientation="vertical" size={14} style={{ width: '100%' }}>
                {/* Format + switches */}
                <div
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 12,
                        padding: '10px 12px',
                        borderRadius: 10,
                        background: 'var(--ks-surface-subtle)',
                        border: '1px solid var(--ks-border-subtle)'
                    }}
                >
                    <Space size={8}>
                        <Typography.Text strong style={{ fontSize: 12 }}>
                            {t('export.formatLabel')}
                        </Typography.Text>
                        <Segmented
                            size="small"
                            value={format}
                            onChange={(v) => setFormat(v as 'csv' | 'xlsx')}
                            options={[
                                {
                                    label: (
                                        <Space size={4}>
                                            <FileExcelOutlined style={{ color: '#10b981' }} />
                                            <span>XLSX</span>
                                        </Space>
                                    ),
                                    value: 'xlsx'
                                },
                                {
                                    label: (
                                        <Space size={4}>
                                            <FileTextOutlined />
                                            <span>CSV</span>
                                        </Space>
                                    ),
                                    value: 'csv'
                                }
                            ]}
                        />
                    </Space>

                    <Space size={16} wrap>
                        <Space size={6}>
                            <Switch
                                size="small"
                                checked={unwindArray}
                                onChange={setUnwindArray}
                            />
                            <Typography.Text style={{ fontSize: 12 }}>
                                {t('export.unwindArray')}
                            </Typography.Text>
                        </Space>
                        <Space size={6}>
                            <Switch
                                size="small"
                                checked={keepRawValue}
                                onChange={setKeepRawValue}
                            />
                            <Typography.Text style={{ fontSize: 12 }}>
                                {t('export.keepRawValue')}
                            </Typography.Text>
                        </Space>
                    </Space>
                </div>

                {/* Custom columns */}
                <div>
                    <div
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            marginBottom: 8
                        }}
                    >
                        <Space size={8}>
                            <Typography.Text strong style={{ fontSize: 13 }}>
                                {t('export.customColumnsTitle')}
                            </Typography.Text>
                            <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                                {t('export.customColumnsHint')}
                            </Typography.Text>
                        </Space>
                        <Button
                            size="small"
                            type="primary"
                            ghost
                            icon={<PlusOutlined />}
                            onClick={addColumn}
                        >
                            {t('export.addColumn')}
                        </Button>
                    </div>

                    {columns.length === 0 ? (
                        <div
                            style={{
                                padding: '14px 16px',
                                borderRadius: 8,
                                textAlign: 'center',
                                border: '1px dashed var(--ks-border-subtle)',
                                color: token.colorTextSecondary,
                                fontSize: 12
                            }}
                        >
                            {t('export.noCustomColumns')}
                        </div>
                    ) : (
                        <Space orientation="vertical" size={8} style={{ width: '100%' }}>
                            {columns.map((col) => (
                                <div
                                    key={col.id}
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 8
                                    }}
                                >
                                    <Input
                                        size="small"
                                        className="ks-mono"
                                        value={col.path}
                                        onChange={(e) =>
                                            updateColumn(col.id, { path: e.target.value })
                                        }
                                        placeholder={t('export.pathPlaceholder')}
                                        style={{ flex: 1.4 }}
                                    />
                                    <Input
                                        size="small"
                                        value={col.header}
                                        onChange={(e) =>
                                            updateColumn(col.id, { header: e.target.value })
                                        }
                                        placeholder={t('export.headerPlaceholder')}
                                        style={{ flex: 1 }}
                                    />
                                    <Button
                                        size="small"
                                        type="text"
                                        danger
                                        icon={<DeleteOutlined />}
                                        onClick={() => removeColumn(col.id)}
                                    />
                                </div>
                            ))}
                        </Space>
                    )}
                </div>

                {/* Live preview */}
                <Divider style={{ margin: '2px 0' }} />
                <div>
                    <Typography.Text
                        type="secondary"
                        style={{ display: 'block', fontSize: 11, marginBottom: 6 }}
                    >
                        {t('export.previewTitle', { count: preview.rows.length })}
                    </Typography.Text>
                    <Table
                        size="small"
                        bordered
                        pagination={false}
                        scroll={{ x: 'max-content' }}
                        rowKey={(_, idx) => String(idx)}
                        columns={preview.headers.map((h, colIdx) => ({
                            title: h,
                            dataIndex: colIdx,
                            key: `${colIdx}-${h}`,
                            ellipsis: true,
                            width: h === 'Value' ? 200 : 120
                        }))}
                        dataSource={preview.rows.map((r, idx) => {
                            const rec: Record<string, string | number> = { __key: idx }
                            r.forEach((v, c) => {
                                rec[c] = v
                            })
                            return rec
                        })}
                    />
                </div>
            </Space>
        </Modal>
    )
}
