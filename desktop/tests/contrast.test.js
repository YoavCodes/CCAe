import { expect, test } from 'bun:test'
import CCAController from '../../src/CCAcontroller.js'
import schema from '../../src/schema.js'
import en from '../../src/views/translations/en.json'
import { createI18n } from '../src/language.ts'

// Use the controller's public message interface. No display, clipboard or user
// settings are needed for these tests.
async function createApp(host = {}) {
    const settings = {
        lang: 'auto', localLang: 'en', picker: 1, rounding: 1,
        'foreground.format': 'hex', 'background.format': 'hex',
        'copy.regularTemplate': schema.copy.properties.regularTemplate.default,
        'copy.shortTemplate': schema.copy.properties.shortTemplate.default,
    }
    const events = []
    const writes = []
    const messages = new Map()
    const requests = new Map()
    const controller = new CCAController(
        (...args) => events.push(args),
        { get: key => settings[key] },
        {
            ipcMain: {
                on: (name, callback) => messages.set(name, callback),
                handle: (name, callback) => requests.set(name, callback),
            },
            createI18n,
            clipboard: { writeText: text => writes.push(text) },
            ...host,
        }
    )
    await controller.ready
    const send = (name, ...args) => messages.get(name)(null, ...args)
    await send('init-app')
    return {
        controller, settings, events, writes, send,
        color: (section = 'foreground') => requests.get('getColorObject')(null, section),
        ratio: () => requests.get('getContrastRatioObject')(null),
    }
}

test('initializes black on white and supplies a complete result for a newly opened simulation window', async () => {
    const { events, ratio } = await createApp()
    const colors = events.filter(([name]) => name === 'colorChanged')
    expect(colors.map(([, section, color]) => [section, color.string])).toEqual([
        ['foreground', '#000000'], ['background', '#FFFFFF'],
    ])
    const initial = events.find(([name]) => name === 'contrastRatioChanged')[1]
    expect(initial).toMatchObject({ raw: 21, levelAA: 'regular', levelAAA: 'regular' })
    expect(await ratio()).toEqual(initial)
})

test('WCAG decisions use the underlying contrast even when the display rounds to a threshold', async () => {
    const { send, ratio } = await createApp()
    for (const [color, raw, rounded, levelAA, levelAAA] of [
        ['#595959', 7.005, 7, 'regular', 'regular'],
        ['#5A5A5A', 6.897, 6.9, 'regular', 'large'],
        ['#767676', 4.542, 4.5, 'regular', 'large'],
        ['#777777', 4.478, 4.5, 'large', 'fail'],
        ['#949494', 3.033, 3, 'large', 'fail'],
        ['#959595', 2.995, 3, 'fail', 'fail'],
        ['white', 1, 1, 'fail', 'fail'],
    ]) {
        send('changeFromString', 'foreground', color)
        expect(await ratio()).toMatchObject({ raw, rounded, levelAA, levelAAA })
    }
})

test('alpha is recomposited after background edits and flattened when switching colors', async () => {
    const { send, color, ratio, settings } = await createApp()
    send('changeFromString', 'foreground', 'rgba(255, 0, 0, 0.5)')
    expect(await color()).toMatchObject({ string: '#FF8080', alpha: 0.5 })
    expect((await ratio()).raw).toBe(2.427)
    send('changeFromString', 'background', '#000')
    expect((await color()).string).toBe('#800000')
    settings['foreground.format'] = 'rgba'
    expect((await color()).string).toBe('rgba(255, 0, 0, 0.5)')
    const before = await ratio()
    send('switchColors')
    expect((await color()).alpha).toBe(1)
    expect((await color('background')).string).toBe('#800000')
    expect((await ratio()).raw).toBe(before.raw)
})

test('linked RGB sliders preserve distances at both ends of the range', async () => {
    const { send, color } = await createApp()
    send('changeFromString', 'foreground', 'rgb(20, 30, 70)')
    send('changeFromRGBComponent', 'foreground', 'green', '255', true)
    expect(await color()).toMatchObject({ red: 205, green: 215, blue: 255 })
    send('changeFromRGBComponent', 'foreground', 'blue', '-1', true)
    expect(await color()).toMatchObject({ red: 0, green: 10, blue: 50 })
    send('changeFromRGBComponent', 'foreground', 'red', '300')
    expect(await color()).toMatchObject({ red: 255, green: 10, blue: 50 })
})

