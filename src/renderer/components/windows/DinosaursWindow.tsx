import React, { useEffect, useMemo, useState } from 'react'
import { RefreshCw, Trash2 } from 'lucide-react'
import { DEFAULT_SETTINGS } from '@shared/defaults'
import { resolveLocale, t } from '@shared/i18n'
import type { AppSettings, DinosaurRow } from '@shared/types'

export const DinosaursWindow: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [systemLocale, setSystemLocale] = useState('zh-CN')
  const [systemTheme, setSystemTheme] = useState<'dark' | 'light'>('light')
  const [months, setMonths] = useState(6)
  const [rows, setRows] = useState<DinosaurRow[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [sortKey, setSortKey] = useState<keyof DinosaurRow>('feedName')
  const [asc, setAsc] = useState(true)

  const locale = resolveLocale(settings.language, systemLocale)
  const L = (k: Parameters<typeof t>[1]) => t(locale, k)
  const isDark =
    settings.colorPalette === 'dark' || (settings.colorPalette === 'automatic' && systemTheme === 'dark')

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light')
  }, [isDark])

  const load = async (m: number) => {
    const data = await window.nnw.getDinosaurs(m)
    setRows(data)
    setSelected(new Set())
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
    void load(months)
    const u1 = window.nnw.onSettingsChanged(setSettings)
    const u2 = window.nnw.onSystemThemeChanged(setSystemTheme)
    return () => {
      u1()
      u2()
    }
  }, [])

  const sorted = useMemo(() => {
    return [...rows].sort((a, b) => {
      const av = a[sortKey] ?? ''
      const bv = b[sortKey] ?? ''
      const cmp =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av).localeCompare(String(bv))
      return asc ? cmp : -cmp
    })
  }, [rows, sortKey, asc])

  const toggleSort = (k: keyof DinosaurRow) => {
    if (sortKey === k) setAsc(!asc)
    else {
      setSortKey(k)
      setAsc(true)
    }
  }

  return (
    <div className="aux-window">
      <div className="aux-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span>{L('dinosaursMonths')}</span>
          <select
            className="form-select"
            style={{ width: 110 }}
            value={months}
            onChange={(e) => {
              const v = Number(e.target.value)
              setMonths(v)
              void load(v)
            }}
          >
            {[3, 6, 12, 18, 24, 36].map((n) => (
              <option key={n} value={n}>
                {n} {L('monthsSuffix')}
              </option>
            ))}
          </select>
          <button className="btn btn-sm" onClick={() => void load(months)}>
            <RefreshCw size={13} />
          </button>
        </div>

        <button
          className="btn btn-sm btn-danger"
          disabled={selected.size === 0}
          onClick={async () => {
            await window.nnw.deleteDinosaurFeeds(Array.from(selected))
            await load(months)
          }}
        >
          <Trash2 size={13} />
          {L('dinosaursDeleteSelected')} ({selected.size})
        </button>
      </div>

      <div className="aux-content">
        <p className="help-note" style={{ marginBottom: 10 }}>
          {L('dinosaursDesc')}
        </p>

        {sorted.length === 0 ? (
          <div className="timeline-empty" style={{ height: 280 }}>
            {L('dinosaursEmpty')}
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 32 }}>
                  <input
                    type="checkbox"
                    checked={selected.size === sorted.length && sorted.length > 0}
                    onChange={(e) =>
                      setSelected(e.target.checked ? new Set(sorted.map((r) => r.feedId)) : new Set())
                    }
                  />
                </th>
                <th onClick={() => toggleSort('feedName')}>{L('colFeed')}</th>
                <th onClick={() => toggleSort('accountName')}>{L('colAccount')}</th>
                <th onClick={() => toggleSort('lastArticleDate')}>{L('colLastArticle')}</th>
                <th onClick={() => toggleSort('lastResponseCode')}>{L('colHttpStatus')}</th>
                <th onClick={() => toggleSort('feedUrl')}>{L('colFeedUrl')}</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((row) => (
                <tr key={row.id}>
                  <td>
                    <input
                      type="checkbox"
                      checked={selected.has(row.feedId)}
                      onChange={(e) => {
                        const next = new Set(selected)
                        if (e.target.checked) next.add(row.feedId)
                        else next.delete(row.feedId)
                        setSelected(next)
                      }}
                    />
                  </td>
                  <td>{row.feedName}</td>
                  <td>{row.accountName}</td>
                  <td>
                    {row.lastArticleDate ? new Date(row.lastArticleDate).toLocaleDateString() : '—'}
                  </td>
                  <td>{row.lastResponseCode ?? '—'}</td>
                  <td style={{ maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {row.feedUrl}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
