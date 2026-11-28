import React, { useEffect, useState } from 'react'
import { Loader2, Trash2 } from 'lucide-react'
import { ACCOUNT_LOG_COLORS, DEFAULT_SETTINGS } from '@shared/defaults'
import { resolveLocale, t } from '@shared/i18n'
import { KEYBOARD_SHORTCUTS_DOC } from '@shared/shortcuts'
import type {
  ActivityLogEntry,
  AppSettings,
  CurrentActivityEntry,
  ErrorLogEntry
} from '@shared/types'

function useAuxEnv() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [systemLocale, setSystemLocale] = useState('zh-CN')
  const [systemTheme, setSystemTheme] = useState<'dark' | 'light'>('light')

  const locale = resolveLocale(settings.language, systemLocale)
  const isDark =
    settings.colorPalette === 'dark' || (settings.colorPalette === 'automatic' && systemTheme === 'dark')

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light')
  }, [isDark])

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
    const u1 = window.nnw.onSettingsChanged(setSettings)
    const u2 = window.nnw.onSystemThemeChanged(setSystemTheme)
    return () => {
      u1()
      u2()
    }
  }, [])

  return {
    settings,
    locale,
    isDark,
    L: (k: Parameters<typeof t>[1]) => t(locale, k)
  }
}

export const ActivityLogWindow: React.FC = () => {
  const { isDark, L } = useAuxEnv()
  const [entries, setEntries] = useState<ActivityLogEntry[]>([])

  useEffect(() => {
    const load = () => void window.nnw.getActivityLog().then(setEntries)
    load()
    return window.nnw.onActivityChanged(load)
  }, [])

  return (
    <div className="aux-window">
      <div className="aux-header">
        <strong>{L('activityLog')}</strong>
        <button className="btn btn-sm" onClick={() => void window.nnw.clearActivityLog()}>
          <Trash2 size={13} />
          {L('clearLog')}
        </button>
      </div>
      <div className="aux-content">
        {entries.length === 0 ? (
          <div className="timeline-empty" style={{ height: 280 }}>
            {L('noActivityLog')}
          </div>
        ) : (
          <table className="data-table">
            <tbody>
              {entries.map((e) => {
                const c = ACCOUNT_LOG_COLORS[e.accountType]
                const color = isDark ? c.dark : c.light
                return (
                  <tr key={e.id}>
                    <td style={{ width: 92, color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
                      {new Date(e.timestamp).toLocaleTimeString()}
                    </td>
                    <td style={{ width: 130, fontWeight: 600, color }}>{e.accountName}</td>
                    <td>{e.message}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

export const CurrentActivityWindow: React.FC = () => {
  const { L } = useAuxEnv()
  const [items, setItems] = useState<CurrentActivityEntry[]>([])

  useEffect(() => {
    const load = () => void window.nnw.getCurrentActivity().then(setItems)
    load()
    return window.nnw.onActivityChanged(load)
  }, [])

  return (
    <div className="aux-window">
      <div className="aux-header">
        <strong>{L('currentActivity')}</strong>
      </div>
      <div className="aux-content">
        {items.length === 0 ? (
          <div className="timeline-empty" style={{ height: 220 }}>
            {L('noCurrentActivity')}
          </div>
        ) : (
          items.map((item) => {
            const pct = item.total > 0 ? Math.round((item.completed / item.total) * 100) : 35
            return (
              <div key={item.id} className="prefs-section">
                <div className="prefs-row">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                    <Loader2 size={14} style={{ animation: 'nnw-spin 1s linear infinite' }} />
                    {item.title}
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {item.total > 0 ? `${item.completed} / ${item.total}` : '…'}
                  </span>
                </div>
                <div
                  style={{
                    height: 6,
                    borderRadius: 3,
                    background: 'var(--border-hairline)',
                    overflow: 'hidden',
                    marginTop: 6
                  }}
                >
                  <div
                    style={{
                      width: `${pct}%`,
                      height: '100%',
                      background: 'var(--nnw-accent)',
                      transition: 'width 180ms ease'
                    }}
                  />
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

export const ErrorLogWindow: React.FC = () => {
  const { L } = useAuxEnv()
  const [errors, setErrors] = useState<ErrorLogEntry[]>([])

  useEffect(() => {
    const load = () => void window.nnw.getErrorLog().then(setErrors)
    load()
    return window.nnw.onActivityChanged(load)
  }, [])

  return (
    <div className="aux-window">
      <div className="aux-header">
        <strong>{L('errorLog')}</strong>
        <button className="btn btn-sm" onClick={() => void window.nnw.clearErrorLog()}>
          <Trash2 size={13} />
          {L('clearLog')}
        </button>
      </div>
      <div className="aux-content">
        {errors.length === 0 ? (
          <div className="timeline-empty" style={{ height: 280 }}>
            {L('noErrors')}
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 145 }}>Date</th>
                <th style={{ width: 120 }}>Source</th>
                <th style={{ width: 150 }}>Operation</th>
                <th>Message</th>
              </tr>
            </thead>
            <tbody>
              {errors.map((e) => (
                <tr key={e.id}>
                  <td style={{ color: 'var(--text-secondary)', fontSize: 11.5 }}>
                    {new Date(e.date).toLocaleString()}
                  </td>
                  <td>{e.sourceName}</td>
                  <td>{e.operation}</td>
                  <td style={{ color: 'var(--color-danger)' }}>{e.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

export const KeyboardShortcutsWindow: React.FC = () => {
  const { locale, L } = useAuxEnv()
  const groups: Array<{ scope: 'global' | 'menu' | 'sidebar' | 'timeline' | 'detail'; title: string }> = [
    { scope: 'global', title: locale === 'zh-CN' ? '全局快捷键' : 'Global Shortcuts' },
    { scope: 'menu', title: locale === 'zh-CN' ? '菜单与窗口' : 'Menus & Windows' },
    { scope: 'sidebar', title: locale === 'zh-CN' ? '侧边栏' : 'Sidebar' },
    { scope: 'timeline', title: locale === 'zh-CN' ? '文章时间线' : 'Timeline' },
    { scope: 'detail', title: locale === 'zh-CN' ? '文章正文' : 'Article Detail' }
  ]

  return (
    <div className="aux-window">
      <div className="aux-header">
        <strong>{L('keyboardShortcuts')}</strong>
      </div>
      <div className="aux-content">
        {groups.map((g) => (
          <div key={g.scope} className="prefs-section">
            <div className="prefs-section-title">{g.title}</div>
            {KEYBOARD_SHORTCUTS_DOC.filter((s) => s.scope === g.scope).map((item, i) => (
              <div key={i} className="prefs-row" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                <span>{locale === 'zh-CN' ? item.labelZh : item.labelEn}</span>
                <kbd
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 11.5,
                    padding: '2px 7px',
                    borderRadius: 5,
                    background: 'var(--bg-toolbar)',
                    border: '1px solid var(--border-control)'
                  }}
                >
                  {item.keys}
                </kbd>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

export const AboutWindow: React.FC = () => {
  const { L } = useAuxEnv()
  return (
    <div className="aux-window" style={{ alignItems: 'center', justifyContent: 'center', padding: 28, textAlign: 'center' }}>
      <svg width="72" height="72" viewBox="0 0 24 24" fill="none" style={{ marginBottom: 14 }}>
        <rect width="24" height="24" rx="5.5" fill="var(--nnw-accent)" />
        <circle cx="7.5" cy="16.5" r="2.1" fill="#fff" />
        <path d="M6.5 11.2c3.5 0 6.3 2.8 6.3 6.3" stroke="#fff" strokeWidth="2.1" strokeLinecap="round" />
        <path d="M6.5 6.8c5.9 0 10.7 4.8 10.7 10.7" stroke="#fff" strokeWidth="2.1" strokeLinecap="round" />
      </svg>
      <h2 style={{ margin: '0 0 4px' }}>NetNewsWire</h2>
      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 12 }}>
        {L('aboutVersion')} 7.3.1 (Windows)
      </div>
      <p style={{ margin: '0 0 8px', maxWidth: 360, lineHeight: 1.5 }}>{L('aboutTagline')}</p>
      <p className="help-note" style={{ maxWidth: 360, marginBottom: 18 }}>
        {L('aboutBasedOn')}
      </p>
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          className="btn btn-sm"
          onClick={() => void window.nnw.openExternal('https://netnewswire.com/')}
        >
          netnewswire.com
        </button>
        <button
          className="btn btn-sm"
          onClick={() => void window.nnw.openExternal('https://github.com/Ranchero-Software/NetNewsWire')}
        >
          GitHub (MIT)
        </button>
      </div>
    </div>
  )
}
