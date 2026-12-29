import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Settings } from '../src/settings'
import { Language } from '../src/language'

let directory: string
beforeEach(() => { directory = mkdtempSync(join(tmpdir(), 'cca-settings-')) })
afterEach(() => { rmSync(directory, { recursive: true, force: true }) })

test('defaults are available without creating a file or exposing mutable state', () => {
    const store = new Settings(directory, 'pt-BR')
    expect(store.get('foreground.picker.shortcut')).toBe('F11')
    expect(store.get('background.picker.shortcut')).toBe('F12')
    expect(store.get('copy.regularTemplate')).toContain('%1.4.11%')
    expect(store.get('position.x')).toBeUndefined()
    expect(store.get('localLang')).toBe('pt-BR')
    store.snapshot().lang = 'fr'
    expect(store.get('lang')).toBe('auto')
    expect(store.set('rounding', 1)).toBe(false)
    expect(readdirSync(directory)).toEqual([])
})

test('changes persist across launches and resets affect one preference only', () => {
    const store = new Settings(directory, 'de')
    for (const [key, value] of Object.entries({
        'position.x': -90, 'position.y': 0, 'copy.shortTemplate': '前景 %f.hex%\n%crr%',
        'foreground.format': 'hsva', 'background.format': 'name', 'foreground.sliders.open': true,
        'background.sliders.tab': 'hsl', 'foreground.picker.shortcut': 'F3', lang: 'pt-BR',
        colorScheme: 'force-dark', rounding: 2, alwaysOnTop: true,
    })) expect(store.set(key, value)).toBe(true)
    const next = new Settings(directory, 'fr')
    expect(next.snapshot()).toEqual({ ...store.snapshot(), localLang: 'fr' })
    next.reset('position.x')
    next.reset('foreground.picker.shortcut')
    expect(new Settings(directory, 'fr').snapshot()).toEqual({
        ...next.snapshot(), 'position.x': undefined, 'foreground.picker.shortcut': 'F11',
    })
    if (process.platform !== 'win32') expect(statSync(store.path).mode & 0o777).toBe(0o600)
    expect(readdirSync(directory)).toEqual(['settings.json'])
})

test('rejects invalid renderer data before mutating memory or disk', () => {
    const store = new Settings(directory)
    const before = store.snapshot()
    for (const [key, value] of [
        ['__proto__', true], ['constructor', 1], ['position.x', Infinity], ['lang', '../secret'],
        ['localLang', '../secret'], ['rounding', -1], ['rounding', 1.5], ['rounding', 4],
        ['picker', 0], ['background.format', 'rgba'], ['foreground.sliders.open', 'true'],
        ['background.sliders.tab', 'bad'], ['foreground.picker.shortcut', 'F13'],
        ['colorScheme', 'dark'], ['copy.shortTemplate', {}], ['copy.shortTemplate', 'x'.repeat(65537)],
    ] as const) expect(() => store.set(key, value)).toThrow()
    expect(() => store.get('toString')).toThrow()
    expect(() => store.reset('not.a.setting')).toThrow()
    expect(store.snapshot()).toEqual(before)
    expect(readdirSync(directory)).toEqual([])
})

test('invalid values fall back individually and preserve the original file at first save', () => {
    const raw = '{"__proto__":{},"alwaysOnTop":true,"foreground.format":"bad"}'
    writeFileSync(join(directory, 'settings.json'), raw)
    const store = new Settings(directory)
    expect(store.get('alwaysOnTop')).toBe(true)
    expect(store.get('foreground.format')).toBe('hex')
    expect(readdirSync(directory)).toEqual(['settings.json'])
    store.set('lang', 'zh-TW')
    store.set('rounding', 2)
    const backups = readdirSync(directory).filter(file => file.endsWith('.bak'))
    expect(backups).toHaveLength(1)
    expect(readFileSync(join(directory, backups[0]), 'utf8')).toBe(raw)
    expect(new Settings(directory).get('lang')).toBe('zh-TW')
})

test('truncated JSON recovers without silently replacing an external edit', () => {
    writeFileSync(join(directory, 'settings.json'), '{"lang":')
    const first = new Settings(directory)
    const stale = new Settings(directory)
    expect(first.get('lang')).toBe('auto')
    first.set('lang', 'nl')
    expect(() => stale.set('lang', 'de')).toThrow('changed on disk')
    expect(stale.get('lang')).toBe('auto')
    expect(new Settings(directory).get('lang')).toBe('nl')
})

test.skipIf(process.platform === 'win32')('does not follow settings file symlinks', () => {
    const target = join(directory, 'unrelated')
    writeFileSync(target, '{}')
    symlinkSync(target, join(directory, 'settings.json'))
    expect(() => new Settings(directory)).toThrow()
    expect(readFileSync(target, 'utf8')).toBe('{}')
})

test('all bundled locales are selectable and the system locale is refreshed for auto', () => {
    const store = new Settings(directory, 'fr-CA')
    const translations = join(import.meta.dir, '../../src/views/translations')
    for (const file of readdirSync(translations).filter(file => file.endsWith('.json'))) {
        const lang = file.slice(0, -5)
        store.set('lang', lang)
        expect(new Language(store.get('lang'), store.get('localLang')).lang).toBe(lang)
    }
    expect(() => store.set('lang', 'constructor')).toThrow()
    expect(() => store.set('lang', 'xx')).toThrow()
    store.reset('lang')
    expect(new Language(store.get('lang'), store.get('localLang')).lang).toBe('fr')
    const next = new Settings(directory, 'pt-BR')
    expect(new Language(next.get('lang'), next.get('localLang')).lang).toBe('pt-BR')
    expect(new Settings(directory, '../unsafe').get('localLang')).toBe('en')
})
