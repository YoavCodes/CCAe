import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import schema from '../../src/schema.js'
import { isLanguage } from './language'

const fg = schema.foreground.properties
const bg = schema.background.properties
// Keep the renderer's dotted keys as literals. There is no object traversal over IPC.
const defaults = {
    'position.x': undefined as number | undefined,
    'position.y': undefined as number | undefined,
    allowUpdates: schema.allowUpdates.default,
    checkForUpdates: schema.checkForUpdates.default,
    rounding: schema.rounding.default,
    alwaysOnTop: schema.alwaysOnTop.default,
    lang: schema.lang.default,
    localLang: schema.localLang.default,
    colorScheme: schema.colorScheme.default,
    picker: schema.picker.default,
    'copy.regularTemplate': schema.copy.properties.regularTemplate.default,
    'copy.shortTemplate': schema.copy.properties.shortTemplate.default,
    'foreground.format': fg.format.default,
    'background.format': bg.format.default,
    'foreground.picker.shortcut': fg.picker.properties.shortcut.default,
    'background.picker.shortcut': bg.picker.properties.shortcut.default,
    'foreground.sliders.open': fg.sliders.properties.open.default,
    'background.sliders.open': bg.sliders.properties.open.default,
    'foreground.sliders.tab': fg.sliders.properties.tab.default,
    'background.sliders.tab': bg.sliders.properties.tab.default,
}

type Values = typeof defaults
type Key = keyof Values
const isKey = (key: string): key is Key => typeof key === 'string' && Object.hasOwn(defaults, key)

function valid(key: Key, value: unknown) {
    if (typeof value === 'number' && Number.isSafeInteger(value)) {
        switch (key) {
            case 'position.x':
            case 'position.y': return value >= -2147483648 && value <= 2147483647
            case 'rounding': return value >= schema.rounding.minimum && value <= schema.rounding.maximum
            case 'picker': return value === 1 || value === 2
        }
    }
    if (typeof value === 'boolean') return typeof defaults[key] === 'boolean'
    if (typeof value !== 'string') return false
    switch (key) {
        case 'foreground.format': return /^(hex|rgb|hsl|hsv)a?$/.test(value) || value === 'name'
        case 'background.format': return ['hex', 'rgb', 'hsl', 'hsv', 'name'].includes(value)
        case 'foreground.sliders.tab':
        case 'background.sliders.tab': return ['rgb', 'hsl', 'hsv'].includes(value)
        case 'foreground.picker.shortcut':
        case 'background.picker.shortcut': return /^F([1-9]|1[0-2])$/.test(value)
        case 'colorScheme': return ['force-light', 'force-dark', 'system'].includes(value)
        case 'lang': return value === 'auto' || isLanguage(value)
        case 'localLang': return /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(value) && value.length <= 64
        case 'copy.regularTemplate':
        case 'copy.shortTemplate': return value.length <= 65536
        default: return false
    }
}

function readProfile(file: string) {
    const stat = lstatSync(file, { throwIfNoEntry: false })
    if (!stat) return undefined
    if (!stat.isFile() || stat.size > 1024 * 1024) throw new Error('Invalid settings file')
    return readFileSync(file)
}

export class Settings {
    readonly path: string
    private values = { ...defaults }
    private original?: Buffer
    private needsBackup = false

    constructor(directory: string, locale = Intl.DateTimeFormat().resolvedOptions().locale) {
        mkdirSync(directory, { mode: 0o700, recursive: true })
        if (!lstatSync(directory).isDirectory()) throw new Error('Invalid profile directory')
        this.path = join(directory, 'settings.json')
        this.original = readProfile(this.path)
        if (this.original !== undefined) {
            let data: unknown
            try { data = JSON.parse(this.original.toString('utf8')) } catch { this.needsBackup = true }
            if (!data || typeof data !== 'object' || Array.isArray(data)) {
                this.needsBackup = true
            } else {
                for (const [key, value] of Object.entries(data)) {
                    if (isKey(key) && valid(key, value)) Object.assign(this.values, { [key]: value })
                    else this.needsBackup = true
                }
            }
        }
        // Resolve the current OS language on each launch, even with an existing profile.
        this.values.localLang = valid('localLang', locale) ? locale : defaults.localLang
    }

    snapshot() { return { ...this.values } }

    get<K extends Key>(key: K): Values[K]
    get(key: string): Values[Key]
    get(key: string) {
        if (!isKey(key)) throw new TypeError('Unknown setting')
        return this.values[key]
    }

    set(key: string, value: unknown) {
        if (!isKey(key) || !valid(key, value)) throw new TypeError('Invalid setting')
        return this.save(key, value)
    }

    reset(key: string) {
        if (!isKey(key)) throw new TypeError('Unknown setting')
        return this.save(key, defaults[key])
    }

    private save(key: Key, value: unknown) {
        if (this.values[key] === value) return false
        const next = { ...this.values, [key]: value }
        const data = Buffer.from(JSON.stringify(next, null, 2) + '\n')
        const current = readProfile(this.path)
        if (current ? !this.original?.equals(current) : this.original !== undefined) {
            throw new Error('Settings changed on disk. Reopen the application before saving.')
        }
        // Preserve any unreadable or newer data before replacing the file for the first time.
        if (this.needsBackup && this.original !== undefined) {
            writeFileSync(this.path + '.' + randomUUID() + '.bak', this.original, { flag: 'wx', mode: 0o600 })
            this.needsBackup = false
        }
        const temporary = this.path + '.' + randomUUID() + '.tmp'
        try {
            writeFileSync(temporary, data, { flag: 'wx', mode: 0o600 })
            renameSync(temporary, this.path)
        } finally {
            rmSync(temporary, { force: true })
        }
        this.original = data
        this.values = next
        return true
    }
}
