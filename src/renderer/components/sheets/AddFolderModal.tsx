import React, { useState } from 'react'
import { t, type ResolvedLocale } from '@shared/i18n'
import type { SidebarTreeData } from '@shared/types'

interface AddFolderModalProps {
  locale: ResolvedLocale
  tree: SidebarTreeData | null
  initialAccountId?: string
  onClose: () => void
  onAdded: () => void
}

export const AddFolderModal: React.FC<AddFolderModalProps> = ({
  locale,
  tree,
  initialAccountId,
  onClose,
  onAdded
}) => {
  const accounts = tree?.accounts ?? []
  const [name, setName] = useState('')
  const [accountId, setAccountId] = useState(initialAccountId || accounts[0]?.account.id || '')
  const [busy, setBusy] = useState(false)
  const L = (k: Parameters<typeof t>[1]) => t(locale, k)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !accountId) return
    setBusy(true)
    try {
      await window.nnw.addFolder(accountId, name.trim())
      onAdded()
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form className="modal-sheet" onMouseDown={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <h3 className="modal-title">{L('addFolderTitle')}</h3>
        <div className="form-grid">
          <label className="form-label">{L('folderNameLabel')}</label>
          <input
            autoFocus
            type="text"
            className="form-input"
            placeholder={L('folderNamePlaceholder')}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <label className="form-label">{L('accountLabel')}</label>
          <select className="form-select" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.account.id} value={a.account.id}>
                {a.account.name}
              </option>
            ))}
          </select>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            {L('cancel')}
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>
            {L('add')}
          </button>
        </div>
      </form>
    </div>
  )
}
