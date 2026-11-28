import React, { useEffect, useRef } from 'react'

export interface ContextMenuItem {
  type?: 'item' | 'separator'
  label?: string
  shortcut?: string
  disabled?: boolean
  danger?: boolean
  onClick?: () => void
}

interface ContextMenuProps {
  x: number
  y: number
  items: ContextMenuItem[]
  onClose: () => void
}

export const ContextMenu: React.FC<ContextMenuProps> = ({ x, y, items, onClose }) => {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current?.contains(e.target as Node)) return
      onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  const left = Math.min(x, window.innerWidth - 230)
  const top = Math.min(y, window.innerHeight - Math.min(items.length * 30 + 20, 360))

  return (
    <div ref={ref} className="dropdown-menu" style={{ left: Math.max(4, left), top: Math.max(4, top) }}>
      {items.map((item, idx) =>
        item.type === 'separator' ? (
          <div key={idx} className="dropdown-sep" />
        ) : (
          <button
            key={idx}
            className="dropdown-item"
            disabled={item.disabled}
            style={item.danger ? { color: 'var(--color-danger)' } : undefined}
            onClick={() => {
              onClose()
              item.onClick?.()
            }}
          >
            <span>{item.label}</span>
            {item.shortcut && <span className="dropdown-shortcut">{item.shortcut}</span>}
          </button>
        )
      )}
    </div>
  )
}
