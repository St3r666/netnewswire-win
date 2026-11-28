import React, { useEffect, useState } from 'react'
import { ExternalLink, Folder, Info } from 'lucide-react'
import { DEFAULT_SETTINGS } from '@shared/defaults'
import { resolveLocale, t } from '@shared/i18n'
import type { AppSettings, FeedRecord, FolderRecord, SmartFeedId } from '@shared/types'
import { FeedIcon } from '../FeedIcon'

type InspectorTarget =
  | { kind: 'none' }
  | { kind: 'smart'; smartId: SmartFeedId }
  | { kind: 'folder'; folder: FolderRecord; feedCount: number }
  | { kind: 'feed'; feed: FeedRecord }

export const InspectorWindow: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [systemLocale, setSystemLocale] = useState('zh-CN')
  const [systemTheme, setSystemTheme] = useState<'dark' | 'light'>('light')
  const [target, setTarget] = useState<InspectorTarget>({ kind: 'none' })
  const [nameInput, setNameInput] = useState('')

  const locale = resolveLocale(settings.language, systemLocale)
  const L = (k: Parameters<typeof t>[1]) => t(locale, k)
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
    const u3 = window.nnw.onInspectorTarget((raw) => {
      const next = (raw || { kind: 'none' }) as InspectorTarget
      setTarget(next)
      if (next.kind === 'feed') setNameInput(next.feed.editedName || next.feed.title)
      else if (next.kind === 'folder') setNameInput(next.folder.name)
    })
    return () => {
      u1()
      u2()
      u3()
    }
  }, [])

  return (
    <div className="aux-window">
      <div className="aux-content" style={{ padding: 16 }}>
        {target.kind === 'none' && (
          <div className="timeline-empty" style={{ height: 300 }}>
            <Info size={28} opacity={0.35} />
            <div>{L('inspectorNothing')}</div>
          </div>
        )}

        {target.kind === 'smart' && (
          <div className="prefs-section">
            <div className="prefs-section-title">{L('inspectorSmartFeed')}</div>
            <p style={{ margin: 0, fontWeight: 600 }}>
              {target.smartId === 'today'
                ? L('today')
                : target.smartId === 'unread'
                  ? L('allUnread')
                  : L('starred')}
            </p>
          </div>
        )}

        {target.kind === 'folder' && (
          <div className="prefs-section">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <Folder size={28} color="var(--nnw-accent)" />
              <strong>{L('inspectorFolder')}</strong>
            </div>
            <div className="form-grid" style={{ gridTemplateColumns: '80px 1fr' }}>
              <label className="form-label">{L('inspectorName')}</label>
              <input
                className="form-input"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                onBlur={() => {
                  if (nameInput.trim() && nameInput.trim() !== target.folder.name) {
                    void window.nnw.renameFolder(target.folder.id, nameInput.trim())
                  }
                }}
              />
            </div>
          </div>
        )}

        {target.kind === 'feed' && (
          <>
            <div className="prefs-section">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                <FeedIcon url={target.feed.iconUrl || target.feed.faviconUrl} size={32} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {target.feed.editedName || target.feed.title}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    {L('inspectorFeed')}
                  </div>
                </div>
              </div>

              <div className="form-grid" style={{ gridTemplateColumns: '92px 1fr' }}>
                <label className="form-label">{L('inspectorName')}</label>
                <input
                  className="form-input"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  onBlur={() => {
                    const v = nameInput.trim()
                    if (v) void window.nnw.updateFeed(target.feed.id, { editedName: v })
                  }}
                />

                <label className="form-label">{L('inspectorHomePage')}</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12, userSelect: 'text' }}>
                    {target.feed.homePageUrl || '—'}
                  </span>
                  {target.feed.homePageUrl && (
                    <button
                      className="btn btn-sm"
                      onClick={() => void window.nnw.openExternal(target.feed.homePageUrl!)}
                    >
                      <ExternalLink size={12} />
                    </button>
                  )}
                </div>

                <label className="form-label">{L('inspectorFeedUrl')}</label>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12, userSelect: 'text' }}>
                  {target.feed.url}
                </span>

                <label className="form-label">{L('inspectorLastStatus')}</label>
                <span style={{ fontSize: 12 }}>{target.feed.lastResponseCode ?? '—'}</span>
              </div>
            </div>

            <div className="prefs-section">
              <label className="prefs-check">
                <input
                  type="checkbox"
                  checked={target.feed.alwaysShowReaderView}
                  onChange={(e) => {
                    const checked = e.target.checked
                    setTarget({ ...target, feed: { ...target.feed, alwaysShowReaderView: checked } })
                    void window.nnw.updateFeed(target.feed.id, { alwaysShowReaderView: checked })
                  }}
                />
                <span>{L('inspectorAlwaysReader')}</span>
              </label>
              <label className="prefs-check">
                <input
                  type="checkbox"
                  checked={target.feed.notifyNewArticles}
                  onChange={(e) => {
                    const checked = e.target.checked
                    setTarget({ ...target, feed: { ...target.feed, notifyNewArticles: checked } })
                    void window.nnw.updateFeed(target.feed.id, { notifyNewArticles: checked })
                  }}
                />
                <span>{L('inspectorNotifyNew')}</span>
              </label>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
