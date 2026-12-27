import { IKafkaMessage } from '@shared/types'
import { DateTime } from 'luxon'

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

export function exportMessagesToCsv(messages: IKafkaMessage[], topic: string): void {
    const headers = ['Partition', 'Offset', 'Key', 'Value', 'Timestamp', 'TimestampMs']
    const rows = messages.map((m) => [
        escapeCsvCell(m.partition),
        escapeCsvCell(m.offset),
        escapeCsvCell(m.key || ''),
        escapeCsvCell(m.value || ''),
        escapeCsvCell(formatExportTime(m.timestamp)),
        escapeCsvCell(m.timestamp)
    ])
    const csvContent =
        '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    triggerDownload(blob, buildExportFilename(topic, 'csv'))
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

function buildWorksheetXml(messages: IKafkaMessage[]): string {
    const headers = ['Partition', 'Offset', 'Key', 'Value', 'Timestamp', 'TimestampMs']
    const headerCells = headers
        .map(
            (h, c) =>
                `<c r="${colLetter(c)}1" t="inlineStr" s="1"><is><t>${xmlEscape(h)}</t></is></c>`
        )
        .join('')

    const rowsXml: string[] = [`<row r="1">${headerCells}</row>`]

    for (let i = 0; i < messages.length; i++) {
        const m = messages[i]
        const r = i + 2
        const cells = [
            `<c r="A${r}" t="n"><v>${m.partition}</v></c>`,
            `<c r="B${r}" t="n"><v>${m.offset}</v></c>`,
            `<c r="C${r}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(m.key || '')}</t></is></c>`,
            `<c r="D${r}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(m.value || '')}</t></is></c>`,
            `<c r="E${r}" t="inlineStr"><is><t>${xmlEscape(formatExportTime(m.timestamp))}</t></is></c>`,
            `<c r="F${r}" t="n"><v>${m.timestamp}</v></c>`
        ].join('')
        rowsXml.push(`<row r="${r}">${cells}</row>`)
    }

    return (
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
        `<cols>` +
        `<col min="1" max="1" width="12" customWidth="1"/>` +
        `<col min="2" max="2" width="14" customWidth="1"/>` +
        `<col min="3" max="3" width="24" customWidth="1"/>` +
        `<col min="4" max="4" width="60" customWidth="1"/>` +
        `<col min="5" max="5" width="26" customWidth="1"/>` +
        `<col min="6" max="6" width="18" customWidth="1"/>` +
        `</cols>` +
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

export function exportMessagesToXlsx(messages: IKafkaMessage[], topic: string): void {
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

    const worksheetXml = buildWorksheetXml(messages)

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
}
