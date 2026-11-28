import React, { useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  CircleDot,
  Cloud,
  Folder,
  FolderOpen,
  HardDrive,
  Server,
  Star,
  Sun
} from 'lucide-react'
import { SIDEBAR_METRICS } from '@shared/defaults'
import { t, type ResolvedLocale } from '@shared/i18n'
import type {
  AccountRecord,
  AppSettings,
  FeedRecord,
  FolderRecord,
  SidebarSelection,
  SidebarTreeData
} from '@shared/types'
import { ContextMenu, type ContextMenuItem } from './ContextMenu'
import { FeedIcon } from './FeedIcon'

interface SidebarProps {
  locale: ResolvedLocale
  settings: AppSettings
  tree: SidebarTreeData | null
  selection: SidebarSelection
  focused: boolean
  expandedFolders: Record<string, boolean>
  sidebarRef: React.RefObject<HTMLDivElement | null>
  onFocus: () => void
  onSelect: (sel: SidebarSelection) => void
  onToggleFolder: (folderId: string) => void
  onMoveFeed: (feedId: string, accountId: string, folderId: string | null) => void
  onMarkSelectionRead: (sel: SidebarSelection) => void
  onOpenNewFeed: (accountId?: string, folderId?: string | null) => void
  onOpenNewFolder: (accountId?: string) => void
  onOpenRename: (target: { kind: 'feed'; feed: FeedRecord } | { kind: 'folder'; folder: FolderRecord }) => void
  onDeleteFeed: (feed: FeedRecord) => void
  onDeleteFolder: (folder: FolderRecord) => void
  onRefreshFeed: (feedId: string) => void
  onSyncAccount: (accountId: string) => void
  onOpenInspector: () => void
  onImportOpml: (accountId: string) => void
  onExportOpml: (accountId: string) => void
}

function isSameSelection(a: SidebarSelection, b: SidebarSelection): boolean {
  if (a.kind !== b.kind) return false
  if (a.kind === 'smart' && b.kind === 'smart') return a.smartId === b.smartId
  if (a.kind === 'account' && b.kind === 'account') return a.accountId === b.accountId
  if (a.kind === 'folder' && b.kind === 'folder') return a.folderId === b.folderId
  if (a.kind === 'feed' && b.kind === 'feed') return a.feedId === b.feedId
  return false
}

