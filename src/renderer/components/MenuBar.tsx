import React, { useEffect, useRef, useState } from 'react'
import { Check, Minus, Square, X } from 'lucide-react'
import { t, type ResolvedLocale } from '@shared/i18n'
import type { AppSettings, AuxWindowKind } from '@shared/types'

interface MenuActionItem {
  type?: 'item' | 'separator'
  label?: string
  shortcut?: string
  checked?: boolean
  disabled?: boolean
  onClick?: () => void
}

interface MenuBarProps {
  locale: ResolvedLocale
  settings: AppSettings
  windowTitle: string
  onCommand: (cmd: string, payload?: unknown) => void
  onUpdateSettings: (patch: Partial<AppSettings>) => void
  onOpenAux: (kind: AuxWindowKind) => void
}

export const MenuBar: React.FC<MenuBarProps> = ({
  locale,
  settings,
  windowTitle,
  onCommand,
  onUpdateSettings,
  onOpenAux
}) => {
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  const [menuPos, setMenuPos] = useState<{ left: number; top: number }>({ left: 0, top: 29 })
  const barRef = useRef<HTMLDivElement>(null)
  const L = (k: Parameters<typeof t>[1]) => t(locale, k)

  useEffect(() => {
    if (!openMenu) return
    const onDown = (e: MouseEvent) => {
      if (barRef.current && barRef.current.contains(e.target as Node)) return
      setOpenMenu(null)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [openMenu])

  const menus: Array<{ id: string; label: string; items: MenuActionItem[] }> = [
    {
      id: 'file',
      label: L('menuFile'),
      items: [
        { label: L('newFeed'), shortcut: 'Ctrl+N', onClick: () => onCommand('newFeed') },
        { label: L('newFolder'), shortcut: 'Ctrl+Shift+N', onClick: () => onCommand('newFolder') },
        { label: L('newWindow'), shortcut: 'Ctrl+Alt+N', onClick: () => void window.nnw.newMainWindow() },
        { type: 'separator' },
        { label: L('refresh'), shortcut: 'Ctrl+R', onClick: () => onCommand('refresh') },
        { type: 'separator' },
        { label: L('importOPML'), onClick: () => onCommand('importOpml') },
        { label: L('exportOPML'), shortcut: 'Ctrl+E', onClick: () => onCommand('exportOpml') },
        { type: 'separator' },
        { label: L('preferences'), shortcut: 'Ctrl+,', onClick: () => onOpenAux('preferences') },
        { type: 'separator' },
        { label: L('closeWindow'), shortcut: 'Ctrl+W', onClick: () => void window.nnw.windowControl('close') }
      ]
    },
    {
      id: 'edit',
      label: L('menuEdit'),
      items: [
        { label: L('undo'), shortcut: 'Ctrl+Z', onClick: () => onCommand('undo') },
        { label: L('redo'), shortcut: 'Ctrl+Shift+Z', onClick: () => onCommand('redo') },
        { type: 'separator' },
        { label: L('copyArticleUrl'), shortcut: 'Ctrl+Shift+C', onClick: () => onCommand('copyArticleUrl') },
        { label: L('copyExternalUrl'), shortcut: 'Ctrl+Alt+C', onClick: () => onCommand('copyExternalUrl') },
        { type: 'separator' },
        { label: L('articleSearch'), shortcut: 'Ctrl+Alt+F', onClick: () => onCommand('focusSearch') },
        { label: L('findInArticle'), shortcut: 'Ctrl+F', onClick: () => onCommand('findInArticle') }
      ]
    },
    {
      id: 'view',
      label: L('menuView'),
      items: [
        {
          label: settings.showSidebar ? L('hideSidebar') : L('showSidebar'),
          shortcut: 'Ctrl+Shift+S',
          onClick: () => onUpdateSettings({ showSidebar: !settings.showSidebar })
        },
        {
          label: L('hideReadFeeds'),
          shortcut: 'Ctrl+Shift+F',
          checked: settings.hideReadFeeds,
          onClick: () => onUpdateSettings({ hideReadFeeds: !settings.hideReadFeeds })
        },
        { type: 'separator' },
        {
          label: `${L('sortArticlesBy')}: ${L('sortDate')}`,
          checked: settings.timelineSortKey === 'date',
          onClick: () => onUpdateSettings({ timelineSortKey: 'date' })
        },
        {
          label: `${L('sortArticlesBy')}: ${L('sortFeed')}`,
          checked: settings.timelineSortKey === 'feed',
          onClick: () => onUpdateSettings({ timelineSortKey: 'feed' })
        },
        {
          label: `${L('sortArticlesBy')}: ${L('sortTitle')}`,
          checked: settings.timelineSortKey === 'title',
          onClick: () => onUpdateSettings({ timelineSortKey: 'title' })
        },
        {
          label: `${L('sortArticlesBy')}: ${L('sortUnread')}`,
          checked: settings.timelineSortKey === 'unread',
          onClick: () => onUpdateSettings({ timelineSortKey: 'unread' })
        },
        {
          label: `${L('sortArticlesBy')}: ${L('sortStarred')}`,
          checked: settings.timelineSortKey === 'starred',
          onClick: () => onUpdateSettings({ timelineSortKey: 'starred' })
        },
        {
          label: settings.timelineSortDirection === 'descending' ? L('sortDescending') : L('sortAscending'),
          onClick: () =>
            onUpdateSettings({
              timelineSortDirection: settings.timelineSortDirection === 'descending' ? 'ascending' : 'descending'
            })
        },
        {
          label: L('groupByFeed'),
          checked: settings.timelineGroupByFeed,
          onClick: () => onUpdateSettings({ timelineGroupByFeed: !settings.timelineGroupByFeed })
        },
        { type: 'separator' },
        { label: L('cleanUpArticles'), shortcut: "Ctrl+'", onClick: () => onCommand('cleanUp') },
        {
          label: L('hideReadArticles'),
          shortcut: 'Ctrl+Shift+H',
          checked: settings.hideReadArticles,
          onClick: () => onUpdateSettings({ hideReadArticles: !settings.hideReadArticles })
        },
        { type: 'separator' },
        {
          label: L('useColumnLayout'),
          checked: settings.useColumnLayout,
          onClick: () => onUpdateSettings({ useColumnLayout: !settings.useColumnLayout })
        },
        {
          label: L('showStatusBar'),
          checked: settings.showStatusBar,
          onClick: () => onUpdateSettings({ showStatusBar: !settings.showStatusBar })
        },
        {
          label: L('showThemeMenuInStatusBar'),
          checked: settings.showStatusBarThemeMenu,
          onClick: () => onUpdateSettings({ showStatusBarThemeMenu: !settings.showStatusBarThemeMenu })
        },
        {
          label: L('showToolbar'),
          checked: settings.showToolbar,
          onClick: () => onUpdateSettings({ showToolbar: !settings.showToolbar })
        }
      ]
    },
    {
      id: 'go',
      label: L('menuGo'),
      items: [
        { label: L('nextUnread'), shortcut: 'N / Ctrl+/', onClick: () => onCommand('nextUnread') },
        { type: 'separator' },
        { label: L('today'), shortcut: 'Ctrl+1', onClick: () => onCommand('gotoSmart', 'today') },
        { label: L('allUnread'), shortcut: 'Ctrl+2', onClick: () => onCommand('gotoSmart', 'unread') },
        { label: L('starred'), shortcut: 'Ctrl+3', onClick: () => onCommand('gotoSmart', 'starred') }
      ]
    },
    {
      id: 'article',
      label: L('menuArticle'),
      items: [
        { label: L('markAsRead'), shortcut: 'R / U', onClick: () => onCommand('toggleRead') },
        { label: L('markAllAsRead'), shortcut: 'K', onClick: () => onCommand('markAllAsRead') },
        { label: L('markAboveAsRead'), shortcut: 'Ctrl+Alt+K', onClick: () => onCommand('markAboveAsRead') },
        { label: L('markBelowAsRead'), shortcut: 'Ctrl+Shift+K', onClick: () => onCommand('markBelowAsRead') },
        { label: L('markOlderAsRead'), shortcut: 'O', onClick: () => onCommand('markOlderAsRead') },
        { type: 'separator' },
        { label: L('markAsStarred'), shortcut: 'S', onClick: () => onCommand('toggleStarred') },
        { type: 'separator' },
        { label: L('showReaderView'), shortcut: 'Ctrl+Shift+R', onClick: () => onCommand('toggleReaderView') },
        { label: L('openInBrowser'), shortcut: 'B / Enter', onClick: () => onCommand('openInBrowser') }
      ]
    },
    {
      id: 'window',
      label: L('menuWindow'),
      items: [
        { label: L('infoInspector'), shortcut: 'Ctrl+I', onClick: () => onOpenAux('inspector') },
        { type: 'separator' },
        { label: L('dinosaurs'), shortcut: 'Ctrl+6', onClick: () => onOpenAux('dinosaurs') },
        { label: L('currentActivity'), shortcut: 'Ctrl+7', onClick: () => onOpenAux('currentActivity') },
        { label: L('activityLog'), shortcut: 'Ctrl+8', onClick: () => onOpenAux('activityLog') },
        { label: L('errorLog'), shortcut: 'Ctrl+9', onClick: () => onOpenAux('errorLog') },
        { label: L('googleDriveStats'), onClick: () => onOpenAux('googleDriveStats') },
        { label: L('accountStats'), onClick: () => onOpenAux('accountStats') }
      ]
    },
    {
      id: 'help',
      label: L('menuHelp'),
      items: [
        { label: L('keyboardShortcuts'), onClick: () => onOpenAux('keyboardShortcuts') },
        { type: 'separator' },
        { label: L('addAppNewsFeed'), onClick: () => void window.nnw.addAppNewsFeed() },
        { label: L('openDataFolder'), onClick: () => void window.nnw.openDataFolder() },
        { label: L('openThemesFolder'), onClick: () => void window.nnw.openThemesFolder() },
        { type: 'separator' },
        { label: 'NetNewsWire Website', onClick: () => void window.nnw.openExternal('https://netnewswire.com/') },
        { label: 'GitHub Repository', onClick: () => void window.nnw.openExternal('https://github.com/Ranchero-Software/NetNewsWire') },
        { type: 'separator' },
        { label: L('aboutNetNewsWire'), onClick: () => onOpenAux('about') }
      ]
    }
  ]

  if (settings.showDebugMenu || settings.webInspectorEnabled) {
    menus.splice(menus.length - 1, 0, {
      id: 'debug',
      label: L('menuDebug'),
      items: [
        { label: 'Developer Tools', shortcut: 'F12', onClick: () => void window.nnw.openDevTools() },
        { label: L('openDataFolder'), onClick: () => void window.nnw.openDataFolder() }
      ]
    })
  }

  const handleOpen = (id: string, e: React.MouseEvent<HTMLButtonElement>) => {
    if (openMenu === id) {
      setOpenMenu(null)
      return
    }
    const rect = e.currentTarget.getBoundingClientRect()
    setMenuPos({ left: rect.left, top: rect.bottom + 2 })
    setOpenMenu(id)
  }

  const activeMenu = menus.find((m) => m.id === openMenu)

  return (
    <div className="menubar" ref={barRef}>
      <div className="menubar-brand" title="NetNewsWire">
        <svg className="menubar-brand-icon" viewBox="0 0 24 24" fill="none">
          <rect width="24" height="24" rx="5.5" fill="var(--nnw-accent)" />
          <circle cx="7.5" cy="16.5" r="2.1" fill="#fff" />
          <path d="M6.5 11.2c3.5 0 6.3 2.8 6.3 6.3" stroke="#fff" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M6.5 6.8c5.9 0 10.7 4.8 10.7 10.7" stroke="#fff" strokeWidth="2.1" strokeLinecap="round" />
        </svg>
      </div>
      <div className="menubar-items">
        {menus.map((m) => (
          <button
            key={m.id}
            className={`menubar-trigger ${openMenu === m.id ? 'open' : ''}`}
            onClick={(e) => handleOpen(m.id, e)}
            onMouseEnter={(e) => {
              if (openMenu && openMenu !== m.id) {
                const rect = e.currentTarget.getBoundingClientRect()
                setMenuPos({ left: rect.left, top: rect.bottom + 2 })
                setOpenMenu(m.id)
              }
            }}
          >
            {m.label}
          </button>
        ))}
      </div>
      <div className="menubar-spacer">{windowTitle}</div>
      <div className="window-controls">
        <button className="win-ctrl-btn" onClick={() => void window.nnw.windowControl('minimize')} aria-label="Minimize">
          <Minus size={13} />
        </button>
        <button className="win-ctrl-btn" onClick={() => void window.nnw.windowControl('maximize')} aria-label="Maximize">
          <Square size={11} />
        </button>
        <button className="win-ctrl-btn close" onClick={() => void window.nnw.windowControl('close')} aria-label="Close">
          <X size={14} />
        </button>
      </div>

      {activeMenu && (
        <div className="dropdown-menu" style={{ left: menuPos.left, top: menuPos.top }}>
          {activeMenu.items.map((item, idx) =>
            item.type === 'separator' ? (
              <div key={idx} className="dropdown-sep" />
            ) : (
              <button
                key={idx}
                className="dropdown-item"
                disabled={item.disabled}
                onClick={() => {
                  setOpenMenu(null)
                  item.onClick?.()
                }}
              >
                <span className="dropdown-item-left">
                  <span className="dropdown-check">{item.checked ? <Check size={12} /> : null}</span>
                  <span>{item.label}</span>
                </span>
                {item.shortcut && <span className="dropdown-shortcut">{item.shortcut}</span>}
              </button>
            )
          )}
        </div>
      )}
    </div>
  )
}
