import React from 'react'
import { Loader2, Palette } from 'lucide-react'
import { t, type ResolvedLocale } from '@shared/i18n'
import type { AppSettings, SidebarTreeData, StatusBarCountMode, ThemeInfo } from '@shared/types'

interface StatusBarProps {
  locale: ResolvedLocale
  settings: AppSettings
  tree: SidebarTreeData | null
  themes: ThemeInfo[]
  isRefreshing: boolean
  activityText: string | null
  onCycleCountMode: () => void
  onChangeTheme: (themeName: string) => void
  onOpenCurrentActivity: () => void
}

export function nextStatusBarCountMode(
  current: StatusBarCountMode,
  includeUnread: boolean
): StatusBarCountMode {
  if (current === 'lastRefresh') return includeUnread ? 'unreadCount' : 'foldersAndFeeds'
  if (current === 'unreadCount') return 'foldersAndFeeds'
  return 'lastRefresh'
}

export const StatusBar: React.FC<StatusBarProps> = ({
  locale,
  settings,
  tree,
  themes,
  isRefreshing,
  activityText,
  onCycleCountMode,
  onChangeTheme,
  onOpenCurrentActivity
}) => {
  const L = (k: Parameters<typeof t>[1], vars?: Record<string, string | number>) => t(locale, k, vars)

  const totalUnread = tree?.smartCounts.unread ?? 0
  const totalFolders = tree?.accounts.reduce((s, a) => s + a.folders.length, 0) ?? 0
  const totalFeeds =
    tree?.accounts.reduce(
      (s, a) => s + a.topLevelFeeds.length + a.folders.reduce((fs, fg) => fs + fg.feeds.length, 0),
      0
    ) ?? 0

  const latestRefresh = tree?.accounts.reduce((max, a) => {
    const ts = a.account.lastRefreshAt ?? 0
    return ts > max ? ts : max
  }, 0)

  let countLabel = ''
  const mode =
    settings.statusBarCountMode === 'unreadCount' && settings.unreadCountDisplay === 'hidden'
      ? 'foldersAndFeeds'
      : settings.statusBarCountMode

  if (mode === 'unreadCount') {
    countLabel = totalUnread === 1 ? L('unreadSingular') : L('unreadPlural', { n: totalUnread.toLocaleString() })
  } else if (mode === 'foldersAndFeeds') {
    countLabel = L('foldersAndFeeds', { folders: totalFolders, feeds: totalFeeds })
  } else {
    if (!latestRefresh) {
      countLabel = L('lastRefreshNever')
    } else {
      const timeStr = new Intl.DateTimeFormat(locale === 'zh-CN' ? 'zh-CN' : 'en-US', {
        hour: 'numeric',
        minute: '2-digit'
      }).format(new Date(latestRefresh))
      countLabel = L('lastRefreshAt', { time: timeStr })
    }
  }

  return (
    <footer className="statusbar">
      <div className="statusbar-left">
        {isRefreshing && (
          <button
            className="statusbar-count-btn"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--nnw-accent)' }}
            onClick={onOpenCurrentActivity}
          >
            <Loader2 size={12} className="spinning" style={{ animation: 'nnw-spin 1s linear infinite' }} />
            <span>{activityText || L('refreshing')}</span>
          </button>
        )}
        <button className="statusbar-count-btn" onClick={onCycleCountMode}>
          {countLabel}
        </button>
      </div>

      <div className="statusbar-right">
        {settings.showStatusBarThemeMenu && themes.length > 0 && (
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Palette size={12} />
            <select
              className="statusbar-theme-select"
              value={settings.currentThemeName}
              onChange={(e) => onChangeTheme(e.target.value)}
              title={L('themeLabel')}
            >
              {themes.map((th) => (
                <option key={th.name} value={th.name}>
                  {th.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </footer>
  )
}
