import React, { useEffect, useState } from 'react'
import {
  Cloud,
  FolderOpen,
  HardDrive,
  ListFilter,
  Palette,
  Plus,
  RefreshCw,
  Server,
  Settings,
  Sliders,
  Trash2,
  Users
} from 'lucide-react'
import { ACCOUNT_TYPE_META, DEFAULT_SETTINGS } from '@shared/defaults'
import { resolveLocale, t } from '@shared/i18n'
import type {
  AccountRecord,
  AccountType,
  AppSettings,
  GoogleDriveSyncConfig,
  GoogleDriveSyncMode,
  RefreshIntervalMinutes,
  RemoteCredentials,
  ThemeInfo
} from '@shared/types'

type PrefTab = 'general' | 'accounts' | 'appearance' | 'timeline' | 'advanced'

const ALL_ACCOUNT_TYPES: AccountType[] = [
  'onMyPC',
  'googleDrive',
  'feedbin',
  'feedly',
  'freshRSS',
  'inoreader',
  'bazQux',
  'theOldReader',
  'miniflux',
  'newsBlur'
]

export const PreferencesWindow: React.FC = () => {
  const [tab, setTab] = useState<PrefTab>('general')
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [systemLocale, setSystemLocale] = useState('zh-CN')
  const [systemTheme, setSystemTheme] = useState<'dark' | 'light'>('light')
  const [themes, setThemes] = useState<ThemeInfo[]>([])
  const [accounts, setAccounts] = useState<AccountRecord[]>([])
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null)
  const [showAddAccount, setShowAddAccount] = useState(false)

  // Add Account form state
  const [newType, setNewType] = useState<AccountType>('googleDrive')
  const [newName, setNewName] = useState('')
  const [newServerUrl, setNewServerUrl] = useState('')
  const [newUsername, setNewUsername] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newApiKey, setNewApiKey] = useState('')
  const [gdMode, setGdMode] = useState<GoogleDriveSyncMode>('localFolder')
  const [gdClientId, setGdClientId] = useState('')
  const [gdClientSecret, setGdClientSecret] = useState('')
  const [gdAppData, setGdAppData] = useState(true)
  const [gdLocalFolder, setGdLocalFolder] = useState('')
  const [accountMsg, setAccountMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const locale = resolveLocale(settings.language, systemLocale)
  const L = (k: Parameters<typeof t>[1], vars?: Record<string, string | number>) => t(locale, k, vars)
  const isDark =
    settings.colorPalette === 'dark' || (settings.colorPalette === 'automatic' && systemTheme === 'dark')

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light')
  }, [isDark])

  const loadAll = async () => {
    const [s, loc, sysTh, ths, accs] = await Promise.all([
      window.nnw.getSettings(),
      window.nnw.getSystemLocale(),
      window.nnw.getSystemTheme(),
      window.nnw.listThemes(),
      window.nnw.listAccounts()
    ])
    setSettings(s)
    setSystemLocale(loc)
    setSystemTheme(sysTh)
    setThemes(ths)
    setAccounts(accs)
    if (!selectedAccountId && accs.length > 0) {
      setSelectedAccountId(accs[0].id)
    }
  }

  useEffect(() => {
    void loadAll()
    const u1 = window.nnw.onSettingsChanged((s) => setSettings(s))
    const u2 = window.nnw.onDataChanged(() => {
      void window.nnw.listAccounts().then(setAccounts)
    })
    const u3 = window.nnw.onSystemThemeChanged(setSystemTheme)
    return () => {
      u1()
      u2()
      u3()
    }
  }, [])

  const patch = (p: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...p }))
    void window.nnw.updateSettings(p)
  }

  const selectedAccount = accounts.find((a) => a.id === selectedAccountId) ?? accounts[0] ?? null

  const updateSelectedGoogleDrive = async (gdPatch: Partial<GoogleDriveSyncConfig>) => {
    if (!selectedAccount) return
    const curGd: GoogleDriveSyncConfig = selectedAccount.credentials?.googleDrive ?? {
      mode: 'localFolder',
      useAppDataFolder: true
    }
    const nextCreds: RemoteCredentials = {
      ...selectedAccount.credentials,
      googleDrive: { ...curGd, ...gdPatch }
    }
    await window.nnw.updateAccount(selectedAccount.id, { credentials: nextCreds })
    const refreshed = await window.nnw.listAccounts()
    setAccounts(refreshed)
  }

  const handleImportCredsForExisting = async () => {
    try {
      const creds = await window.nnw.importGoogleCredentials()
      if (!creds) return
      await updateSelectedGoogleDrive({
        mode: 'oauth',
        clientId: creds.clientId,
        clientSecret: creds.clientSecret
      })
      setAccountMsg({ kind: 'ok', text: `Loaded Client ID: ${creds.clientId.slice(0, 24)}…` })
    } catch (err) {
      setAccountMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) })
    }
  }

  const handleAuthorizeExisting = async () => {
    if (!selectedAccount?.credentials?.googleDrive) return
    setBusy(true)
    setAccountMsg(null)
    try {
      const nextGd = await window.nnw.authorizeGoogleDrive(selectedAccount.credentials.googleDrive)
      await updateSelectedGoogleDrive(nextGd)
      setAccountMsg({
        kind: 'ok',
        text: L('googleDriveConnectedAs', { email: nextGd.userEmail || 'Google' })
      })
      void window.nnw.syncAccount(selectedAccount.id)
    } catch (err) {
      setAccountMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) })
    } finally {
      setBusy(false)
    }
  }

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setAccountMsg(null)
    try {
      let credentials: RemoteCredentials | undefined
      if (newType === 'googleDrive') {
        credentials = {
          googleDrive: {
            mode: gdMode,
            clientId: gdClientId.trim() || undefined,
            clientSecret: gdClientSecret.trim() || undefined,
            useAppDataFolder: gdAppData,
            localSyncFolderPath: gdLocalFolder.trim() || undefined
          }
        }
      } else if (newType !== 'onMyPC') {
        credentials = {
          apiUrl: newServerUrl.trim() || undefined,
          username: newUsername.trim() || undefined,
          password: newPassword || undefined,
          apiKey: newApiKey.trim() || undefined
        }
      }

      const created = await window.nnw.createAccount({
        name:
          newName.trim() ||
          (locale === 'zh-CN' ? ACCOUNT_TYPE_META[newType].defaultNameZh : ACCOUNT_TYPE_META[newType].defaultNameEn),
        type: newType,
        credentials
      })
      const accs = await window.nnw.listAccounts()
      setAccounts(accs)
      setSelectedAccountId(created.id)
      setShowAddAccount(false)
      setNewName('')
      setNewPassword('')
      setAccountMsg({ kind: 'ok', text: `Added ${created.name}` })
    } catch (err) {
      setAccountMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) })
    } finally {
      setBusy(false)
    }
  }

  const tabs: Array<{ id: PrefTab; label: string; icon: React.ReactNode }> = [
    { id: 'general', label: L('prefGeneral'), icon: <Settings size={18} /> },
    { id: 'accounts', label: L('prefAccounts'), icon: <Users size={18} /> },
    { id: 'appearance', label: L('prefAppearance'), icon: <Palette size={18} /> },
    { id: 'timeline', label: L('prefTimeline'), icon: <ListFilter size={18} /> },
    { id: 'advanced', label: L('prefAdvanced'), icon: <Sliders size={18} /> }
  ]

  return (
    <div className="aux-window">
      <div className="prefs-tabs">
        {tabs.map((tb) => (
          <button
            key={tb.id}
            className={`prefs-tab-btn ${tab === tb.id ? 'active' : ''}`}
            onClick={() => setTab(tb.id)}
          >
            {tb.icon}
            <span>{tb.label}</span>
          </button>
        ))}
      </div>

      <div className="prefs-body">
        {/* ==================== GENERAL ==================== */}
        {tab === 'general' && (
          <>
            <div className="prefs-section">
              <div className="prefs-row">
                <span>{L('prefLanguage')}</span>
                <select
                  className="form-select"
                  style={{ width: 220 }}
                  value={settings.language}
                  onChange={(e) => patch({ language: e.target.value as AppSettings['language'] })}
                >
                  <option value="system">{L('langSystem')}</option>
                  <option value="zh-CN">{L('langZhCN')}</option>
                  <option value="en">{L('langEn')}</option>
                </select>
              </div>

              <div className="prefs-row">
                <span>{L('prefRefreshInterval')}</span>
                <select
                  className="form-select"
                  style={{ width: 220 }}
                  value={settings.refreshIntervalMinutes}
                  onChange={(e) =>
                    patch({ refreshIntervalMinutes: Number(e.target.value) as RefreshIntervalMinutes })
                  }
                >
                  <option value={0}>{L('refreshManually')}</option>
                  <option value={30}>{L('refresh30m')}</option>
                  <option value={60}>{L('refresh1h')}</option>
                  <option value={120}>{L('refresh2h')}</option>
                  <option value={240}>{L('refresh4h')}</option>
                  <option value={480}>{L('refresh8h')}</option>
                </select>
              </div>

              <label className="prefs-check">
                <input
                  type="checkbox"
                  checked={settings.openInBrowserInBackground}
                  onChange={(e) => patch({ openInBrowserInBackground: e.target.checked })}
                />
                <span>{L('openLinksInBackground')}</span>
              </label>
            </div>

            <div className="prefs-section">
              <div className="prefs-section-title">{L('prefUnreadCountDisplay')}</div>
              {(['count', 'dot', 'hidden'] as const).map((mode) => (
                <label key={mode} className="prefs-check">
                  <input
                    type="radio"
                    name="unreadCountDisplay"
                    checked={settings.unreadCountDisplay === mode}
                    onChange={() => patch({ unreadCountDisplay: mode })}
                  />
                  <span>
                    {mode === 'count'
                      ? L('unreadDisplayCount')
                      : mode === 'dot'
                        ? L('unreadDisplayDot')
                        : L('unreadDisplayHidden')}
                  </span>
                </label>
              ))}
            </div>
          </>
        )}

        {/* ==================== ACCOUNTS (inc. Google Drive Sync) ==================== */}
        {tab === 'accounts' && (
          <div style={{ display: 'flex', gap: 14, height: '100%', minHeight: 400 }}>
            {/* Left Account List */}
            <div
              style={{
                width: 200,
                display: 'flex',
                flexDirection: 'column',
                border: '1px solid var(--border-hairline)',
                borderRadius: 9,
                background: 'var(--bg-elevated)',
                overflow: 'hidden'
              }}
            >
              <div style={{ flex: 1, overflowY: 'auto', padding: 6 }}>
                {accounts.map((acc) => (
                  <div
                    key={acc.id}
                    className={`sidebar-row ${!showAddAccount && selectedAccount?.id === acc.id ? 'selected' : ''}`}
                    style={{ height: 34, padding: '0 8px', gap: 8 }}
                    onClick={() => {
                      setShowAddAccount(false)
                      setSelectedAccountId(acc.id)
                      setAccountMsg(null)
                    }}
                  >
                    {acc.type === 'onMyPC' ? (
                      <HardDrive size={15} />
                    ) : acc.type === 'googleDrive' ? (
                      <Cloud size={15} color="var(--nnw-accent)" />
                    ) : (
                      <Server size={15} />
                    )}
                    <span className="sidebar-label" style={{ opacity: acc.isActive ? 1 : 0.5 }}>
                      {acc.name}
                    </span>
                  </div>
                ))}
              </div>
              <div
                style={{
                  borderTop: '1px solid var(--border-hairline)',
                  padding: 6,
                  display: 'flex',
                  gap: 6
                }}
              >
                <button
                  className="btn btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => {
                    setShowAddAccount(true)
                    setAccountMsg(null)
                  }}
                >
                  <Plus size={13} />
                  {L('addAccount')}
                </button>
              </div>
            </div>

            {/* Right Detail or Add Form */}
            <div style={{ flex: 1, overflowY: 'auto' }}>
              {showAddAccount ? (
                <form className="prefs-section" onSubmit={handleCreateAccount}>
                  <div className="prefs-section-title">{L('addAccount')}</div>
                  <div className="form-grid" style={{ gridTemplateColumns: '130px 1fr' }}>
                    <label className="form-label">{L('accountTypeLabel')}</label>
                    <select
                      className="form-select"
                      value={newType}
                      onChange={(e) => setNewType(e.target.value as AccountType)}
                    >
                      {ALL_ACCOUNT_TYPES.map((tp) => (
                        <option key={tp} value={tp}>
                          {locale === 'zh-CN'
                            ? ACCOUNT_TYPE_META[tp].defaultNameZh
                            : ACCOUNT_TYPE_META[tp].defaultNameEn}
                          {tp === 'googleDrive' ? ' (Replaces iCloud)' : ''}
                        </option>
                      ))}
                    </select>

                    <label className="form-label">{L('accountName')}</label>
                    <input
                      className="form-input"
                      placeholder={ACCOUNT_TYPE_META[newType].defaultNameEn}
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                    />

                    {newType === 'googleDrive' && (
                      <>
                        <label className="form-label">{L('googleDriveModeLabel')}</label>
                        <select
                          className="form-select"
                          value={gdMode}
                          onChange={(e) => setGdMode(e.target.value as GoogleDriveSyncMode)}
                        >
                          <option value="localFolder">{L('googleDriveModeLocal')}</option>
                          <option value="oauth">{L('googleDriveModeOAuth')}</option>
                        </select>

                        {gdMode === 'localFolder' ? (
                          <>
                            <label className="form-label">{L('googleDriveLocalFolder')}</label>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <input
                                className="form-input"
                                placeholder="G:\My Drive\NetNewsWireSync"
                                value={gdLocalFolder}
                                onChange={(e) => setGdLocalFolder(e.target.value)}
                              />
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={async () => {
                                  const dir = await window.nnw.pickDirectory()
                                  if (dir) setGdLocalFolder(dir)
                                }}
                              >
                                <FolderOpen size={13} />
                              </button>
                            </div>
                          </>
                        ) : (
                          <>
                            <label className="form-label">{L('googleDriveClientId')}</label>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <input
                                className="form-input"
                                placeholder="xxx.apps.googleusercontent.com"
                                value={gdClientId}
                                onChange={(e) => setGdClientId(e.target.value)}
                              />
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={async () => {
                                  const c = await window.nnw.importGoogleCredentials()
                                  if (c) {
                                    setGdClientId(c.clientId)
                                    setGdClientSecret(c.clientSecret || '')
                                  }
                                }}
                              >
                                JSON
                              </button>
                            </div>
                            <label className="form-label">{L('googleDriveClientSecret')}</label>
                            <input
                              className="form-input"
                              type="password"
                              value={gdClientSecret}
                              onChange={(e) => setGdClientSecret(e.target.value)}
                            />
                          </>
                        )}
                      </>
                    )}

                    {(newType === 'freshRSS' || newType === 'miniflux') && (
                      <>
                        <label className="form-label">{L('serverUrlLabel')}</label>
                        <input
                          className="form-input"
                          placeholder={
                            newType === 'freshRSS'
                              ? 'https://your-freshrss.example/api/greader.php'
                              : 'https://your-miniflux.example'
                          }
                          value={newServerUrl}
                          onChange={(e) => setNewServerUrl(e.target.value)}
                        />
                      </>
                    )}

                    {(newType === 'feedbin' ||
                      newType === 'freshRSS' ||
                      newType === 'inoreader' ||
                      newType === 'bazQux' ||
                      newType === 'theOldReader' ||
                      newType === 'newsBlur' ||
                      newType === 'miniflux') && (
                      <>
                        <label className="form-label">{L('usernameLabel')}</label>
                        <input
                          className="form-input"
                          value={newUsername}
                          onChange={(e) => setNewUsername(e.target.value)}
                        />
                        <label className="form-label">{L('passwordLabel')}</label>
                        <input
                          className="form-input"
                          type="password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                        />
                      </>
                    )}

                    {(newType === 'miniflux' || newType === 'feedly') && (
                      <>
                        <label className="form-label">{L('apiKeyLabel')}</label>
                        <input
                          className="form-input"
                          type="password"
                          value={newApiKey}
                          onChange={(e) => setNewApiKey(e.target.value)}
                        />
                      </>
                    )}
                  </div>

                  {newType === 'googleDrive' && (
                    <p className="help-note">
                      {gdMode === 'localFolder' ? L('googleDriveLocalHelp') : L('googleDriveOAuthHelp')}
                    </p>
                  )}

                  {accountMsg && (
                    <div className={accountMsg.kind === 'err' ? 'error-text' : 'success-text'} style={{ marginTop: 8 }}>
                      {accountMsg.text}
                    </div>
                  )}

                  <div className="modal-actions" style={{ marginTop: 14 }}>
                    <button type="button" className="btn" onClick={() => setShowAddAccount(false)}>
                      {L('cancel')}
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={busy}>
                      {L('add')}
                    </button>
                  </div>
                </form>
              ) : selectedAccount ? (
                <div className="prefs-section">
                  <div className="prefs-row">
                    <strong>{selectedAccount.name}</strong>
                    <span className="badge-pill" style={{ background: 'var(--nnw-accent-soft)', color: 'var(--nnw-accent)' }}>
                      {ACCOUNT_TYPE_META[selectedAccount.type].defaultNameEn}
                    </span>
                  </div>

                  <label className="prefs-check">
                    <input
                      type="checkbox"
                      checked={selectedAccount.isActive}
                      onChange={(e) => {
                        void window.nnw.updateAccount(selectedAccount.id, { isActive: e.target.checked })
                      }}
                    />
                    <span>{L('accountActive')}</span>
                  </label>

                  <div className="form-grid" style={{ gridTemplateColumns: '112px 1fr', marginTop: 8 }}>
                    <label className="form-label">{L('accountName')}</label>
                    <input
                      className="form-input"
                      defaultValue={selectedAccount.name}
                      key={selectedAccount.id}
                      onBlur={(e) => {
                        const v = e.target.value.trim()
                        if (v && v !== selectedAccount.name) {
                          void window.nnw.updateAccount(selectedAccount.id, { name: v })
                        }
                      }}
                    />
                  </div>

                  {/* Google Drive Configuration Panel */}
                  {selectedAccount.type === 'googleDrive' && (
                    <div
                      style={{
                        marginTop: 14,
                        paddingTop: 12,
                        borderTop: '1px solid var(--border-hairline)'
                      }}
                    >
                      <div className="prefs-section-title">{L('googleDriveSectionTitle')}</div>
                      <div className="form-grid" style={{ gridTemplateColumns: '112px 1fr' }}>
                        <label className="form-label">{L('googleDriveModeLabel')}</label>
                        <select
                          className="form-select"
                          value={selectedAccount.credentials?.googleDrive?.mode ?? 'localFolder'}
                          onChange={(e) =>
                            void updateSelectedGoogleDrive({ mode: e.target.value as GoogleDriveSyncMode })
                          }
                        >
                          <option value="localFolder">{L('googleDriveModeLocal')}</option>
                          <option value="oauth">{L('googleDriveModeOAuth')}</option>
                        </select>

                        {(selectedAccount.credentials?.googleDrive?.mode ?? 'localFolder') === 'localFolder' ? (
                          <>
                            <label className="form-label">{L('googleDriveLocalFolder')}</label>
                            <div style={{ display: 'flex', gap: 6, minWidth: 0 }}>
                              <input
                                className="form-input"
                                style={{ flex: 1, minWidth: 0 }}
                                value={selectedAccount.credentials?.googleDrive?.localSyncFolderPath || ''}
                                onChange={(e) =>
                                  void updateSelectedGoogleDrive({ localSyncFolderPath: e.target.value })
                                }
                              />
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={async () => {
                                  const dir = await window.nnw.pickDirectory()
                                  if (dir) await updateSelectedGoogleDrive({ localSyncFolderPath: dir })
                                }}
                              >
                                {L('googleDrivePickFolder')}
                              </button>
                            </div>
                          </>
                        ) : (
                          <>
                            <label className="form-label">{L('googleDriveClientId')}</label>
                            <input
                              className="form-input"
                              value={selectedAccount.credentials?.googleDrive?.clientId || ''}
                              onChange={(e) => void updateSelectedGoogleDrive({ clientId: e.target.value })}
                            />
                            <label className="form-label">{L('googleDriveClientSecret')}</label>
                            <input
                              className="form-input"
                              type="password"
                              value={selectedAccount.credentials?.googleDrive?.clientSecret || ''}
                              onChange={(e) => void updateSelectedGoogleDrive({ clientSecret: e.target.value })}
                            />
                          </>
                        )}
                      </div>

                      {(selectedAccount.credentials?.googleDrive?.mode ?? 'localFolder') === 'localFolder' ? (
                        <p className="help-note" style={{ marginTop: 10 }}>
                          {L('googleDriveLocalHelp')}
                        </p>
                      ) : (
                        <>
                          <label className="prefs-check" style={{ marginTop: 8 }}>
                            <input
                              type="checkbox"
                              checked={selectedAccount.credentials?.googleDrive?.useAppDataFolder !== false}
                              onChange={(e) =>
                                void updateSelectedGoogleDrive({ useAppDataFolder: e.target.checked })
                              }
                            />
                            <span>{L('googleDriveAppData')}</span>
                          </label>
                          <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                            <button type="button" className="btn btn-sm" onClick={handleImportCredsForExisting}>
                              {L('googleDriveImportCredentials')}
                            </button>
                            {selectedAccount.credentials?.googleDrive?.accessToken ? (
                              <button
                                type="button"
                                className="btn btn-sm btn-danger"
                                onClick={() => void window.nnw.disconnectGoogleDrive(selectedAccount.id)}
                              >
                                {L('googleDriveDisconnect')}
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                disabled={busy || !selectedAccount.credentials?.googleDrive?.clientId}
                                onClick={handleAuthorizeExisting}
                              >
                                {L('googleDriveAuthorize')}
                              </button>
                            )}
                          </div>
                          <div style={{ marginTop: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
                            {selectedAccount.credentials?.googleDrive?.accessToken
                              ? L('googleDriveConnectedAs', {
                                  email: selectedAccount.credentials.googleDrive.userEmail || 'Google'
                                })
                              : L('googleDriveNotConnected')}
                          </div>
                          <p className="help-note">{L('googleDriveOAuthHelp')}</p>
                        </>
                      )}
                    </div>
                  )}

                  {accountMsg && (
                    <div className={accountMsg.kind === 'err' ? 'error-text' : 'success-text'} style={{ marginTop: 8 }}>
                      {accountMsg.text}
                    </div>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 16 }}>
                    <button
                      className="btn"
                      onClick={() => void window.nnw.syncAccount(selectedAccount.id)}
                    >
                      <RefreshCw size={13} />
                      {L('syncAccountNow')}
                    </button>
                    {accounts.length > 1 && (
                      <button
                        className="btn btn-danger"
                        onClick={() => {
                          if (window.confirm(L('confirmDeleteAccount', { name: selectedAccount.name }))) {
                            void window.nnw.deleteAccount(selectedAccount.id)
                            setSelectedAccountId(null)
                          }
                        }}
                      >
                        <Trash2 size={13} />
                        {L('removeAccount')}
                      </button>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        )}

        {/* ==================== APPEARANCE ==================== */}
        {tab === 'appearance' && (
          <>
            <div className="prefs-section">
              <div className="prefs-row">
                <span>{L('prefColorPalette')}</span>
                <select
                  className="form-select"
                  style={{ width: 200 }}
                  value={settings.colorPalette}
                  onChange={(e) => patch({ colorPalette: e.target.value as AppSettings['colorPalette'] })}
                >
                  <option value="automatic">{L('paletteAutomatic')}</option>
                  <option value="light">{L('paletteLight')}</option>
                  <option value="dark">{L('paletteDark')}</option>
                </select>
              </div>
              <label className="prefs-check">
                <input
                  type="checkbox"
                  checked={settings.grayscaleIcons}
                  onChange={(e) => patch({ grayscaleIcons: e.target.checked })}
                />
                <span>{L('prefGrayscaleIcons')}</span>
              </label>
            </div>

            <div className="prefs-section">
              <div className="prefs-section-title">{L('prefSidebarSection')}</div>
              <label className="prefs-check">
                <input
                  type="checkbox"
                  checked={settings.sidebarShowsIcons}
                  onChange={(e) => patch({ sidebarShowsIcons: e.target.checked })}
                />
                <span>{L('prefSidebarShowIcons')}</span>
              </label>
              <div className="prefs-row">
                <span>{L('prefSidebarTextSize')}</span>
                <select
                  className="form-select"
                  style={{ width: 200 }}
                  value={settings.sidebarTextSize}
                  onChange={(e) => patch({ sidebarTextSize: e.target.value as AppSettings['sidebarTextSize'] })}
                >
                  <option value="system">{L('sizeSystem')}</option>
                  <option value="small">{L('sizeSmall')}</option>
                  <option value="medium">{L('sizeMedium')}</option>
                  <option value="large">{L('sizeLarge')}</option>
                  <option value="extraLarge">{L('sizeXLarge')}</option>
                  <option value="extraExtraLarge">{L('sizeXXLarge')}</option>
                </select>
              </div>
              <div style={{ marginTop: 8 }}>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 4 }}>{L('prefSmartFeeds')}</div>
                <div style={{ display: 'flex', gap: 16 }}>
                  <label className="prefs-check">
                    <input
                      type="checkbox"
                      checked={settings.showTodayFeed}
                      onChange={(e) => patch({ showTodayFeed: e.target.checked })}
                    />
                    <span>{L('today')}</span>
                  </label>
                  <label className="prefs-check">
                    <input
                      type="checkbox"
                      checked={settings.showUnreadFeed}
                      onChange={(e) => patch({ showUnreadFeed: e.target.checked })}
                    />
                    <span>{L('allUnread')}</span>
                  </label>
                  <label className="prefs-check">
                    <input
                      type="checkbox"
                      checked={settings.showStarredFeed}
                      onChange={(e) => patch({ showStarredFeed: e.target.checked })}
                    />
                    <span>{L('starred')}</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="prefs-section">
              <div className="prefs-section-title">{L('prefArticleSection')}</div>
              <div className="prefs-row">
                <span>{L('prefArticleTextSize')}</span>
                <select
                  className="form-select"
                  style={{ width: 200 }}
                  value={settings.articleTextSize}
                  onChange={(e) => patch({ articleTextSize: e.target.value as AppSettings['articleTextSize'] })}
                >
                  <option value="small">{L('sizeSmall')}</option>
                  <option value="medium">{L('sizeMedium')}</option>
                  <option value="large">{L('sizeLarge')}</option>
                  <option value="xlarge">{L('sizeXLarge')}</option>
                  <option value="xxlarge">{L('sizeXXLarge')}</option>
                </select>
              </div>
              <div className="prefs-row">
                <span>{L('prefArticleTheme')}</span>
                <select
                  className="form-select"
                  style={{ width: 200 }}
                  value={settings.currentThemeName}
                  onChange={(e) => patch({ currentThemeName: e.target.value })}
                >
                  {themes.map((th) => (
                    <option key={th.name} value={th.name}>
                      {th.name}
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button className="btn btn-sm" onClick={() => void window.nnw.openThemesFolder()}>
                  {L('prefOpenThemesFolder')}
                </button>
                <button
                  className="btn btn-sm"
                  onClick={async () => {
                    const installed = await window.nnw.installTheme()
                    if (installed) {
                      const next = await window.nnw.listThemes()
                      setThemes(next)
                      patch({ currentThemeName: installed.name })
                    }
                  }}
                >
                  {L('prefInstallTheme')}
                </button>
              </div>
              <label className="prefs-check" style={{ marginTop: 8 }}>
                <input
                  type="checkbox"
                  checked={settings.articleContentJavascriptEnabled}
                  onChange={(e) => patch({ articleContentJavascriptEnabled: e.target.checked })}
                />
                <span>{L('prefEnableJS')}</span>
              </label>
            </div>
          </>
        )}

        {/* ==================== TIMELINE (NetNewsWire 7.3 Exact Parity) ==================== */}
        {tab === 'timeline' && (
          <>
            <div className="prefs-section">
              <div className="prefs-row">
                <span>{L('prefTimelineIcons')}</span>
                <select
                  className="form-select"
                  style={{ width: 240 }}
                  value={settings.timelineFeedIconsDisplay}
                  onChange={(e) =>
                    patch({ timelineFeedIconsDisplay: e.target.value as AppSettings['timelineFeedIconsDisplay'] })
                  }
                >
                  <option value="automatic">{L('iconsAutomatic')}</option>
                  <option value="always">{L('iconsAlways')}</option>
                  <option value="never">{L('iconsNever')}</option>
                </select>
              </div>
              <div className="prefs-row">
                <span>{L('prefTimelineIconSize')}</span>
                <select
                  className="form-select"
                  style={{ width: 240 }}
                  value={settings.timelineIconSize}
                  onChange={(e) => patch({ timelineIconSize: e.target.value as AppSettings['timelineIconSize'] })}
                >
                  <option value="small">{L('sizeSmall')}</option>
                  <option value="medium">{L('sizeMedium')}</option>
                  <option value="large">{L('sizeLarge')}</option>
                </select>
              </div>
              <div className="prefs-row">
                <span>{L('prefTimelineThumbnails')}</span>
                <select
                  className="form-select"
                  style={{ width: 240 }}
                  value={settings.timelineThumbnailsDisplay}
                  onChange={(e) =>
                    patch({
                      timelineThumbnailsDisplay: e.target.value as AppSettings['timelineThumbnailsDisplay']
                    })
                  }
                >
                  <option value="none">{L('thumbNone')}</option>
                  <option value="small">{L('thumbSmall')}</option>
                  <option value="large">{L('thumbLarge')}</option>
                </select>
              </div>
              <div className="prefs-row">
                <span>{L('prefTimelineTextSize')}</span>
                <select
                  className="form-select"
                  style={{ width: 240 }}
                  value={settings.timelineTextSize}
                  onChange={(e) => patch({ timelineTextSize: e.target.value as AppSettings['timelineTextSize'] })}
                >
                  <option value="small">{L('sizeSmall')}</option>
                  <option value="medium">{L('sizeMedium')}</option>
                  <option value="large">{L('sizeLarge')}</option>
                  <option value="extraLarge">{L('sizeXLarge')}</option>
                  <option value="extraExtraLarge">{L('sizeXXLarge')}</option>
                </select>
              </div>
            </div>

            <div className="prefs-section">
              <div className="prefs-section-title">{L('prefTimelineRows')}</div>
              <div className="prefs-row">
                <label className="prefs-check">
                  <input
                    type="radio"
                    name="timelineRowsMode"
                    checked={!settings.timelineShowFullTitles}
                    onChange={() => patch({ timelineShowFullTitles: false })}
                  />
                  <span>{L('prefTitleAndSummary')}</span>
                </label>
                <select
                  className="form-select"
                  style={{ width: 80 }}
                  disabled={settings.timelineShowFullTitles}
                  value={settings.timelineNumberOfLines}
                  onChange={(e) => patch({ timelineNumberOfLines: Number(e.target.value) })}
                >
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
              <label className="prefs-check">
                <input
                  type="radio"
                  name="timelineRowsMode"
                  checked={settings.timelineShowFullTitles}
                  onChange={() => patch({ timelineShowFullTitles: true })}
                />
                <span>{L('prefFullTitles')}</span>
              </label>
            </div>

            <div className="prefs-section">
              <label className="prefs-check">
                <input
                  type="checkbox"
                  checked={settings.timelineShowSeparators}
                  onChange={(e) => patch({ timelineShowSeparators: e.target.checked })}
                />
                <span>{L('prefShowSeparators')}</span>
              </label>
              <label className="prefs-check">
                <input
                  type="checkbox"
                  checked={settings.timelineFadeReadArticles}
                  onChange={(e) => patch({ timelineFadeReadArticles: e.target.checked })}
                />
                <span>{L('prefFadeReadArticles')}</span>
              </label>
              <label className="prefs-check">
                <input
                  type="checkbox"
                  checked={settings.timelineFeedNameAndDateAboveTitle}
                  onChange={(e) => patch({ timelineFeedNameAndDateAboveTitle: e.target.checked })}
                />
                <span>{L('prefFeedAndDateAbove')}</span>
              </label>
            </div>
          </>
        )}

        {/* ==================== ADVANCED ==================== */}
        {tab === 'advanced' && (
          <div className="prefs-section">
            <label className="prefs-check">
              <input
                type="checkbox"
                checked={settings.feedDoubleClickMarkAsRead}
                onChange={(e) => patch({ feedDoubleClickMarkAsRead: e.target.checked })}
              />
              <span>{L('prefDoubleClickMarkRead')}</span>
            </label>
            <label className="prefs-check">
              <input
                type="checkbox"
                checked={settings.suppressSyncOnLaunch}
                onChange={(e) => patch({ suppressSyncOnLaunch: e.target.checked })}
              />
              <span>{L('prefSuppressSyncOnLaunch')}</span>
            </label>
            <label className="prefs-check">
              <input
                type="checkbox"
                checked={settings.webInspectorEnabled}
                onChange={(e) => patch({ webInspectorEnabled: e.target.checked })}
              />
              <span>{L('prefWebInspector')}</span>
            </label>
            <label className="prefs-check">
              <input
                type="checkbox"
                checked={settings.showDebugMenu}
                onChange={(e) => patch({ showDebugMenu: e.target.checked })}
              />
              <span>{L('prefShowDebugMenu')}</span>
            </label>
            <label className="prefs-check">
              <input
                type="checkbox"
                checked={settings.checkTestBuilds}
                onChange={(e) => patch({ checkTestBuilds: e.target.checked })}
              />
              <span>{L('prefCheckTestBuilds')}</span>
            </label>
          </div>
        )}
      </div>
    </div>
  )
}
