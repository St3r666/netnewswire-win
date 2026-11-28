import React, { useState } from 'react'
import { t, type ResolvedLocale } from '@shared/i18n'
import type { SidebarTreeData } from '@shared/types'

interface OpmlModalProps {
  mode: 'import' | 'export'
  locale: ResolvedLocale
  tree: SidebarTreeData | null
  initialAccountId?: string
  onClose: () => void
}

export const OpmlModal: React.FC<OpmlModalProps> = ({
  mode,
  locale,
  tree,
  initialAccountId,
  onClose
}) => {
  const accounts = tree?.accounts ?? []
  const [accountId, setAccountId] = useState(initialAccountId || accounts[0]?.account.id || '')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const L = (k: Parameters<typeof t>[1]) => t(locale, k)

  const handleRun = async () => {
    if (!accountId) return
    setBusy(true)
    setStatus(null)
    try {
      if (mode === 'import') {
        const res = await window.nnw.importOpml(accountId)
        if (res) {
          onClose()
        }
      } else {
        const ok = await window.nnw.exportOpml(accountId)
        if (ok) onClose()
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal-sheet" onMouseDown={(e) => e.stopPropagation()}>
        <h3 className="modal-title">{mode === 'import' ? L('importOpmlTitle') : L('exportOpmlTitle')}</h3>
        <div className="form-grid">
          <label className="form-label">{L('accountLabel')}</label>
          <select className="form-select" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.account.id} value={a.account.id}>
                {a.account.name}
              </option>
            ))}
          </select>
        </div>
        {status && <div className="error-text">{status}</div>}
        <div className="modal-actions">
          <button className="btn" onClick={onClose}>
            {L('cancel')}
          </button>
          <button className="btn btn-primary" disabled={busy || !accountId} onClick={handleRun}>
            {mode === 'import' ? L('chooseFile') : L('exportFile')}
          </button>
        </div>
      </div>
    </div>
  )
}
