import React, { useEffect, useState } from 'react'
import { Cloud, RefreshCw, Sparkles } from 'lucide-react'
import { DEFAULT_SETTINGS } from '@shared/defaults'
import { resolveLocale, t } from '@shared/i18n'
import type { AccountRecord, AppSettings, GoogleDriveSyncStats } from '@shared/types'

function fmtBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export const GoogleDriveStatsWindow: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [systemLocale, setSystemLocale] = useState('zh-CN')
  const [systemTheme, setSystemTheme] = useState<'dark' | 'light'>('light')
  const [gdAccounts, setGdAccounts] = useState<AccountRecord[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [stats, setStats] = useState<GoogleDriveSyncStats | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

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
      window.nnw.getSystemTheme(),
      window.nnw.listAccounts()
    ]).then(([s, loc, th, accs]) => {
      setSettings(s)
      setSystemLocale(loc)
      setSystemTheme(th)
      const gds = accs.filter((a) => a.type === 'googleDrive')
      setGdAccounts(gds)
      if (gds.length > 0) setSelectedId(gds[0].id)
    })
    const u1 = window.nnw.onSettingsChanged(setSettings)
    const u2 = window.nnw.onSystemThemeChanged(setSystemTheme)
    return () => {
      u1()
      u2()
    }
  }, [])

  const runScan = async (id: string) => {
    if (!id) return
    setBusy(true)
    setErr(null)
    try {
      setStats(await window.nnw.scanGoogleDriveStats(id))
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const runCleanUp = async () => {
    if (!selectedId) return
    setBusy(true)
    setErr(null)
    try {
      setStats(await window.nnw.cleanUpGoogleDrive(selectedId))
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (selectedId) void runScan(selectedId)
  }, [selectedId])

  return (
    <div className="aux-window">
      <div className="aux-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Cloud size={16} color="var(--nnw-accent)" />
          <strong>{L('googleDriveStats')}</strong>
          {gdAccounts.length > 1 && (
            <select
              className="form-select"
              style={{ width: 180 }}
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
            >
              {gdAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          )}
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn btn-sm" disabled={busy || !selectedId} onClick={() => void runScan(selectedId)}>
            <RefreshCw size={13} />
            {L('gdScan')}
          </button>
          <button
            className="btn btn-sm btn-primary"
            disabled={busy || !stats?.connected}
            onClick={() => void runCleanUp()}
          >
            <Sparkles size={13} />
            {L('gdCleanUp')}
          </button>
        </div>
      </div>

      <div className="aux-content">
        {gdAccounts.length === 0 ? (
          <div className="timeline-empty" style={{ height: 280 }}>
            <Cloud size={30} opacity={0.35} />
            <div style={{ maxWidth: 380 }}>{L('gdNoAccount')}</div>
            <button className="btn btn-primary" onClick={() => void window.nnw.openAuxWindow('preferences')}>
              {L('preferences')}
            </button>
          </div>
        ) : (
          <>
            {err && <div className="error-text" style={{ marginBottom: 10 }}>{err}</div>}
            {stats && (
              <div className="prefs-section">
                <div className="prefs-row">
                  <span>{L('googleDriveModeLabel')}</span>
                  <strong>
                    {stats.mode === 'oauth'
                      ? `${L('googleDriveModeOAuth')} (${stats.userEmail || '—'})`
                      : `${L('googleDriveModeLocal')} (${stats.localFolderPath || '—'})`}
                  </strong>
                </div>
                <div className="prefs-row">
                  <span>{L('gdTotalBytes')}</span>
                  <strong>{fmtBytes(stats.totalRemoteBytes)}</strong>
                </div>
                <div className="prefs-row">
                  <span>{L('gdSubscriptionsSize')}</span>
                  <span>
                    {fmtBytes(stats.subscriptionsFileBytes)} ({stats.syncedFeedCount} feeds / {stats.syncedFolderCount} folders)
                  </span>
                </div>
                <div className="prefs-row">
                  <span>{L('gdStatusesSize')}</span>
                  <span>
                    {fmtBytes(stats.statusesFileBytes)} ({stats.syncedStatusCount.toLocaleString()} records)
                  </span>
                </div>
                <div className="prefs-row">
                  <span>{L('gdChangeFiles')}</span>
                  <span>
                    {stats.changeFilesCount} files ({fmtBytes(stats.changeFilesBytes)})
                  </span>
                </div>
                <div className="prefs-row">
                  <span>{L('gdOrphanedStatuses')}</span>
                  <span style={{ color: stats.orphanedStatusCount > 0 ? 'var(--color-warning)' : undefined }}>
                    {stats.orphanedStatusCount.toLocaleString()}
                  </span>
                </div>
                <div className="prefs-row">
                  <span>{L('gdStaleChangeFiles')}</span>
                  <span>{stats.staleChangeFilesCount}</span>
                </div>
                <div className="prefs-row">
                  <span>{L('gdLastSync')}</span>
                  <span>{stats.lastSyncedAt ? new Date(stats.lastSyncedAt).toLocaleString() : '—'}</span>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
