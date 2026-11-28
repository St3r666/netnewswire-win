import { contextBridge, ipcRenderer } from 'electron'
import { IPC } from '@shared/ipc'
import type {
  AccountRecord,
  AccountStatsRow,
  AccountType,
  ActivityLogEntry,
  AppSettings,
  ArticleRecord,
  ArticleSortDirection,
  ArticleSortKey,
  AuxWindowKind,
  CurrentActivityEntry,
  DinosaurRow,
  DiscoveredFeed,
  ErrorLogEntry,
  ExtractedReaderArticle,
  FeedRecord,
  FolderRecord,
  GoogleDriveSyncConfig,
  GoogleDriveSyncStats,
  RemoteCredentials,
  RenderedArticlePayload,
  SidebarSelection,
  SidebarTreeData,
  ThemeInfo
} from '@shared/types'

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_ev: Electron.IpcRendererEvent, payload: T) => cb(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

export const nnwApi = {
  // Settings & System
  getSettings: (): Promise<AppSettings> => ipcRenderer.invoke(IPC.GET_SETTINGS),
  updateSettings: (patch: Partial<AppSettings>): Promise<AppSettings> =>
    ipcRenderer.invoke(IPC.UPDATE_SETTINGS, patch),
  listThemes: (): Promise<ThemeInfo[]> => ipcRenderer.invoke(IPC.GET_THEMES),
  installTheme: (): Promise<ThemeInfo | null> => ipcRenderer.invoke(IPC.INSTALL_THEME),
  openThemesFolder: (): Promise<string> => ipcRenderer.invoke(IPC.OPEN_THEMES_FOLDER),
  openDataFolder: (): Promise<string> => ipcRenderer.invoke(IPC.OPEN_DATA_FOLDER),
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke(IPC.OPEN_EXTERNAL, url),
  getSystemLocale: (): Promise<string> => ipcRenderer.invoke(IPC.GET_SYSTEM_LOCALE),
  getSystemTheme: (): Promise<'dark' | 'light'> => ipcRenderer.invoke(IPC.GET_SYSTEM_THEME),
  windowControl: (action: 'minimize' | 'maximize' | 'close' | 'isMaximized'): Promise<boolean> =>
    ipcRenderer.invoke(IPC.WINDOW_CONTROL, action),
  openAuxWindow: (kind: AuxWindowKind): Promise<void> => ipcRenderer.invoke(IPC.OPEN_AUX_WINDOW, kind),
  newMainWindow: (): Promise<void> => ipcRenderer.invoke(IPC.NEW_MAIN_WINDOW),
  openDevTools: (): Promise<void> => ipcRenderer.invoke(IPC.OPEN_DEVTOOLS),
  pickDirectory: (): Promise<string | null> => ipcRenderer.invoke(IPC.PICK_DIRECTORY),
  pickJsonFile: (): Promise<string | null> => ipcRenderer.invoke(IPC.PICK_JSON_FILE),

  // Accounts / Folders / Feeds
  getSidebarTree: (): Promise<SidebarTreeData> => ipcRenderer.invoke(IPC.GET_SIDEBAR_TREE),
  listAccounts: (): Promise<AccountRecord[]> => ipcRenderer.invoke(IPC.LIST_ACCOUNTS),
  createAccount: (input: {
    name?: string
    type: AccountType
    credentials?: RemoteCredentials
  }): Promise<AccountRecord> => ipcRenderer.invoke(IPC.CREATE_ACCOUNT, input),
  updateAccount: (
    id: string,
    patch: Partial<{ name: string; isActive: boolean; credentials: RemoteCredentials }>
  ): Promise<AccountRecord | undefined> => ipcRenderer.invoke(IPC.UPDATE_ACCOUNT, id, patch),
  deleteAccount: (id: string): Promise<void> => ipcRenderer.invoke(IPC.DELETE_ACCOUNT, id),
  syncAccount: (id: string): Promise<void> => ipcRenderer.invoke(IPC.SYNC_ACCOUNT, id),
  refreshAll: (): Promise<void> => ipcRenderer.invoke(IPC.REFRESH_ALL),
  refreshFeed: (feedId: string): Promise<number> => ipcRenderer.invoke(IPC.REFRESH_FEED, feedId),

  discoverFeeds: (url: string): Promise<DiscoveredFeed[]> => ipcRenderer.invoke(IPC.DISCOVER_FEEDS, url),
  addFeed: (input: {
    accountId: string
    url: string
    title?: string
    folderId?: string | null
  }): Promise<FeedRecord> => ipcRenderer.invoke(IPC.ADD_FEED, input),
  updateFeed: (
    feedId: string,
    patch: Partial<{
      editedName: string | null
      folderId: string | null
      alwaysShowReaderView: boolean
      notifyNewArticles: boolean
    }>
  ): Promise<FeedRecord | undefined> => ipcRenderer.invoke(IPC.UPDATE_FEED, feedId, patch),
  deleteFeed: (feedId: string): Promise<void> => ipcRenderer.invoke(IPC.DELETE_FEED, feedId),
  moveFeed: (feedId: string, targetAccountId: string, targetFolderId: string | null): Promise<void> =>
    ipcRenderer.invoke(IPC.MOVE_FEED, feedId, targetAccountId, targetFolderId),
  addFolder: (accountId: string, name: string): Promise<FolderRecord> =>
    ipcRenderer.invoke(IPC.ADD_FOLDER, accountId, name),
  renameFolder: (folderId: string, newName: string): Promise<void> =>
    ipcRenderer.invoke(IPC.RENAME_FOLDER, folderId, newName),
  deleteFolder: (folderId: string, deleteFeedsInside?: boolean): Promise<void> =>
    ipcRenderer.invoke(IPC.DELETE_FOLDER, folderId, deleteFeedsInside),
  importOpml: (accountId: string): Promise<{ foldersAdded: number; feedsAdded: number } | null> =>
    ipcRenderer.invoke(IPC.IMPORT_OPML, accountId),
  exportOpml: (accountId: string): Promise<boolean> => ipcRenderer.invoke(IPC.EXPORT_OPML, accountId),
  addAppNewsFeed: (): Promise<FeedRecord | null> => ipcRenderer.invoke(IPC.ADD_APP_NEWS_FEED),

  // Articles & Rendering
  fetchArticles: (params: {
    selection: SidebarSelection
    searchQuery?: string
    hideRead?: boolean
    sortKey: ArticleSortKey
    sortDirection: ArticleSortDirection
    groupByFeed: boolean
  }): Promise<ArticleRecord[]> => ipcRenderer.invoke(IPC.FETCH_ARTICLES, params),
  getArticle: (articleId: string): Promise<ArticleRecord | undefined> =>
    ipcRenderer.invoke(IPC.GET_ARTICLE, articleId),
  markArticlesRead: (articleIds: string[], read: boolean): Promise<void> =>
    ipcRenderer.invoke(IPC.MARK_ARTICLES_READ, articleIds, read),
  markArticlesStarred: (articleIds: string[], starred: boolean): Promise<void> =>
    ipcRenderer.invoke(IPC.MARK_ARTICLES_STARRED, articleIds, starred),
  markAllRead: (selection: SidebarSelection): Promise<void> =>
    ipcRenderer.invoke(IPC.MARK_ALL_READ, selection),
  renderArticle: (input: {
    articleId?: string | null
    emptyKind?: 'noSelection' | 'multipleSelection' | 'loading'
    extractedArticle?: ExtractedReaderArticle | null
  }): Promise<RenderedArticlePayload> => ipcRenderer.invoke(IPC.RENDER_ARTICLE, input),
  extractReader: (articleId: string): Promise<ExtractedReaderArticle> =>
    ipcRenderer.invoke(IPC.EXTRACT_READER, articleId),
  getArticleIcon: (url: string): Promise<string | null> => ipcRenderer.invoke(IPC.GET_ARTICLE_ICON, url),
  undo: (): Promise<boolean> => ipcRenderer.invoke(IPC.UNDO_LAST),
  redo: (): Promise<boolean> => ipcRenderer.invoke(IPC.REDO_LAST),

  // Inspector target sync
  publishInspectorTarget: (target: unknown): void => {
    ipcRenderer.send(IPC.EVT_INSPECTOR_TARGET, target)
  },

  // Google Drive
  importGoogleCredentials: (): Promise<{ clientId: string; clientSecret?: string } | null> =>
    ipcRenderer.invoke(IPC.GDRIVE_IMPORT_CREDENTIALS),
  authorizeGoogleDrive: (config: GoogleDriveSyncConfig): Promise<GoogleDriveSyncConfig> =>
    ipcRenderer.invoke(IPC.GDRIVE_AUTHORIZE, config),
  disconnectGoogleDrive: (accountId: string): Promise<AccountRecord | null> =>
    ipcRenderer.invoke(IPC.GDRIVE_DISCONNECT, accountId),
  scanGoogleDriveStats: (accountId: string): Promise<GoogleDriveSyncStats> =>
    ipcRenderer.invoke(IPC.GDRIVE_SCAN_STATS, accountId),
  cleanUpGoogleDrive: (accountId: string): Promise<GoogleDriveSyncStats> =>
    ipcRenderer.invoke(IPC.GDRIVE_CLEAN_UP, accountId),

  // Tools
  getDinosaurs: (months: number): Promise<DinosaurRow[]> => ipcRenderer.invoke(IPC.GET_DINOSAURS, months),
  deleteDinosaurFeeds: (feedIds: string[]): Promise<void> =>
    ipcRenderer.invoke(IPC.DELETE_DINOSAUR_FEEDS, feedIds),
  getAccountStats: (): Promise<AccountStatsRow[]> => ipcRenderer.invoke(IPC.GET_ACCOUNT_STATS),
  getActivityLog: (): Promise<ActivityLogEntry[]> => ipcRenderer.invoke(IPC.GET_ACTIVITY_LOG),
  clearActivityLog: (): Promise<void> => ipcRenderer.invoke(IPC.CLEAR_ACTIVITY_LOG),
  getCurrentActivity: (): Promise<CurrentActivityEntry[]> => ipcRenderer.invoke(IPC.GET_CURRENT_ACTIVITY),
  getErrorLog: (): Promise<ErrorLogEntry[]> => ipcRenderer.invoke(IPC.GET_ERROR_LOG),
  clearErrorLog: (): Promise<void> => ipcRenderer.invoke(IPC.CLEAR_ERROR_LOG),

  // Events
  onSettingsChanged: (cb: (s: AppSettings) => void) => subscribe<AppSettings>(IPC.EVT_SETTINGS_CHANGED, cb),
  onDataChanged: (cb: () => void) => subscribe<void>(IPC.EVT_DATA_CHANGED, cb),
  onActivityChanged: (cb: () => void) => subscribe<void>(IPC.EVT_ACTIVITY_CHANGED, cb),
  onMenuCommand: (cb: (e: { cmd: string; payload?: unknown }) => void) =>
    subscribe<{ cmd: string; payload?: unknown }>(IPC.EVT_MENU_COMMAND, cb),
  onSystemThemeChanged: (cb: (t: 'dark' | 'light') => void) =>
    subscribe<'dark' | 'light'>(IPC.EVT_SYSTEM_THEME_CHANGED, cb),
  onInspectorTarget: (cb: (target: unknown) => void) => subscribe<unknown>(IPC.EVT_INSPECTOR_TARGET, cb)
}

export type NNWApi = typeof nnwApi

contextBridge.exposeInMainWorld('nnw', nnwApi)
