import React, { useMemo, useState } from 'react'
import { t, type ResolvedLocale } from '@shared/i18n'
import type { DiscoveredFeed, SidebarTreeData } from '@shared/types'

interface AddFeedModalProps {
  locale: ResolvedLocale
  tree: SidebarTreeData | null
  initialAccountId?: string
  initialFolderId?: string | null
  onClose: () => void
  onAdded: () => void
}

export const AddFeedModal: React.FC<AddFeedModalProps> = ({
  locale,
  tree,
  initialAccountId,
  initialFolderId,
  onClose,
  onAdded
}) => {
  const accounts = tree?.accounts ?? []
  const [url, setUrl] = useState('')
  const [name, setName] = useState('')
  const [accountId, setAccountId] = useState(initialAccountId || accounts[0]?.account.id || '')
  const [folderId, setFolderId] = useState<string>(initialFolderId || '')
  const [discovered, setDiscovered] = useState<DiscoveredFeed[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const L = (k: Parameters<typeof t>[1]) => t(locale, k)

  const selectedAccountNode = useMemo(
    () => accounts.find((a) => a.account.id === accountId) ?? accounts[0],
    [accounts, accountId]
  )

  const handleDiscover = async () => {
    if (!url.trim()) return
    setBusy(true)
    setError(null)
    try {
      const results = await window.nnw.discoverFeeds(url.trim())
      setDiscovered(results)
      if (results.length > 0) {
        setUrl(results[0].url)
        if (!name.trim()) setName(results[0].title)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!url.trim() || !selectedAccountNode) return
    setBusy(true)
    setError(null)
    try {
      await window.nnw.addFeed({
        accountId: selectedAccountNode.account.id,
        url: url.trim(),
        title: name.trim() || undefined,
        folderId: folderId || null
      })
      onAdded()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form className="modal-sheet" onMouseDown={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <h3 className="modal-title">{L('addFeedTitle')}</h3>

        <div className="form-grid">
          <label className="form-label">{L('feedUrlLabel')}</label>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              autoFocus
              type="text"
              className="form-input"
              placeholder={L('feedUrlPlaceholder')}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            <button type="button" className="btn" disabled={busy || !url.trim()} onClick={handleDiscover}>
              {busy ? L('discovering') : L('discoverFeeds')}
            </button>
          </div>

          {discovered.length > 1 && (
            <>
              <label className="form-label">Feed:</label>
              <select
                className="form-select"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value)
                  const found = discovered.find((d) => d.url === e.target.value)
                  if (found) setName(found.title)
                }}
              >
                {discovered.map((d) => (
                  <option key={d.url} value={d.url}>
                    {d.title} ({d.type})
                  </option>
                ))}
              </select>
            </>
          )}

          <label className="form-label">{L('feedNameLabel')}</label>
          <input
            type="text"
            className="form-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />

          <label className="form-label">{L('accountLabel')}</label>
          <select
            className="form-select"
            value={selectedAccountNode?.account.id || ''}
            onChange={(e) => {
              setAccountId(e.target.value)
              setFolderId('')
            }}
          >
            {accounts.map((a) => (
              <option key={a.account.id} value={a.account.id}>
                {a.account.name}
              </option>
            ))}
          </select>

          <label className="form-label">{L('folderLabel')}</label>
          <select className="form-select" value={folderId} onChange={(e) => setFolderId(e.target.value)}>
            <option value="">{L('topLevel')}</option>
            {selectedAccountNode?.folders.map(({ folder }) => (
              <option key={folder.id} value={folder.id}>
                {folder.name}
              </option>
            ))}
          </select>
        </div>

        {error && <div className="error-text">{error}</div>}

        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            {L('cancel')}
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || !url.trim()}>
            {L('add')}
          </button>
        </div>
      </form>
    </div>
  )
}
