import fs from 'fs'
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } from 'electron'
import { resolveLocale } from '@shared/i18n'
import { IPC } from '@shared/ipc'
import type {
  AccountType,
  AppSettings,
  ArticleSortDirection,
  ArticleSortKey,
  AuxWindowKind,
  GoogleDriveSyncConfig,
  RemoteCredentials,
  SidebarSelection
} from '@shared/types'
import type { NNWDatabase } from './db/database'
import { discoverFeeds } from './parser/feed-finder'
import { extractReaderArticle } from './parser/readability'
import type { ArticleRenderer } from './rendering/article-renderer'
import type { ThemeManager } from './rendering/theme-manager'
import type { AccountManager } from './services/account-manager'
import type { ActivityService } from './services/activity-log'
import type { FaviconService } from './services/favicon-service'
import type { SettingsStore } from './services/settings-store'
import { authorizeGoogleDriveOAuth, parseGoogleCredentialsJson } from './sync/google-drive'
import type { WindowManager } from './windows'

export function registerIpcHandlers(deps: {
  db: NNWDatabase
  settings: SettingsStore
  accounts: AccountManager
  themes: ThemeManager
  renderer: ArticleRenderer
  favicons: FaviconService
  activity: ActivityService
  windows: WindowManager
  dataDir: string
  rebuildMenu: () => void
}): void {
  const { db, settings, accounts, themes, renderer, favicons, activity, windows, dataDir, rebuildMenu } = deps

  // Settings & System
  ipcMain.handle(IPC.GET_SETTINGS, () => settings.get())
  ipcMain.handle(IPC.UPDATE_SETTINGS, (_ev, patch: Partial<AppSettings>) => {
    const next = settings.update(patch)
    if (patch.colorPalette) {
      nativeTheme.themeSource = patch.colorPalette === 'automatic' ? 'system' : patch.colorPalette
    }
    rebuildMenu()
    windows.broadcast(IPC.EVT_SETTINGS_CHANGED, next)
    return next
  })

  ipcMain.handle(IPC.GET_THEMES, () => themes.listThemes())
  ipcMain.handle(IPC.INSTALL_THEME, async () => {
    const res = await dialog.showOpenDialog({
      properties: ['openDirectory'],
      title: 'Select .nnwtheme Folder'
    })
    if (res.canceled || res.filePaths.length === 0) return null
    const info = themes.installThemeFromFolder(res.filePaths[0])
    windows.broadcast(IPC.EVT_SETTINGS_CHANGED, settings.get())
    return info
  })
  ipcMain.handle(IPC.OPEN_THEMES_FOLDER, () => shell.openPath(themes.getUserThemesDir()))
  ipcMain.handle(IPC.OPEN_DATA_FOLDER, () => shell.openPath(dataDir))
  ipcMain.handle(IPC.OPEN_EXTERNAL, async (_ev, url: string) => {
    if (!url || !/^https?:\/\//i.test(url)) return
    await shell.openExternal(url)
  })
  ipcMain.handle(IPC.GET_SYSTEM_LOCALE, () => app.getLocale())
  ipcMain.handle(IPC.GET_SYSTEM_THEME, () => (nativeTheme.shouldUseDarkColors ? 'dark' : 'light'))

  ipcMain.handle(IPC.WINDOW_CONTROL, (ev, action: 'minimize' | 'maximize' | 'close' | 'isMaximized') => {
    const win = BrowserWindow.fromWebContents(ev.sender)
    if (!win) return false
    if (action === 'minimize') {
      win.minimize()
      return true
    }
    if (action === 'maximize') {
      if (win.isMaximized()) win.unmaximize()
      else win.maximize()
      return win.isMaximized()
    }
    if (action === 'close') {
      win.close()
      return true
    }
    return win.isMaximized()
  })

  ipcMain.handle(IPC.OPEN_AUX_WINDOW, (_ev, kind: AuxWindowKind) => {
    windows.openAuxWindow(kind)
  })
  ipcMain.handle(IPC.NEW_MAIN_WINDOW, () => {
    windows.createMainWindow()
  })
  ipcMain.handle(IPC.OPEN_DEVTOOLS, (ev) => {
    BrowserWindow.fromWebContents(ev.sender)?.webContents.toggleDevTools()
  })

  ipcMain.handle(IPC.PICK_DIRECTORY, async () => {
    const res = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] })
    return res.canceled ? null : res.filePaths[0] ?? null
  })
  ipcMain.handle(IPC.PICK_JSON_FILE, async () => {
    const res = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'JSON Files', extensions: ['json'] }]
    })
    return res.canceled ? null : res.filePaths[0] ?? null
  })

  // Accounts, Folders, Feeds
  ipcMain.handle(IPC.GET_SIDEBAR_TREE, () => db.getSidebarTree())
  ipcMain.handle(IPC.LIST_ACCOUNTS, () => db.listAccounts())
  ipcMain.handle(
    IPC.CREATE_ACCOUNT,
    (_ev, input: { name?: string; type: AccountType; credentials?: RemoteCredentials }) => accounts.createAccount(input)
  )
  ipcMain.handle(
    IPC.UPDATE_ACCOUNT,
    (
      _ev,
      id: string,
      patch: Partial<{ name: string; isActive: boolean; credentials: RemoteCredentials }>
    ) => {
      const updated = db.updateAccount(id, patch)
      windows.broadcast(IPC.EVT_DATA_CHANGED)
      return updated
    }
  )
  ipcMain.handle(IPC.DELETE_ACCOUNT, (_ev, id: string) => {
    db.deleteAccount(id)
    windows.broadcast(IPC.EVT_DATA_CHANGED)
  })
  ipcMain.handle(IPC.SYNC_ACCOUNT, (_ev, id: string) => accounts.refreshAccount(id))
  ipcMain.handle(IPC.REFRESH_ALL, () => accounts.refreshAll())
  ipcMain.handle(IPC.REFRESH_FEED, (_ev, feedId: string) => accounts.refreshSingleFeed(feedId, true))

  ipcMain.handle(IPC.DISCOVER_FEEDS, (_ev, url: string) => discoverFeeds(url))
  ipcMain.handle(
    IPC.ADD_FEED,
    (_ev, input: { accountId: string; url: string; title?: string; folderId?: string | null }) =>
      accounts.addFeed(input)
  )
  ipcMain.handle(
    IPC.UPDATE_FEED,
    (
      _ev,
      feedId: string,
      patch: Partial<{
        editedName: string | null
        folderId: string | null
        alwaysShowReaderView: boolean
        notifyNewArticles: boolean
      }>
    ) => {
      const updated = db.updateFeed(feedId, patch)
      windows.broadcast(IPC.EVT_DATA_CHANGED)
      return updated
    }
  )
  ipcMain.handle(IPC.DELETE_FEED, (_ev, feedId: string) => {
    db.deleteFeed(feedId)
    windows.broadcast(IPC.EVT_DATA_CHANGED)
  })
  ipcMain.handle(
    IPC.MOVE_FEED,
    (_ev, feedId: string, targetAccountId: string, targetFolderId: string | null) => {
      db.moveFeed(feedId, targetAccountId, targetFolderId)
      windows.broadcast(IPC.EVT_DATA_CHANGED)
    }
  )
  ipcMain.handle(IPC.ADD_FOLDER, (_ev, accountId: string, name: string) => {
    const f = db.createFolder(accountId, name)
    windows.broadcast(IPC.EVT_DATA_CHANGED)
    return f
  })
  ipcMain.handle(IPC.RENAME_FOLDER, (_ev, folderId: string, newName: string) => {
    db.renameFolder(folderId, newName)
    windows.broadcast(IPC.EVT_DATA_CHANGED)
  })
  ipcMain.handle(IPC.DELETE_FOLDER, (_ev, folderId: string, deleteFeedsInside = true) => {
    db.deleteFolder(folderId, deleteFeedsInside)
    windows.broadcast(IPC.EVT_DATA_CHANGED)
  })

  ipcMain.handle(IPC.IMPORT_OPML, async (_ev, accountId: string) => {
    const res = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'OPML Subscriptions', extensions: ['opml', 'xml'] }]
    })
    if (res.canceled || res.filePaths.length === 0) return null
    const xml = fs.readFileSync(res.filePaths[0], 'utf-8')
    const result = accounts.importOpmlXml(accountId, xml)
    void accounts.refreshAccount(accountId)
    return result
  })

  ipcMain.handle(IPC.EXPORT_OPML, async (_ev, accountId: string) => {
    const acc = db.getAccount(accountId)
    const defaultName = `NetNewsWire-${(acc?.name || 'Subscriptions').replace(/[^a-zA-Z0-9_-]+/g, '_')}.opml`
    const res = await dialog.showSaveDialog({
      defaultPath: defaultName,
      filters: [{ name: 'OPML File', extensions: ['opml'] }]
    })
    if (res.canceled || !res.filePath) return false
    const xml = accounts.exportOpmlXml(accountId)
    fs.writeFileSync(res.filePath, xml, 'utf-8')
    return true
  })

  ipcMain.handle(IPC.ADD_APP_NEWS_FEED, async () => {
    const firstAcc = db.listAccounts().find((a) => a.isActive)
    if (!firstAcc) return null
    return await accounts.addFeed({
      accountId: firstAcc.id,
      url: 'https://netnewswire.blog/feed.json',
      title: 'NetNewsWire Blog'
    })
  })

  // Articles & Rendering
  ipcMain.handle(
    IPC.FETCH_ARTICLES,
    (
      _ev,
      params: {
        selection: SidebarSelection
        searchQuery?: string
        hideRead?: boolean
        sortKey: ArticleSortKey
        sortDirection: ArticleSortDirection
        groupByFeed: boolean
      }
    ) => db.fetchArticles(params)
  )
  ipcMain.handle(IPC.GET_ARTICLE, (_ev, articleId: string) => db.getArticle(articleId))
  ipcMain.handle(IPC.MARK_ARTICLES_READ, (_ev, articleIds: string[], read: boolean) => {
    accounts.markArticlesRead(articleIds, read)
  })
  ipcMain.handle(IPC.MARK_ARTICLES_STARRED, (_ev, articleIds: string[], starred: boolean) => {
    accounts.markArticlesStarred(articleIds, starred)
  })
  ipcMain.handle(IPC.MARK_ALL_READ, (_ev, selection: SidebarSelection) => {
    accounts.markAllRead(selection)
  })

  ipcMain.handle(
    IPC.RENDER_ARTICLE,
    (
      _ev,
      input: {
        articleId?: string | null
        emptyKind?: 'noSelection' | 'multipleSelection' | 'loading'
        extractedArticle?: Awaited<ReturnType<typeof extractReaderArticle>> | null
      }
    ) => {
      const s = settings.get()
      const locale = resolveLocale(s.language, app.getLocale())
      const systemIsDark = nativeTheme.shouldUseDarkColors

      if (input.emptyKind || !input.articleId) {
        return renderer.renderEmptyState(input.emptyKind ?? 'noSelection', {
          themeName: s.currentThemeName,
          palette: s.colorPalette,
          systemIsDark,
          locale
        })
      }

      const article = db.getArticle(input.articleId)
      if (!article) {
        return renderer.renderEmptyState('noSelection', {
          themeName: s.currentThemeName,
          palette: s.colorPalette,
          systemIsDark,
          locale
        })
      }

      const acc = db.getAccount(article.accountId)
      const avatarSrc =
        favicons.getCachedDataUrl(article.authors[0]?.avatarUrl || article.feedIconUrl) ||
        (article.authors[0]?.avatarUrl || article.feedIconUrl || '')

      return renderer.renderArticle(article, {
        themeName: s.currentThemeName,
        articleTextSize: s.articleTextSize,
        palette: s.colorPalette,
        systemIsDark,
        locale,
        javascriptEnabled: s.articleContentJavascriptEnabled,
        avatarSrc,
        accountType: acc?.type,
        extractedArticle: input.extractedArticle ?? null
      })
    }
  )

  ipcMain.handle(IPC.EXTRACT_READER, async (_ev, articleId: string) => {
    const article = db.getArticle(articleId)
    const targetUrl = article?.externalUrl || article?.url
    if (!targetUrl) throw new Error('Article has no URL for Reader View.')
    return await extractReaderArticle(targetUrl)
  })

  ipcMain.handle(IPC.GET_ARTICLE_ICON, (_ev, url: string) => {
    return favicons.getCachedDataUrl(url)
  })

  ipcMain.handle(IPC.UNDO_LAST, () => accounts.undo())
  ipcMain.handle(IPC.REDO_LAST, () => accounts.redo())

  // Inspector target forwarding
  ipcMain.on(IPC.EVT_INSPECTOR_TARGET, (_ev, target: unknown) => {
    windows.broadcast(IPC.EVT_INSPECTOR_TARGET, target)
  })

  // Google Drive OAuth & Storage Stats
  ipcMain.handle(IPC.GDRIVE_IMPORT_CREDENTIALS, async () => {
    const res = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'Google OAuth Credentials (JSON)', extensions: ['json'] }]
    })
    if (res.canceled || res.filePaths.length === 0) return null
    const text = fs.readFileSync(res.filePaths[0], 'utf-8')
    return parseGoogleCredentialsJson(text)
  })

  ipcMain.handle(IPC.GDRIVE_AUTHORIZE, async (_ev, config: GoogleDriveSyncConfig) => {
    return await authorizeGoogleDriveOAuth(config, (url) => shell.openExternal(url))
  })

  ipcMain.handle(IPC.GDRIVE_DISCONNECT, (_ev, accountId: string) => {
    const acc = db.getAccount(accountId)
    if (!acc || !acc.credentials?.googleDrive) return null
    const next = db.updateAccount(accountId, {
      credentials: {
        ...acc.credentials,
        googleDrive: {
          ...acc.credentials.googleDrive,
          accessToken: undefined,
          refreshToken: undefined,
          tokenExpiry: undefined,
          userEmail: undefined
        }
      }
    })
    windows.broadcast(IPC.EVT_DATA_CHANGED)
    return next
  })

  ipcMain.handle(IPC.GDRIVE_SCAN_STATS, (_ev, accountId: string) => accounts.scanGoogleDriveStats(accountId))
  ipcMain.handle(IPC.GDRIVE_CLEAN_UP, (_ev, accountId: string) => accounts.cleanUpGoogleDrive(accountId))

  // Diagnostics & Tools
  ipcMain.handle(IPC.GET_DINOSAURS, (_ev, months: number) => db.getDinosaurs(months))
  ipcMain.handle(IPC.DELETE_DINOSAUR_FEEDS, (_ev, feedIds: string[]) => {
    for (const id of feedIds) db.deleteFeed(id)
    windows.broadcast(IPC.EVT_DATA_CHANGED)
  })
  ipcMain.handle(IPC.GET_ACCOUNT_STATS, () => db.getAccountStats())
  ipcMain.handle(IPC.GET_ACTIVITY_LOG, () => activity.getLog())
  ipcMain.handle(IPC.CLEAR_ACTIVITY_LOG, () => activity.clearLog())
  ipcMain.handle(IPC.GET_CURRENT_ACTIVITY, () => activity.getCurrent())
  ipcMain.handle(IPC.GET_ERROR_LOG, () => db.listErrors())
  ipcMain.handle(IPC.CLEAR_ERROR_LOG, () => {
    db.clearErrors()
    windows.broadcast(IPC.EVT_ACTIVITY_CHANGED)
  })
}