export const Sidebar: React.FC<SidebarProps> = ({
  locale,
  settings,
  tree,
  selection,
  focused,
  expandedFolders,
  sidebarRef,
  onFocus,
  onSelect,
  onToggleFolder,
  onMoveFeed,
  onMarkSelectionRead,
  onOpenNewFeed,
  onOpenNewFolder,
  onOpenRename,
  onDeleteFeed,
  onDeleteFolder,
  onRefreshFeed,
  onSyncAccount,
  onOpenInspector,
  onImportOpml,
  onExportOpml
}) => {
  const [collapsedAccounts, setCollapsedAccounts] = useState<Record<string, boolean>>({})
  const [dragOverId, setDragOverId] = useState<string | null>(null)
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null)

  const L = (k: Parameters<typeof t>[1]) => t(locale, k)
  const metrics = SIDEBAR_METRICS[settings.sidebarTextSize] ?? SIDEBAR_METRICS.system

  const renderUnreadBadge = (count: number) => {
    if (count <= 0 || settings.unreadCountDisplay === 'hidden') return null
    if (settings.unreadCountDisplay === 'dot') {
      return <span className="sidebar-unread-dot" />
    }
    return <span className="sidebar-unread-pill">{count.toLocaleString()}</span>
  }

  const renderAccountBadgeIcon = (acc: AccountRecord) => {
    if (acc.type === 'onMyPC') return <HardDrive size={12} />
    if (acc.type === 'googleDrive') return <Cloud size={12} />
    return <Server size={12} />
  }

  const openFeedMenu = (e: React.MouseEvent, feed: FeedRecord) => {
    e.preventDefault()
    onSelect({ kind: 'feed', accountId: feed.accountId, feedId: feed.id })
    setCtxMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        {
          label: L('markAllAsRead'),
          onClick: () => onMarkSelectionRead({ kind: 'feed', accountId: feed.accountId, feedId: feed.id })
        },
        { label: L('refresh'), onClick: () => onRefreshFeed(feed.id) },
        { type: 'separator' },
        {
          label: L('openHomePage'),
          disabled: !feed.homePageUrl,
          onClick: () => {
            if (feed.homePageUrl) void window.nnw.openExternal(feed.homePageUrl)
          }
        },
        {
          label: L('copyFeedUrl'),
          onClick: () => void navigator.clipboard.writeText(feed.url)
        },
        { type: 'separator' },
        { label: L('rename'), onClick: () => onOpenRename({ kind: 'feed', feed }) },
        { label: L('getInfo'), shortcut: 'Ctrl+I', onClick: onOpenInspector },
        { type: 'separator' },
        { label: L('delete'), danger: true, onClick: () => onDeleteFeed(feed) }
      ]
    })
  }

  const openFolderMenu = (e: React.MouseEvent, folder: FolderRecord) => {
    e.preventDefault()
    onSelect({ kind: 'folder', accountId: folder.accountId, folderId: folder.id })
    setCtxMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        {
          label: L('markAllAsRead'),
          onClick: () => onMarkSelectionRead({ kind: 'folder', accountId: folder.accountId, folderId: folder.id })
        },
        { label: L('newFeed'), onClick: () => onOpenNewFeed(folder.accountId, folder.id) },
        { type: 'separator' },
        { label: L('rename'), onClick: () => onOpenRename({ kind: 'folder', folder }) },
        { label: L('getInfo'), shortcut: 'Ctrl+I', onClick: onOpenInspector },
        { type: 'separator' },
        { label: L('delete'), danger: true, onClick: () => onDeleteFolder(folder) }
      ]
    })
  }

  const openAccountMenu = (e: React.MouseEvent, acc: AccountRecord) => {
    e.preventDefault()
    setCtxMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: L('syncNow'), onClick: () => onSyncAccount(acc.id) },
        {
          label: L('markAllAsRead'),
          onClick: () => onMarkSelectionRead({ kind: 'account', accountId: acc.id })
        },
        { type: 'separator' },
        { label: L('newFeed'), onClick: () => onOpenNewFeed(acc.id, null) },
        { label: L('newFolder'), onClick: () => onOpenNewFolder(acc.id) },
        { type: 'separator' },
        { label: L('importOPML'), onClick: () => onImportOpml(acc.id) },
        { label: L('exportOPML'), onClick: () => onExportOpml(acc.id) }
      ]
    })
  }

  const smartItems = [
    {
      id: 'today' as const,
      visible: settings.showTodayFeed,
      label: L('today'),
      count: tree?.smartCounts.today ?? 0,
      icon: <Sun size={metrics.iconSize - 3} color="#F59E0B" strokeWidth={2} />
    },
    {
      id: 'unread' as const,
      visible: settings.showUnreadFeed,
      label: L('allUnread'),
      count: tree?.smartCounts.unread ?? 0,
      icon: <CircleDot size={metrics.iconSize - 3} color="var(--nnw-accent)" strokeWidth={2.2} />
    },
    {
      id: 'starred' as const,
      visible: settings.showStarredFeed,
      label: L('starred'),
      count: tree?.smartCounts.starred ?? 0,
      icon: <Star size={metrics.iconSize - 3} color="var(--nnw-star)" fill="var(--nnw-star)" strokeWidth={1.8} />
    }
  ].filter((x) => x.visible)

  const rowStyle: React.CSSProperties = {
    height: metrics.rowHeight,
    fontSize: metrics.fontSize
  }

  const renderFeedRow = (feed: FeedRecord, indentPx: number) => {
    if (settings.hideReadFeeds && (feed.unreadCount ?? 0) === 0) {
      const selMatch = selection.kind === 'feed' && selection.feedId === feed.id
      if (!selMatch) return null
    }
    const sel: SidebarSelection = { kind: 'feed', accountId: feed.accountId, feedId: feed.id }
    const selected = isSameSelection(selection, sel)
    const displayName = feed.editedName || feed.title

    return (
      <div
        key={feed.id}
        className={`sidebar-row ${selected ? 'selected' : ''}`}
        style={{ ...rowStyle, paddingLeft: indentPx }}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('application/x-nnw-feed', feed.id)
          e.dataTransfer.effectAllowed = 'move'
        }}
        onClick={() => {
          onFocus()
          onSelect(sel)
        }}
        onDoubleClick={() => {
          if (settings.feedDoubleClickMarkAsRead) {
            onMarkSelectionRead(sel)
          }
        }}
        onContextMenu={(e) => openFeedMenu(e, feed)}
      >
        {settings.sidebarShowsIcons && (
          <span className="sidebar-icon-slot">
            <FeedIcon url={feed.iconUrl || feed.faviconUrl} size={metrics.iconSize - 2} title={displayName} />
          </span>
        )}
        <span className="sidebar-label" title={displayName}>
          {displayName}
        </span>
        {renderUnreadBadge(feed.unreadCount ?? 0)}
      </div>
    )
  }

  return (
    <aside
      ref={sidebarRef}
      tabIndex={0}
      className={`sidebar-pane ${focused ? 'focused' : ''}`}
      style={{ width: settings.sidebarWidth }}
      onFocus={onFocus}
      onMouseDown={onFocus}
    >
      <div className="sidebar-scroll">
        {/* Smart Feeds */}
        {smartItems.length > 0 && (
          <>
            <div className="sidebar-section-header">
              <span className="sidebar-section-title">{L('smartFeeds')}</span>
            </div>
            {smartItems.map((item) => {
              const sel: SidebarSelection = { kind: 'smart', smartId: item.id }
              const selected = isSameSelection(selection, sel)
              return (
                <div
                  key={item.id}
                  className={`sidebar-row ${selected ? 'selected' : ''}`}
                  style={{ ...rowStyle, paddingLeft: 10 }}
                  onClick={() => {
                    onFocus()
                    onSelect(sel)
                  }}
                >
                  <span className="sidebar-icon-slot sidebar-symbol">{item.icon}</span>
                  <span className="sidebar-label">{item.label}</span>
                  {renderUnreadBadge(item.count)}
                </div>
              )
            })}
          </>
        )}

        {/* Accounts & Hierarchy */}
        {tree?.accounts.map(({ account, unreadCount, folders, topLevelFeeds }) => {
          const isCollapsed = Boolean(collapsedAccounts[account.id])
          const accSel: SidebarSelection = { kind: 'account', accountId: account.id }
          const accSelected = isSameSelection(selection, accSel)

          return (
            <div key={account.id}>
              <div
                className={`sidebar-section-header ${dragOverId === `acc_${account.id}` ? 'drag-over' : ''}`}
                style={{
                  background: accSelected ? 'var(--nnw-accent-soft)' : undefined,
                  borderRadius: 6
                }}
                onClick={() => {
                  onFocus()
                  onSelect(accSel)
                }}
                onContextMenu={(e) => openAccountMenu(e, account)}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragOverId(`acc_${account.id}`)
                }}
                onDragLeave={() => setDragOverId(null)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragOverId(null)
                  const feedId = e.dataTransfer.getData('application/x-nnw-feed')
                  if (feedId) onMoveFeed(feedId, account.id, null)
                }}
              >
                <span className="sidebar-section-title">
                  <button
                    className="sidebar-disclosure"
                    onClick={(e) => {
                      e.stopPropagation()
                      setCollapsedAccounts((prev) => ({ ...prev, [account.id]: !prev[account.id] }))
                    }}
                  >
                    {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                  </button>
                  {renderAccountBadgeIcon(account)}
                  <span>{account.name}</span>
                </span>
                {unreadCount > 0 && settings.unreadCountDisplay === 'count' && (
                  <span style={{ fontSize: 10.5, opacity: 0.7 }}>{unreadCount}</span>
                )}
              </div>

              {!isCollapsed && (
                <>
                  {/* Folders */}
                  {folders.map(({ folder, unreadCount: fUnread, feeds }) => {
                    if (settings.hideReadFeeds && fUnread === 0) {
                      const folderHasSel =
                        (selection.kind === 'folder' && selection.folderId === folder.id) ||
                        (selection.kind === 'feed' && feeds.some((x) => x.id === selection.feedId))
                      if (!folderHasSel) return null
                    }

                    const isExpanded = expandedFolders[folder.id] !== false
                    const fSel: SidebarSelection = {
                      kind: 'folder',
                      accountId: account.id,
                      folderId: folder.id
                    }
                    const selected = isSameSelection(selection, fSel)

                    return (
                      <div key={folder.id}>
                        <div
                          className={`sidebar-row ${selected ? 'selected' : ''} ${
                            dragOverId === folder.id ? 'drag-over' : ''
                          }`}
                          style={{ ...rowStyle, paddingLeft: 6 }}
                          onClick={() => {
                            onFocus()
                            onSelect(fSel)
                          }}
                          onDoubleClick={() => onToggleFolder(folder.id)}
                          onContextMenu={(e) => openFolderMenu(e, folder)}
                          onDragOver={(e) => {
                            e.preventDefault()
                            setDragOverId(folder.id)
                          }}
                          onDragLeave={() => setDragOverId(null)}
                          onDrop={(e) => {
                            e.preventDefault()
                            setDragOverId(null)
                            const feedId = e.dataTransfer.getData('application/x-nnw-feed')
                            if (feedId) onMoveFeed(feedId, account.id, folder.id)
                          }}
                        >
                          <button
                            className="sidebar-disclosure"
                            onClick={(e) => {
                              e.stopPropagation()
                              onToggleFolder(folder.id)
                            }}
                          >
                            {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                          </button>
                          <span className="sidebar-icon-slot sidebar-symbol">
                            {isExpanded ? (
                              <FolderOpen size={metrics.iconSize - 3} color="var(--nnw-accent)" strokeWidth={1.8} />
                            ) : (
                              <Folder size={metrics.iconSize - 3} color="var(--nnw-accent)" strokeWidth={1.8} />
                            )}
                          </span>
                          <span className="sidebar-label" title={folder.name}>
                            {folder.name}
                          </span>
                          {renderUnreadBadge(fUnread)}
                        </div>
                        {isExpanded && feeds.map((feed) => renderFeedRow(feed, 30))}
                      </div>
                    )
                  })}

                  {/* Top-Level Feeds */}
                  {topLevelFeeds.map((feed) => renderFeedRow(feed, 14))}
                </>
              )}
            </div>
          )
        })}
      </div>

      {ctxMenu && <ContextMenu x={ctxMenu.x} y={ctxMenu.y} items={ctxMenu.items} onClose={() => setCtxMenu(null)} />}
    </aside>
  )
}
