import { DEFAULT_DARK_PRIMARY, DEFAULT_LIGHT_PRIMARY } from '@renderer/redux/slice/SettingsSlice'

interface RGB {
    r: number
    g: number
    b: number
}

export function hexToRgb(hex: string): RGB {
    const clean = hex.replace('#', '').trim()
    const normalized =
        clean.length === 3
            ? clean
                  .split('')
                  .map((c) => c + c)
                  .join('')
            : clean
    const num = parseInt(normalized, 16)
    if (Number.isNaN(num)) {
        return { r: 13, g: 122, b: 71 }
    }
    return {
        r: (num >> 16) & 255,
        g: (num >> 8) & 255,
        b: num & 255
    }
}

export function rgbToHex({ r, g, b }: RGB): string {
    const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

function getRelativeLuminance({ r, g, b }: RGB): number {
    const toLinear = (c: number) => {
        const s = c / 255
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
    }
    return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
}

function lighten({ r, g, b }: RGB, amount: number): RGB {
    return {
        r: r + (255 - r) * amount,
        g: g + (255 - g) * amount,
        b: b + (255 - b) * amount
    }
}

function darken({ r, g, b }: RGB, amount: number): RGB {
    return {
        r: r * (1 - amount),
        g: g * (1 - amount),
        b: b * (1 - amount)
    }
}

export interface AdaptiveBrandColors {
    primary: string
    soft: string
    border: string
    thumb: string
    thumbHover: string
    gradient: string
}

/**
 * Computes light/dark mode adaptive shades for any user-selected theme color
 * so text contrast, pills, borders, and scrollbars look polished in both modes.
 */
export function resolveAdaptiveBrand(primaryColor: string, isDark: boolean): AdaptiveBrandColors {
    const isDefault = !primaryColor
    const baseHex = isDefault
        ? isDark
            ? DEFAULT_DARK_PRIMARY
            : DEFAULT_LIGHT_PRIMARY
        : primaryColor
    let rgb = hexToRgb(baseHex)

    if (!isDefault) {
        const lum = getRelativeLuminance(rgb)
        if (isDark && lum < 0.2) {
            rgb = lighten(rgb, 0.28)
        } else if (!isDark && lum > 0.6) {
            rgb = darken(rgb, 0.28)
        }
    }

    const primary = rgbToHex(rgb)
    const endRgb = isDark ? lighten(rgb, 0.16) : lighten(rgb, 0.12)
    const endHex = rgbToHex(endRgb)

    return {
        primary,
        soft: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${isDark ? 0.16 : 0.1})`,
        border: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${isDark ? 0.4 : 0.3})`,
        thumb: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${isDark ? 0.32 : 0.25})`,
        thumbHover: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${isDark ? 0.55 : 0.48})`,
        gradient: `linear-gradient(135deg, ${primary} 0%, ${endHex} 100%)`
    }
}

export const PRESET_THEME_COLORS = [
    { key: 'emerald', color: '#0d7a47', labelEn: 'Emerald (Default)', labelZh: '翡翠绿（默认）' },
    { key: 'blue', color: '#1677ff', labelEn: 'Ocean Blue', labelZh: '晴空蓝' },
    { key: 'indigo', color: '#4f46e5', labelEn: 'Indigo', labelZh: '靛青紫' },
    { key: 'violet', color: '#7c3aed', labelEn: 'Violet', labelZh: '优雅紫' },
    { key: 'cyan', color: '#0891b2', labelEn: 'Cyan', labelZh: '青碧蓝' },
    { key: 'amber', color: '#d97706', labelEn: 'Amber', labelZh: '琥珀橙' },
    { key: 'rose', color: '#e11d48', labelEn: 'Rose', labelZh: '玫瑰红' }
]
