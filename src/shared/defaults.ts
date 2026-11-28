import type {
  AccountType,
  AppSettings,
  ArticleTextSize,
  IconSize,
  SidebarTextSize,
  TimelineTextSize
} from './types'

export const DEFAULT_TOOLBAR_ITEMS = [
  'toggleSidebar',
  'refresh',
  'newItem',
  'markAllAsRead',
  'hideReadArticles',
  'nextUnread',
  'markRead',
  'markStar',
  'readerView',
  'openInBrowser',
  'share',
  'search'
]

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'system',
  colorPalette: 'automatic',
  unreadCountDisplay: 'count',
  refreshIntervalMinutes: 120,
  openInBrowserInBackground: false,
  defaultBrowserPath: '',
  showTodayFeed: true,
  showUnreadFeed: true,
  showStarredFeed: true,
  sidebarShowsIcons: true,
  grayscaleIcons: false,
  sidebarTextSize: 'system',
  timelineFeedIconsDisplay: 'automatic',
  timelineIconSize: 'large',
  timelineThumbnailsDisplay: 'none',
  timelineTextSize: 'medium',
  timelineNumberOfLines: 3,
  timelineShowFullTitles: false,
  timelineFadeReadArticles: false,
  timelineFeedNameAndDateAboveTitle: true,
  timelineShowSeparators: false,
  timelineSortKey: 'date',
  timelineSortDirection: 'descending',
  timelineGroupByFeed: false,
  hideReadFeeds: false,
  hideReadArticles: false,
  useColumnLayout: false,
  showSidebar: true,
  showToolbar: true,
  showStatusBar: true,
  showStatusBarThemeMenu: true,
  statusBarCountMode: 'lastRefresh',
  articleTextSize: 'large',
  currentThemeName: 'Default',
  articleContentJavascriptEnabled: true,
  feedDoubleClickMarkAsRead: false,
  suppressSyncOnLaunch: false,
  webInspectorEnabled: false,
  showDebugMenu: false,
  checkTestBuilds: false,
  sidebarWidth: 245,
  timelineWidth: 340,
  columnTimelineHeight: 260,
  toolbarItems: [...DEFAULT_TOOLBAR_ITEMS]
}

export const SIDEBAR_METRICS: Record<SidebarTextSize, { fontSize: number; iconSize: number; rowHeight: number }> = {
  system: { fontSize: 13, iconSize: 19, rowHeight: 28 },
  small: { fontSize: 11, iconSize: 16, rowHeight: 24 },
  medium: { fontSize: 13, iconSize: 19, rowHeight: 28 },
  large: { fontSize: 15, iconSize: 22, rowHeight: 32 },
  extraLarge: { fontSize: 17, iconSize: 25, rowHeight: 36 },
  extraExtraLarge: { fontSize: 20, iconSize: 28, rowHeight: 40 }
}

export const TIMELINE_FONT_SIZES: Record<TimelineTextSize, number> = {
  small: 12,
  medium: 14,
  large: 16,
  extraLarge: 19,
  extraExtraLarge: 22
}

export const TIMELINE_ICON_SIZES: Record<IconSize, number> = {
  small: 24,
  medium: 36,
  large: 48
}

export const ARTICLE_TEXT_SIZE_CLASS: Record<ArticleTextSize, string> = {
  small: 'smallText',
  medium: 'mediumText',
  large: 'largeText',
  xlarge: 'xLargeText',
  xxlarge: 'xxLargeText'
}

export const ACCOUNT_LOG_COLORS: Record<AccountType, { light: string; dark: string }> = {
  onMyPC: { light: '#4A5560', dark: '#B0BAC4' },
  googleDrive: { light: '#8E44AD', dark: '#C084FC' },
  feedly: { light: '#28A745', dark: '#4ADE80' },
  feedbin: { light: '#086AEE', dark: '#5E9EF4' },
  newsBlur: { light: '#E67E22', dark: '#FB923C' },
  freshRSS: { light: '#0D9488', dark: '#2DD4BF' },
  inoreader: { light: '#92400E', dark: '#D97706' },
  miniflux: { light: '#059669', dark: '#34D399' },
  bazQux: { light: '#4F46E5', dark: '#818CF8' },
  theOldReader: { light: '#DB2777', dark: '#F472B6' }
}

export const ACCOUNT_TYPE_META: Record<
  AccountType,
  { defaultNameEn: string; defaultNameZh: string; badge: string; supportsFolders: boolean; isRemoteSync: boolean }
> = {
  onMyPC: {
    defaultNameEn: 'On My PC',
    defaultNameZh: '我的电脑',
    badge: 'PC',
    supportsFolders: true,
    isRemoteSync: false
  },
  googleDrive: {
    defaultNameEn: 'Google Drive',
    defaultNameZh: 'Google Drive',
    badge: 'GD',
    supportsFolders: true,
    isRemoteSync: true
  },
  feedbin: {
    defaultNameEn: 'Feedbin',
    defaultNameZh: 'Feedbin',
    badge: 'FB',
    supportsFolders: true,
    isRemoteSync: true
  },
  feedly: {
    defaultNameEn: 'Feedly',
    defaultNameZh: 'Feedly',
    badge: 'FL',
    supportsFolders: true,
    isRemoteSync: true
  },
  freshRSS: {
    defaultNameEn: 'FreshRSS',
    defaultNameZh: 'FreshRSS',
    badge: 'FR',
    supportsFolders: true,
    isRemoteSync: true
  },
  inoreader: {
    defaultNameEn: 'Inoreader',
    defaultNameZh: 'Inoreader',
    badge: 'IR',
    supportsFolders: true,
    isRemoteSync: true
  },
  bazQux: {
    defaultNameEn: 'BazQux',
    defaultNameZh: 'BazQux',
    badge: 'BQ',
    supportsFolders: true,
    isRemoteSync: true
  },
  theOldReader: {
    defaultNameEn: 'The Old Reader',
    defaultNameZh: 'The Old Reader',
    badge: 'OR',
    supportsFolders: true,
    isRemoteSync: true
  },
  miniflux: {
    defaultNameEn: 'Miniflux',
    defaultNameZh: 'Miniflux',
    badge: 'MF',
    supportsFolders: true,
    isRemoteSync: true
  },
  newsBlur: {
    defaultNameEn: 'NewsBlur',
    defaultNameZh: 'NewsBlur',
    badge: 'NB',
    supportsFolders: true,
    isRemoteSync: true
  }
}
