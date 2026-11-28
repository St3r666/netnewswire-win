export type AccountType =
  | 'onMyPC'
  | 'googleDrive'
  | 'feedbin'
  | 'feedly'
  | 'freshRSS'
  | 'inoreader'
  | 'bazQux'
  | 'theOldReader'
  | 'miniflux'
  | 'newsBlur'

export type SmartFeedId = 'today' | 'unread' | 'starred' | 'search'

export type ColorPalette = 'automatic' | 'light' | 'dark'
export type UnreadCountDisplay = 'count' | 'dot' | 'hidden'
export type SidebarTextSize = 'system' | 'small' | 'medium' | 'large' | 'extraLarge' | 'extraExtraLarge'
export type TimelineTextSize = 'small' | 'medium' | 'large' | 'extraLarge' | 'extraExtraLarge'
export type TimelineFeedIconsDisplay = 'automatic' | 'always' | 'never'
export type TimelineThumbnailsDisplay = 'none' | 'small' | 'large'
export type IconSize = 'small' | 'medium' | 'large'
export type ArticleTextSize = 'small' | 'medium' | 'large' | 'xlarge' | 'xxlarge'
export type StatusBarCountMode = 'unreadCount' | 'foldersAndFeeds' | 'lastRefresh'
export type ArticleSortKey = 'date' | 'feed' | 'title' | 'unread' | 'starred'
export type ArticleSortDirection = 'descending' | 'ascending'
export type RefreshIntervalMinutes = 0 | 30 | 60 | 120 | 240 | 480
export type AppLanguage = 'system' | 'zh-CN' | 'en'
export type GoogleDriveSyncMode = 'oauth' | 'localFolder'

export interface GoogleDriveSyncConfig {
  mode: GoogleDriveSyncMode
  clientId?: string
  clientSecret?: string
  accessToken?: string
  refreshToken?: string
  tokenExpiry?: number
  userEmail?: string
  driveFolderId?: string
  useAppDataFolder?: boolean
  localSyncFolderPath?: string
  syncArticleContentForUnread?: boolean
  lastSyncedAt?: number
}

export interface RemoteCredentials {
  username?: string
  password?: string
  apiUrl?: string
  apiKey?: string
  accessToken?: string
  refreshToken?: string
  googleDrive?: GoogleDriveSyncConfig
}

export interface AccountRecord {
  id: string
  name: string
  type: AccountType
  isActive: boolean
  credentials?: RemoteCredentials
  lastRefreshAt?: number | null
  createdAt: number
}

export interface FolderRecord {
  id: string
  accountId: string
  name: string
  externalId?: string | null
  sortOrder: number
}

export interface FeedRecord {
  id: string
  accountId: string
  folderId?: string | null
  url: string
  title: string
  editedName?: string | null
  homePageUrl?: string | null
  iconUrl?: string | null
  faviconUrl?: string | null
  etag?: string | null
  lastModified?: string | null
  contentHash?: string | null
  lastResponseCode?: number | null
  lastRefreshAt?: number | null
  alwaysShowReaderView: boolean
  notifyNewArticles: boolean
  sortOrder: number
  unreadCount?: number
}

export interface AuthorRecord {
  name?: string
  url?: string
  avatarUrl?: string
  emailAddress?: string
}

export interface AttachmentRecord {
  url: string
  mimeType?: string
  title?: string
  sizeInBytes?: number
  durationInSeconds?: number
  width?: number
  height?: number
  medium?: 'audio' | 'video' | 'image' | 'document' | 'executable'
}

export interface ArticleRecord {
  articleId: string
  accountId: string
  feedId: string
  uniqueId: string
  title?: string | null
  contentHtml?: string | null
  contentText?: string | null
  markdown?: string | null
  url?: string | null
  externalUrl?: string | null
  summary?: string | null
  imageUrl?: string | null
  bannerImageUrl?: string | null
  thumbnailUrl?: string | null
  datePublished?: number | null
  dateModified?: number | null
  dateArrived: number
  read: boolean
  starred: boolean
  authors: AuthorRecord[]
  attachments: AttachmentRecord[]
  // Enriched join fields
  feedName?: string
  feedUrl?: string
  feedHomePageUrl?: string | null
  feedIconUrl?: string | null
  feedAlwaysShowReaderView?: boolean
}

export type SidebarSelection =
  | { kind: 'smart'; smartId: SmartFeedId }
  | { kind: 'account'; accountId: string }
  | { kind: 'folder'; accountId: string; folderId: string }
  | { kind: 'feed'; accountId: string; feedId: string }

