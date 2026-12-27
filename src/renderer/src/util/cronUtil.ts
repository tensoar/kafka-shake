/**
 * Zero-dependency Cron parser supporting standard 5-field
 * (min hour dom mon dow) and 6-field (sec min hour dom mon dow) expressions.
 * Supports: *, *\/n, single numbers, ranges (a-b), range steps (a-b/n), lists (a,b,c).
 */

interface ParsedField {
    values: Set<number>
    isWildcard: boolean
}

function parseField(field: string, min: number, max: number): ParsedField | null {
    const trimmed = field.trim()
    if (!trimmed) return null
    const values = new Set<number>()
    const isWildcard = trimmed === '*'

    const parts = trimmed.split(',')
    for (const part of parts) {
        const stepSplit = part.split('/')
        if (stepSplit.length > 2) return null
        const rangePart = stepSplit[0]
        const step = stepSplit[1] ? parseInt(stepSplit[1], 10) : 1
        if (Number.isNaN(step) || step <= 0) return null

        let start = min
        let end = max
        if (rangePart === '*') {
            start = min
            end = max
        } else if (rangePart.includes('-')) {
            const bounds = rangePart.split('-')
            if (bounds.length !== 2) return null
            start = parseInt(bounds[0], 10)
            end = parseInt(bounds[1], 10)
        } else {
            const single = parseInt(rangePart, 10)
            if (Number.isNaN(single)) return null
            start = single
            end = stepSplit[1] ? max : single
        }

        if (Number.isNaN(start) || Number.isNaN(end) || start < min || end > max || start > end) {
            return null
        }

        for (let v = start; v <= end; v += step) {
            values.add(v)
        }
    }

    return values.size > 0 ? { values, isWildcard } : null
}

interface ParsedCron {
    second: ParsedField
    minute: ParsedField
    hour: ParsedField
    dom: ParsedField
    month: ParsedField
    dow: ParsedField
}

export function parseCronExpression(expr: string): ParsedCron | null {
    const fields = expr.trim().split(/\s+/).filter(Boolean)
    if (fields.length === 5) {
        const minute = parseField(fields[0], 0, 59)
        const hour = parseField(fields[1], 0, 23)
        const dom = parseField(fields[2], 1, 31)
        const month = parseField(fields[3], 1, 12)
        const dowRaw = parseField(fields[4], 0, 7)
        if (!minute || !hour || !dom || !month || !dowRaw) return null
        // Normalize Sunday 7 -> 0
        if (dowRaw.values.has(7)) {
            dowRaw.values.delete(7)
            dowRaw.values.add(0)
        }
        return {
            second: { values: new Set([0]), isWildcard: false },
            minute,
            hour,
            dom,
            month,
            dow: dowRaw
        }
    }
    if (fields.length === 6) {
        const second = parseField(fields[0], 0, 59)
        const minute = parseField(fields[1], 0, 59)
        const hour = parseField(fields[2], 0, 23)
        const dom = parseField(fields[3], 1, 31)
        const month = parseField(fields[4], 1, 12)
        const dowRaw = parseField(fields[5], 0, 7)
        if (!second || !minute || !hour || !dom || !month || !dowRaw) return null
        if (dowRaw.values.has(7)) {
            dowRaw.values.delete(7)
            dowRaw.values.add(0)
        }
        return { second, minute, hour, dom, month, dow: dowRaw }
    }
    return null
}

export function validateCronExpression(expr: string): boolean {
    return parseCronExpression(expr) !== null
}

function matchesDay(date: Date, cron: ParsedCron): boolean {
    const domMatch = cron.dom.values.has(date.getDate())
    const dowMatch = cron.dow.values.has(date.getDay())
    if (cron.dom.isWildcard && cron.dow.isWildcard) return true
    if (cron.dom.isWildcard) return dowMatch
    if (cron.dow.isWildcard) return domMatch
    return domMatch || dowMatch
}

/**
 * Computes the next Date matching the cron expression strictly after `from`.
 * Returns null if invalid or no match within 1 year.
 */
export function getNextCronRun(expr: string, from: Date = new Date()): Date | null {
    const cron = parseCronExpression(expr)
    if (!cron) return null

    const candidate = new Date(from.getTime())
    candidate.setMilliseconds(0)
    candidate.setSeconds(candidate.getSeconds() + 1)

    const limit = from.getTime() + 366 * 24 * 60 * 60 * 1000

    while (candidate.getTime() <= limit) {
        if (!cron.month.values.has(candidate.getMonth() + 1)) {
            candidate.setMonth(candidate.getMonth() + 1, 1)
            candidate.setHours(0, 0, 0, 0)
            continue
        }
        if (!matchesDay(candidate, cron)) {
            candidate.setDate(candidate.getDate() + 1)
            candidate.setHours(0, 0, 0, 0)
            continue
        }
        if (!cron.hour.values.has(candidate.getHours())) {
            candidate.setHours(candidate.getHours() + 1, 0, 0, 0)
            continue
        }
        if (!cron.minute.values.has(candidate.getMinutes())) {
            candidate.setMinutes(candidate.getMinutes() + 1, 0, 0)
            continue
        }
        if (!cron.second.values.has(candidate.getSeconds())) {
            candidate.setSeconds(candidate.getSeconds() + 1, 0)
            continue
        }
        return candidate
    }
    return null
}
