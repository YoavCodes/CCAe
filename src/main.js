const { ipcMain, app, crashReporter, clipboard } = require('electron')
const log = require('electron-log/main')
const path = require('node:path')
// Clear logs every launch
log.transports.file.getFile().clear()
// initialize the logger for any renderer process
log.initialize({ preload: true })
// Redirect all console.* to logger
Object.assign(console, log.functions)

console.log('logs', app.getPath('logs'))
app.setPath('crashDumps', path.join(app.getPath('logs'), 'crashes'))
crashReporter.start({ uploadToServer: false })

const Store = require('electron-store');
const { checkForUpdates, setUpdatesDisabled } = require('./update.js')
const CCAController = require('./CCAcontroller')
const { getColorFromPickerAddOn } = require('./picker')
const I18n = require('./i18n')
let browsers, controllers, mainController, setMenu, i18n

// Set application name for Windows 10+ notifications
if (process.platform === 'win32') app.setAppUserModelId(app.getName())

const schema = require('./schema')

const store = new Store({schema,
    migrations: {
        '3.2.0': store => {
            store.clear()
        },
        '3.3.0': store => {
            store.delete('main')
        },
        '3.5.0': store => {
            store.set('allowUpdates', true)
        },
    }
})

// Expose 'electron-store' to Renderer-process through 'ipcMain.handle'
ipcMain.handle('store',
  async (_event, methodSign, ...args) => {
    if (typeof (store)[methodSign] === 'function') {
      return (store)[methodSign](...args)
    }
    return (store)[methodSign]
  }
)

// Monitor store changes
store.onDidChange('rounding', () => {
    mainController.updateContrastRatio()
})
store.onDidChange('lang', async (newValue) => {
    const localLang = await store.get('localLang')
    i18n = new I18n(newValue, localLang)
    setMenu(i18n)
    mainController.sendEventToAll('langChanged')
    mainController.updateLanguage()
});
store.onDidChange('colorScheme',(newValue)=> {
    mainController.sendEventToAll("colorSchemeChanged",newValue);
})
store.onDidChange('foreground.format', ()=>{
    mainController.updateColor('foreground')
})
store.onDidChange('background.format', ()=>{
    mainController.updateColor('background')
})
store.onDidChange('foreground.picker.shortcut', (newValue) => {
    mainController.sendEventToAll('configChanged', 'foreground.picker.shortcut', newValue)
})
store.onDidChange('background.picker.shortcut', (newValue) => {
    mainController.sendEventToAll('configChanged', 'background.picker.shortcut', newValue)
})
if (store.get('allowUpdates') === true) {
    // If the CheckForUpdates preference changes, we trigger (or not) the check
    store.onDidChange('checkForUpdates', (newValue) => {
        if (newValue === true) {
            checkForUpdates()
                .then((newVersion) => {
                    mainController.sendEventToAll('newVersion', newVersion)
                })
        }
    })
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.on('ready', async () => {
//    const { screen } = require('electron')
//    const displays = screen.getAllDisplays()
//    console.log(displays)
    const localLang = app.getLocale()
    store.set('localLang', localLang)
    console.log(store.path)
    console.log(store.store)

    const lang = await store.get('lang')
    i18n = new I18n(lang, localLang)

    browsers = require('./browsers')(__dirname, store)
    controllers = require('./controllers')(browsers, store)
    mainController = new CCAController(sendEventToAll, store, {
        ipcMain, clipboard, getColorFromPickerAddOn,
        createI18n: (lang, localLang) => new I18n(lang, localLang),
    })
    await mainController.ready
    setMenu = require('./menu.js')(browsers, mainController, store).setMenu

    browsers.main.init()

    setMenu(i18n)

    // Initiate Update checking if required and allowed
    if (store.get('allowUpdates') === true) {
        if (store.get('checkForUpdates') === true) {
            checkForUpdates()
                .then((newVersion) => {
                    mainController.sendEventToAll('newVersion', newVersion)
                })
        }
    }
})

// Quit when all windows are closed.
app.on('window-all-closed', () => {
    // On macOS it is common for applications and their menu bar
    // to stay active until the user quits explicitly with Cmd + Q
    if (process.platform !== 'darwin') {
        app.quit()
    }
})

app.on('quit', () => {

})

function sendEventToAll(event, ...params) {
    Object.keys(controllers).map(function(key, index) {
        controllers[key].sendEvent(event, ...params)
    })
}