test('HSL and HSV sliders update the same color and preserve alpha', async () => {
    const { send, color } = await createApp()
    send('changeFromString', 'foreground', 'hsl(120, 100%, 50%)')
    expect((await color()).string).toBe('#00FF00')
    send('changeFromHSLComponent', 'foreground', 'hue', '240')
    expect((await color()).string).toBe('#0000FF')
    send('changeFromHSLComponent', 'foreground', 'alpha', '0.25')
    send('changeFromHSVComponent', 'foreground', 'value', '40')
    expect(await color()).toMatchObject({ hue: 240, value: 40, blue: 102, alpha: 0.25 })
    send('changeFromHSVComponent', 'foreground', 'alpha', '2')
    expect((await color()).string).toBe('#000066')
})

test('each color blindness simulation returns its own preview and ratio', async () => {
    const { send, color, ratio } = await createApp()
    send('changeFromString', 'foreground', 'red')
    const preview = await color()
    const result = await ratio()
    for (const [key, rgb, expectedRatio] of [
        ['achromatopsia', '54, 54, 54', 12],
        ['achromatomaly', '127, 35, 35', 9.7],
        ['protanopia', '143, 126, 30', 4],
        ['protanomaly', '184, 81, 19', 5],
        ['deuteranopia', '161, 120, 0', 4.1],
        ['deuteranomaly', '195, 76, 0', 4.8],
        ['tritanopia', '253, 23, 0', 4],
        ['tritanomaly', '254, 15, 0', 4],
    ]) {
        expect(preview[key]).toBe('rgb(' + rgb + ')')
        expect(result[key]).toBe(expectedRatio)
    }
})

test('copy uses the active template, language, precision and WCAG verdicts', async () => {
    const { controller, settings, send, writes } = await createApp()
    send('changeFromString', 'foreground', '#777')
    await controller.copyShortResults()
    expect(writes[0]).toBe('Foreground: #777777\nBackground: #FFFFFF\nContrast ratio: 4.478:1')
    await controller.copyRegularResults()
    expect(writes[1]).toContain(en.CopyPaste.level_1_4_3_pass_large)
    expect(writes[1]).toContain(en.CopyPaste.level_1_4_6_fail)
    expect(writes[1]).toContain(en.CopyPaste.level_1_4_11_pass)
    settings.lang = 'fr'
    settings.rounding = 2
    settings['copy.shortTemplate'] = '%i18n.f% %f.hex%, %i18n.cr% %crr%:1 (%cr%:1)'
    await controller.updateLanguage()
    await controller.copyShortResults()
    expect(writes[2]).toBe('Premier plan #777777, Ratio de contraste 4,48:1 (4.478:1)')
})

test('automatic regional languages fall back to the base language or English', async () => {
    const { controller, settings, writes } = await createApp()
    settings.localLang = 'fr-CA'
    await controller.updateLanguage()
    await controller.copyShortResults()
    expect(writes[0]).toContain('Arrière-plan: #FFFFFF')
    settings.localLang = 'xx-YY'
    await controller.updateLanguage()
    await controller.copyShortResults()
    expect(writes[1]).toContain('Background: #FFFFFF')
})

test('the injected picker works with the default preference and ignores cancellation', async () => {
    const picks = ['#38A16C', undefined]
    const { send, color, events } = await createApp({
        forceNativePicker: true, getColorFromPickerAddOn: async () => picks.shift(),
    })
    await send('getColorFromPicker', 'foreground')
    expect((await color()).string).toBe('#38A16C')
    await send('getColorFromPicker', 'foreground')
    expect((await color()).string).toBe('#38A16C')
    expect(events.filter(([name]) => name === 'pickerToggled').map(event => event[2]))
        .toEqual([true, false, true, false])
    expect(events.some(([name]) => name === 'showPicker')).toBe(false)
})

test('the Electron picker still delegates to its renderer and accepts the result', async () => {
    const { send, color, events } = await createApp()
    await send('getColorFromPicker', 'background')
    expect(events.at(-1)).toEqual(['showPicker', 'background'])
    send('colorFromPicker', 'background', '#AABBCC')
    expect((await color('background')).string).toBe('#AABBCC')
})
