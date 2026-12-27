import { IKafkaMessage } from '@shared/types'
import { DateTime } from 'luxon'

export interface CustomExportColumn {
    /** Display column header in the exported file (defaults to path if empty) */
    header?: string
    /** Extraction path such as "msg.a", "user.name", "items[0].id" */
    path: string
}

export interface ExportOptions {
    customColumns?: CustomExportColumn[]
    /** When true and parsed message value is a JSON array, each element becomes a row */
    unwindArray?: boolean
    /** When false, omit the original full Value column (default: true) */
    keepRawValue?: boolean
}

export interface ExportTableData {
    headers: string[]
    rows: Array<Array<string | number>>
    rowTypes: Array<'number' | 'string'>
}

function formatExportTime(ts: number): string {
    if (!ts || Number.isNaN(ts)) return ''
    return DateTime.fromMillis(ts).toFormat('yyyy-LL-dd HH:mm:ss.SSS')
}

function escapeCsvCell(val: string | number): string {
    const str = String(val ?? '')
    if (/[",\r\n]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`
    }
    return str
}

function triggerDownload(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function sanitizeFilename(name: string): string {
    return name.replace(/[\\/:*?"<>|]/g, '_')
}

export function buildExportFilename(topic: string, ext: 'csv' | 'xlsx'): string {
    const stamp = DateTime.now().toFormat('yyyyLLdd_HHmmss')
    return `${sanitizeFilename(topic)}_${stamp}.${ext}`
}

function parsePathTokens(rawPath: string): string[] {
    const cleaned = rawPath.trim()
    if (!cleaned) return []
    const tokens: string[] = []
    const re = /([^.[\]]+)|\[(\d+)\]/g
    let m: RegExpExecArray | null
    while ((m = re.exec(cleaned)) !== null) {
        tokens.push(m[1] !== undefined ? m[1] : m[2])
    }
    return tokens
}

function extractByTokens(obj: unknown, tokens: string[]): string | number {
    let curr: unknown = obj
    for (const token of tokens) {
        if (curr === null || curr === undefined || typeof curr !== 'object') {
            return ''
        }
        if (Array.isArray(curr)) {
            const idx = Number(token)
            if (!Number.isInteger(idx) || idx < 0 || idx >= curr.length) {
                return ''
            }
            curr = curr[idx]
        } else {
            const record = curr as Record<string, unknown>
            if (!Object.prototype.hasOwnProperty.call(record, token)) {
                return ''
            }
            curr = record[token]
        }
    }
    if (curr === null || curr === undefined) return ''
    if (typeof curr === 'number') return Number.isFinite(curr) ? curr : ''
    if (typeof curr === 'boolean') return String(curr)
    if (typeof curr === 'string') return curr
    try {
        return JSON.stringify(curr)
    } catch {
        return ''
    }
}

export function extractFieldValue(obj: unknown, rawPath: string): string | number {
    if (obj === null || obj === undefined) return ''
    const tokens = parsePathTokens(rawPath)
    if (tokens.length === 0) return ''

    // Support optional leading "msg." / "value." alias unless the JSON object itself has that key
    if (
        tokens.length > 1 &&
        (tokens[0] === 'msg' || tokens[0] === 'value') &&
        typeof obj === 'object' &&
        !Array.isArray(obj) &&
        !Object.prototype.hasOwnProperty.call(obj as Record<string, unknown>, tokens[0])
    ) {
        return extractByTokens(obj, tokens.slice(1))
    }

    return extractByTokens(obj, tokens)
}

export function buildExportTable(
    messages: IKafkaMessage[],
    options?: ExportOptions
): ExportTableData {
    const customColumns = (options?.customColumns || []).filter((c) => c.path.trim().length > 0)
    const unwindArray = Boolean(options?.unwindArray)
    const keepRawValue = options?.keepRawValue !== false

    const headers: string[] = ['Partition', 'Offset', 'Key']
    const rowTypes: Array<'number' | 'string'> = ['number', 'number', 'string']

    if (keepRawValue) {
        headers.push('Value')
        rowTypes.push('string')
    }

    for (const col of customColumns) {
        headers.push(col.header?.trim() || col.path.trim())
        rowTypes.push('string')
    }

    headers.push('Timestamp', 'TimestampMs')
    rowTypes.push('string', 'number')

    const needParse = customColumns.length > 0 || unwindArray
    const rows: Array<Array<string | number>> = []

    for (const m of messages) {
        const tsFormatted = formatExportTime(m.timestamp)
        let parsedOk = false
        let parsedVal: unknown = null

        if (needParse) {
            try {
                parsedVal = JSON.parse(m.value)
                parsedOk = true
            } catch {
                parsedOk = false
                parsedVal = null
            }
        }

        if (unwindArray && parsedOk && Array.isArray(parsedVal) && parsedVal.length > 0) {
            for (const item of parsedVal) {
                const row: Array<string | number> = [m.partition, m.offset, m.key || '']
                if (keepRawValue) {
                    if (typeof item === 'string') {
                        row.push(item)
                    } else {
                        try {
                            row.push(JSON.stringify(item))
                        } catch {
                            row.push('')
                        }
                    }
                }
                for (const col of customColumns) {
                    row.push(extractFieldValue(item, col.path))
                }
                row.push(tsFormatted, m.timestamp)
                rows.push(row)
            }
        } else {
            const row: Array<string | number> = [m.partition, m.offset, m.key || '']
            if (keepRawValue) {
                row.push(m.value || '')
            }
            for (const col of customColumns) {
                row.push(parsedOk ? extractFieldValue(parsedVal, col.path) : '')
            }
            row.push(tsFormatted, m.timestamp)
            rows.push(row)
        }
    }

    return { headers, rows, rowTypes }
}

export function exportMessagesToCsv(
    messages: IKafkaMessage[],
    topic: string,
    options?: ExportOptions
): number {
    const { headers, rows } = buildExportTable(messages, options)
    const csvContent =
        '\uFEFF' +
        [
            headers.map((h) => escapeCsvCell(h)).join(','),
            ...rows.map((r) => r.map((cell) => escapeCsvCell(cell)).join(','))
        ].join('\r\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    triggerDownload(blob, buildExportFilename(topic, 'csv'))
    return rows.length
}

// ---------- Zero-dependency spec-compliant XLSX (OpenXML inside STORE ZIP) ----------

function xmlEscape(str: string): string {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;')
        // Strip illegal XML 1.0 control characters
        // eslint-disable-next-line no-control-regex
        .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
}

function colLetter(index: number): string {
    let name = ''
    let n = index
    while (n >= 0) {
        name = String.fromCharCode((n % 26) + 65) + name
        n = Math.floor(n / 26) - 1
    }
    return name
}

function buildWorksheetXml(table: ExportTableData): string {
    const { headers, rows, rowTypes } = table
    const headerCells = headers
        .map(
            (h, c) =>
                `<c r="${colLetter(c)}1" t="inlineStr" s="1"><is><t>${xmlEscape(h)}</t></is></c>`
        )
        .join('')

    const rowsXml: string[] = [`<row r="1">${headerCells}</row>`]

    for (let i = 0; i < rows.length; i++) {
        const row = rows[i]
        const r = i + 2
        const cells = row
            .map((val, c) => {
                const ref = `${colLetter(c)}${r}`
                if (typeof val === 'number' && Number.isFinite(val)) {
                    return `<c r="${ref}" t="n"><v>${val}</v></c>`
                }
                const strVal = String(val ?? '')
                return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(strVal)}</t></is></c>`
            })
            .join('')
        rowsXml.push(`<row r="${r}">${cells}</row>`)
    }

    const colsXml = headers
        .map((h, c) => {
            let width = 20
            if (h === 'Partition') width = 12
            else if (h === 'Offset') width = 14
            else if (h === 'Key') width = 24
            else if (h === 'Value') width = 56
            else if (h === 'Timestamp') width = 26
            else if (h === 'TimestampMs') width = 18
            else if (rowTypes[c] === 'number') width = 16
            else width = Math.max(16, Math.min(36, h.length * 1.4 + 8))
            return `<col min="${c + 1}" max="${c + 1}" width="${width.toFixed(1)}" customWidth="1"/>`
        })
        .join('')

    return (
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
        `<cols>${colsXml}</cols>` +
        `<sheetData>${rowsXml.join('')}</sheetData>` +
        `</worksheet>`
    )
}

const CRC32_TABLE = (() => {
    const table = new Uint32Array(256)
    for (let i = 0; i < 256; i++) {
        let c = i
        for (let k = 0; k < 8; k++) {
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
        }
        table[i] = c >>> 0
    }
    return table
})()

function crc32(data: Uint8Array): number {
    let crc = 0xffffffff
    for (let i = 0; i < data.length; i++) {
        crc = CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8)
    }
    return (crc ^ 0xffffffff) >>> 0
}

function writeU16(arr: Uint8Array, offset: number, val: number): void {
    arr[offset] = val & 0xff
    arr[offset + 1] = (val >>> 8) & 0xff
}

function writeU32(arr: Uint8Array, offset: number, val: number): void {
    arr[offset] = val & 0xff
    arr[offset + 1] = (val >>> 8) & 0xff
    arr[offset + 2] = (val >>> 16) & 0xff
    arr[offset + 3] = (val >>> 24) & 0xff
}

function buildZip(files: Array<{ name: string; content: string }>): Uint8Array {
    const encoder = new TextEncoder()
    const localParts: Uint8Array[] = []
    const centralParts: Uint8Array[] = []
    let offset = 0

    for (const file of files) {
        const nameBytes = encoder.encode(file.name)
        const dataBytes = encoder.encode(file.content)
        const crc = crc32(dataBytes)

        const localHeader = new Uint8Array(30 + nameBytes.length)
        writeU32(localHeader, 0, 0x04034b50) // local file header sig
        writeU16(localHeader, 4, 20) // version needed
        writeU16(localHeader, 6, 0x0800) // UTF-8 flag
        writeU16(localHeader, 8, 0) // STORE (no compression)
        writeU16(localHeader, 10, 0) // mod time
        writeU16(localHeader, 12, 0) // mod date
        writeU32(localHeader, 14, crc)
        writeU32(localHeader, 18, dataBytes.length)
        writeU32(localHeader, 22, dataBytes.length)
        writeU16(localHeader, 26, nameBytes.length)
        writeU16(localHeader, 28, 0) // extra length
        localHeader.set(nameBytes, 30)

        const centralHeader = new Uint8Array(46 + nameBytes.length)
        writeU32(centralHeader, 0, 0x02014b50) // central dir header sig
        writeU16(centralHeader, 4, 20) // version made by
        writeU16(centralHeader, 6, 20) // version needed
        writeU16(centralHeader, 8, 0x0800) // UTF-8 flag
        writeU16(centralHeader, 10, 0) // STORE
        writeU16(centralHeader, 12, 0)
        writeU16(centralHeader, 14, 0)
        writeU32(centralHeader, 16, crc)
        writeU32(centralHeader, 20, dataBytes.length)
        writeU32(centralHeader, 24, dataBytes.length)
        writeU16(centralHeader, 28, nameBytes.length)
        writeU16(centralHeader, 30, 0)
        writeU16(centralHeader, 32, 0)
        writeU16(centralHeader, 34, 0)
        writeU16(centralHeader, 36, 0)
        writeU32(centralHeader, 38, 0)
        writeU32(centralHeader, 42, offset)
        centralHeader.set(nameBytes, 46)

        localParts.push(localHeader, dataBytes)
        centralParts.push(centralHeader)
        offset += localHeader.length + dataBytes.length
    }

    const centralSize = centralParts.reduce((s, p) => s + p.length, 0)
    const eocd = new Uint8Array(22)
    writeU32(eocd, 0, 0x06054b50) // end of central dir sig
    writeU16(eocd, 4, 0)
    writeU16(eocd, 6, 0)
    writeU16(eocd, 8, files.length)
    writeU16(eocd, 10, files.length)
    writeU32(eocd, 12, centralSize)
    writeU32(eocd, 16, offset)
    writeU16(eocd, 20, 0)

    const totalLen = offset + centralSize + eocd.length
    const output = new Uint8Array(totalLen)
    let cursor = 0
    for (const part of localParts) {
        output.set(part, cursor)
        cursor += part.length
    }
    for (const part of centralParts) {
        output.set(part, cursor)
        cursor += part.length
    }
    output.set(eocd, cursor)
    return output
}

export function exportMessagesToXlsx(
    messages: IKafkaMessage[],
    topic: string,
    options?: ExportOptions
): number {
    const table = buildExportTable(messages, options)
    const contentTypesXml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
        `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
        `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
        `</Types>`

    const rootRelsXml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
        `</Relationships>`

    const workbookXml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ` +
        `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
        `<sheets><sheet name="Messages" sheetId="1" r:id="rId1"/></sheets>` +
        `</workbook>`

    const workbookRelsXml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
        `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        `</Relationships>`

    const stylesXml =
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
        `<fonts count="2">` +
        `<font><sz val="11"/><name val="Calibri"/></font>` +
        `<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>` +
        `</fonts>` +
        `<fills count="3">` +
        `<fill><patternFill patternType="none"/></fill>` +
        `<fill><patternFill patternType="gray125"/></fill>` +
        `<fill><patternFill patternType="solid"><fgColor rgb="FF0D7A47"/></patternFill></fill>` +
        `</fills>` +
        `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
        `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
        `<cellXfs count="2">` +
        `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
        `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
        `</cellXfs>` +
        `</styleSheet>`

    const worksheetXml = buildWorksheetXml(table)

    const zipBytes = buildZip([
        { name: '[Content_Types].xml', content: contentTypesXml },
        { name: '_rels/.rels', content: rootRelsXml },
        { name: 'xl/workbook.xml', content: workbookXml },
        { name: 'xl/_rels/workbook.xml.rels', content: workbookRelsXml },
        { name: 'xl/styles.xml', content: stylesXml },
        { name: 'xl/worksheets/sheet1.xml', content: worksheetXml }
    ])

    const blob = new Blob([zipBytes as BlobPart], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    })
    triggerDownload(blob, buildExportFilename(topic, 'xlsx'))
    return table.rows.length
}
