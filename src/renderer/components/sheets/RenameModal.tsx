import React, { useState } from 'react'
import { t, type ResolvedLocale } from '@shared/i18n'

interface RenameModalProps {
  locale: ResolvedLocale
  initialName: string
  onConfirm: (newName: string) => Promise<void>
  onClose: () => void
}

export const RenameModal: React.FC<RenameModalProps> = ({ locale, initialName, onConfirm, onClose }) => {
  const [name, setName] = useState(initialName)
  const [busy, setBusy] = useState(false)
  const L = (k: Parameters<typeof t>[1]) => t(locale, k)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    try {
      await onConfirm(name.trim())
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form className="modal-sheet" onMouseDown={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <h3 className="modal-title">{L('renameTitle')}</h3>
        <div className="form-grid">
          <label className="form-label">{L('folderNameLabel')}</label>
          <input
            autoFocus
            type="text"
            className="form-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            {L('cancel')}
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>
            {L('save')}
          </button>
        </div>
      </form>
    </div>
  )
}