export interface SidebarTreeData {
  smartCounts: {
    today: number
    unread: number
    starred: number
  }
  accounts: Array<{
    account: AccountRecord
    unreadCount: number
    folders: Array<{
      folder: FolderRecord
      unreadCount: number
      feeds: FeedRecord[]
    }>
    topLevelFeeds: FeedRecord[]
  }>
}

export interface ThemeInfo {
  name: string
  identifier: string
  creatorName: string
  creatorHomePage: string
  version: number
  isBuiltin: boolean
  dirPath?: string
}

export interface AppSettings {
  language: AppLanguage
  colorPalette: ColorPalette
  unreadCountDisplay: UnreadCountDisplay
  refreshIntervalMinutes: RefreshIntervalMinutes
  openInBrowserInBackground: boolean
  defaultBrowserPath: string
  showTodayFeed: boolean
  showUnreadFeed: boolean
  showStarredFeed: boolean
  sidebarShowsIcons: boolean
  grayscaleIcons: boolean
  sidebarTextSize: SidebarTextSize
  timelineFeedIconsDisplay: TimelineFeedIconsDisplay
  timelineIconSize: IconSize
  timelineThumbnailsDisplay: TimelineThumbnailsDisplay
  timelineTextSize: TimelineTextSize
  timelineNumberOfLines: number
  timelineShowFullTitles: boolean
  timelineFadeReadArticles: boolean
  timelineFeedNameAndDateAboveTitle: boolean
  timelineShowSeparators: boolean
  timelineSortKey: ArticleSortKey
  timelineSortDirection: ArticleSortDirection
  timelineGroupByFeed: boolean
  hideReadFeeds: boolean
  hideReadArticles: boolean
  useColumnLayout: boolean
  showSidebar: boolean
  showToolbar: boolean
  showStatusBar: boolean
  showStatusBarThemeMenu: boolean
  statusBarCountMode: StatusBarCountMode
  articleTextSize: ArticleTextSize
  currentThemeName: string
  articleContentJavascriptEnabled: boolean
  feedDoubleClickMarkAsRead: boolean
  suppressSyncOnLaunch: boolean
  webInspectorEnabled: boolean
  showDebugMenu: boolean
  checkTestBuilds: boolean
  sidebarWidth: number
  timelineWidth: number
  columnTimelineHeight: number
  toolbarItems: string[]
}

export interface ActivityLogEntry {
  id: string
  timestamp: number
  accountId: string
  accountName: string
  accountType: AccountType
  kind: string
  message: string
}

export interface CurrentActivityEntry {
  id: string
  accountId: string
  accountName: string
  accountType: AccountType
  title: string
  completed: number
  total: number
  startedAt: number
}

export interface ErrorLogEntry {
  id: number
  date: number
  sourceName: string
  sourceType: AccountType | 'app'
  operation: string
  message: string
}

export interface AccountStatsRow {
  accountId: string
  name: string
  type: AccountType
  isActive: boolean
  feedCount: number
  folderCount: number
  articleCount: number
  statusesCount: number
  unreadCount: number
  starredCount: number
  databaseSizeBytes: number
}

export interface DinosaurRow {
  id: string
  accountId: string
  accountName: string
  feedId: string
  feedName: string
  feedUrl: string
  lastArticleDate: number | null
  lastResponseCode: number | null
}

export interface GoogleDriveSyncStats {
  accountId: string
  accountName: string
  mode: GoogleDriveSyncMode
  connected: boolean
  userEmail?: string
  localFolderPath?: string
  subscriptionsFileBytes: number
  statusesFileBytes: number
  changeFilesCount: number
  changeFilesBytes: number
  totalRemoteBytes: number
  syncedFeedCount: number
  syncedFolderCount: number
  syncedStatusCount: number
  orphanedStatusCount: number
  staleChangeFilesCount: number
  lastSyncedAt: number | null
  scannedAt: number
}

export interface DiscoveredFeed {
  url: string
  title: string
  type: string
}

export interface ExtractedReaderArticle {
  title: string
  byline?: string | null
  content: string
  textContent?: string | null
  siteName?: string | null
  url: string
}

export interface RenderedArticlePayload {
  html: string
  title: string
  baseUrl: string
  javascriptEnabled: boolean
}

export type AuxWindowKind =
  | 'preferences'
  | 'inspector'
  | 'dinosaurs'
  | 'accountStats'
  | 'googleDriveStats'
  | 'activityLog'
  | 'currentActivity'
  | 'errorLog'
  | 'keyboardShortcuts'
  | 'about'
