import React, { useEffect, useMemo, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { DEFAULT_SETTINGS } from '@shared/defaults'
import { resolveLocale, t } from '@shared/i18n'
import type { AccountStatsRow, AppSettings } from '@shared/types'

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export const AccountStatsWindow: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [systemLocale, setSystemLocale] = useState('zh-CN')
  const [systemTheme, setSystemTheme] = useState<'dark' | 'light'>('light')
  const [rows, setRows] = useState<AccountStatsRow[]>([])
  const [sortKey, setSortKey] = useState<keyof AccountStatsRow>('name')
  const [asc, setAsc] = useState(true)

  const locale = resolveLocale(settings.language, systemLocale)
  const L = (k: Parameters<typeof t>[1]) => t(locale, k)
  const isDark =
    settings.colorPalette === 'dark' || (settings.colorPalette === 'automatic' && systemTheme === 'dark')

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light')
  }, [isDark])

  const load = async () => {
    setRows(await window.nnw.getAccountStats())
  }

  useEffect(() => {
    void Promise.all([
      window.nnw.getSettings(),
      window.nnw.getSystemLocale(),
      window.nnw.getSystemTheme()
    ]).then(([s, loc, th]) => {
      setSettings(s)
      setSystemLocale(loc)
      setSystemTheme(th)
    })
    void load()
    const u1 = window.nnw.onSettingsChanged(setSettings)
    const u2 = window.nnw.onDataChanged(() => void load())
    const u3 = window.nnw.onSystemThemeChanged(setSystemTheme)
    return () => {
      u1()
      u2()
      u3()
    }
  }, [])

  const sorted = useMemo(() => {
    return [...rows].sort((a, b) => {
      const av = a[sortKey]
      const bv = b[sortKey]
      const cmp = typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv))
      return asc ? cmp : -cmp
    })
  }, [rows, sortKey, asc])

  const totals = useMemo(
    () =>
      rows.reduce(
        (acc, r) => ({
          feedCount: acc.feedCount + r.feedCount,
          folderCount: acc.folderCount + r.folderCount,
          articleCount: acc.articleCount + r.articleCount,
          statusesCount: acc.statusesCount + r.statusesCount,
          unreadCount: acc.unreadCount + r.unreadCount,
          starredCount: acc.starredCount + r.starredCount,
          databaseSizeBytes: acc.databaseSizeBytes + r.databaseSizeBytes
        }),
        {
          feedCount: 0,
          folderCount: 0,
          articleCount: 0,
          statusesCount: 0,
          unreadCount: 0,
          starredCount: 0,
          databaseSizeBytes: 0
        }
      ),
    [rows]
  )

  const toggleSort = (k: keyof AccountStatsRow) => {
    if (sortKey === k) setAsc(!asc)
    else {
      setSortKey(k)
      setAsc(true)
    }
  }

  return (
    <div className="aux-window">
      <div className="aux-header">
        <strong>{L('accountStats')}</strong>
        <button className="btn btn-sm" onClick={() => void load()}>
          <RefreshCw size={13} />
          {L('refresh')}
        </button>
      </div>
      <div className="aux-content">
        <table className="data-table">
          <thead>
            <tr>
              <th onClick={() => toggleSort('name')}>{L('colAccount')}</th>
              <th onClick={() => toggleSort('feedCount')}>{L('colFeeds')}</th>
              <th onClick={() => toggleSort('folderCount')}>{L('colFolders')}</th>
              <th onClick={() => toggleSort('articleCount')}>{L('colArticles')}</th>
              <th onClick={() => toggleSort('statusesCount')}>{L('colStatuses')}</th>
              <th onClick={() => toggleSort('unreadCount')}>{L('colUnread')}</th>
              <th onClick={() => toggleSort('starredCount')}>{L('colStarred')}</th>
              <th onClick={() => toggleSort('databaseSizeBytes')}>{L('colDbSize')}</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.accountId} style={{ opacity: r.isActive ? 1 : 0.55 }}>
                <td>{r.name}</td>
                <td>{r.feedCount.toLocaleString()}</td>
                <td>{r.folderCount.toLocaleString()}</td>
                <td>{r.articleCount.toLocaleString()}</td>
                <td>{r.statusesCount.toLocaleString()}</td>
                <td>{r.unreadCount.toLocaleString()}</td>
                <td>{r.starredCount.toLocaleString()}</td>
                <td>{formatBytes(r.databaseSizeBytes)}</td>
              </tr>
            ))}
            <tr className="totals-row">
              <td>{L('totalsLabel')}</td>
              <td>{totals.feedCount.toLocaleString()}</td>
              <td>{totals.folderCount.toLocaleString()}</td>
              <td>{totals.articleCount.toLocaleString()}</td>
              <td>{totals.statusesCount.toLocaleString()}</td>
              <td>{totals.unreadCount.toLocaleString()}</td>
              <td>{totals.starredCount.toLocaleString()}</td>
              <td>{formatBytes(totals.databaseSizeBytes)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}
