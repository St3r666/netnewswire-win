import path from 'path'
import { app, BrowserWindow, Menu, nativeTheme, protocol, shell } from 'electron'
import { IPC } from '@shared/ipc'
import { NNWDatabase } from './db/database'
import { registerIpcHandlers } from './ipc-handlers'
import { buildAppMenu } from './menu'
import { ArticleRenderer } from './rendering/article-renderer'
import { ThemeManager } from './rendering/theme-manager'
import { AccountManager } from './services/account-manager'
import { ActivityService } from './services/activity-log'
import { FaviconService } from './services/favicon-service'
import { SettingsStore } from './services/settings-store'
import { WindowManager } from './windows'

function resolveResourcesDir(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'resources')
  }
  return path.join(app.getAppPath(), 'resources')
}

let dbInstance: NNWDatabase | null = null
let accountManagerInstance: AccountManager | null = null

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
}

app.whenReady().then(async () => {
  const resourcesDir = resolveResourcesDir()
  const dataDir = path.join(app.getPath('userData'), 'NetNewsWireData')
  const dbPath = path.join(dataDir, 'NetNewsWire.sqlite3')
  const userThemesDir = path.join(dataDir, 'Themes')
  const imageCacheDir = path.join(dataDir, 'ImageCache')

  const settings = new SettingsStore(dataDir)
  const initialPalette = settings.get().colorPalette
  nativeTheme.themeSource = initialPalette === 'automatic' ? 'system' : initialPalette

  const db = await NNWDatabase.open(dbPath)
  dbInstance = db

  const activity = new ActivityService()
  const favicons = new FaviconService(imageCacheDir)
  const themes = new ThemeManager(resourcesDir, userThemesDir)
  const articleRenderer = new ArticleRenderer(themes)

  const iconPath = path.join(resourcesDir, 'icon.ico')
  const preloadPath = path.join(__dirname, '../preload/index.js')
  const windows = new WindowManager(iconPath, preloadPath)

  const accounts = new AccountManager({
    db,
    settings,
    activity,
    favicons,
    resourcesDir,
    onDataChanged: () => windows.broadcast(IPC.EVT_DATA_CHANGED)
  })
  accountManagerInstance = accounts

  activity.onChange(() => windows.broadcast(IPC.EVT_ACTIVITY_CHANGED))

  // Custom protocol to serve cached favicons cleanly inside renderer & article iframe
  protocol.handle('nnw-icon', async (request) => {
    try {
      const encoded = request.url.replace(/^nnw-icon:\/\/icon\?url=/i, '')
      const targetUrl = decodeURIComponent(encoded)
      const cached = await favicons.downloadToCache(targetUrl)
      if (cached) {
        const fs = await import('fs')
        const buf = fs.readFileSync(cached)
        const ext = path.extname(cached).toLowerCase()
        const mime =
          ext === '.svg'
            ? 'image/svg+xml'
            : ext === '.ico'
              ? 'image/x-icon'
              : ext === '.jpg'
                ? 'image/jpeg'
                : ext === '.webp'
                  ? 'image/webp'
                  : 'image/png'
        return new Response(buf, { headers: { 'Content-Type': mime } })
      }
    } catch {
      // fall through
    }
    return new Response(null, { status: 404 })
  })

  const rebuildMenu = () => {
    const menu = buildAppMenu({
      getSettings: () => settings.get(),
      updateSettings: (patch) => {
        const next = settings.update(patch)
        if (patch.colorPalette) {
          nativeTheme.themeSource = patch.colorPalette === 'automatic' ? 'system' : patch.colorPalette
        }
        rebuildMenu()
        windows.broadcast(IPC.EVT_SETTINGS_CHANGED, next)
      },
      sendCommand: (cmd, payload) => windows.sendToMain(IPC.EVT_MENU_COMMAND, { cmd, payload }),
      openAuxWindow: (kind) => windows.openAuxWindow(kind),
      newMainWindow: () => windows.createMainWindow(),
      refreshAll: () => void accounts.refreshAll(),
      openDataFolder: () => void shell.openPath(dataDir),
      addAppNewsFeed: () => {
        const firstAcc = db.listAccounts().find((a) => a.isActive)
        if (firstAcc) {
          void accounts.addFeed({
            accountId: firstAcc.id,
            url: 'https://netnewswire.blog/feed.json',
            title: 'NetNewsWire Blog'
          })
        }
      },
      getFocusedWindow: () => BrowserWindow.getFocusedWindow()
    })
    Menu.setApplicationMenu(menu)
  }

  registerIpcHandlers({
    db,
    settings,
    accounts,
    themes,
    renderer: articleRenderer,
    favicons,
    activity,
    windows,
    dataDir,
    rebuildMenu
  })

  rebuildMenu()

  nativeTheme.on('updated', () => {
    windows.broadcast(IPC.EVT_SYSTEM_THEME_CHANGED, nativeTheme.shouldUseDarkColors ? 'dark' : 'light')
  })

  const isFirstRun = accounts.ensureInitialAccount(app.getLocale())
  accounts.rescheduleAutoRefresh()

  windows.createMainWindow()

  app.on('second-instance', () => {
    const primary = windows.getPrimaryMainWindow()
    if (primary) {
      if (primary.isMinimized()) primary.restore()
      primary.focus()
    }
  })

  if (!settings.get().suppressSyncOnLaunch && (isFirstRun || db.listFeeds().length > 0)) {
    setTimeout(() => {
      void accounts.refreshAll()
    }, 1200)
  }

  app.on('activate', () => {
    if (!windows.hasMainWindows()) {
      windows.createMainWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  accountManagerInstance?.stop()
  dbInstance?.close()
})
