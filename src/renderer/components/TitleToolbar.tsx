import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowDownCircle,
  BookOpen,
  CheckCheck,
  Circle,
  CircleDot,
  ExternalLink,
  Filter,
  PanelLeft,
  Plus,
  RefreshCw,
  Search,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Star,
  X
} from 'lucide-react'
import { t, type ResolvedLocale } from '@shared/i18n'
import type { AppSettings, ArticleRecord } from '@shared/types'

interface TitleToolbarProps {
  locale: ResolvedLocale
  settings: AppSettings
  isRefreshing: boolean
  selectedArticle: ArticleRecord | null
  readerModeActive: boolean
  searchQuery: string
  searchInputRef: React.RefObject<HTMLInputElement | null>
  onSearchChange: (q: string) => void
  onCommand: (cmd: string, payload?: unknown) => void
  onUpdateSettings: (patch: Partial<AppSettings>) => void
}

export const TitleToolbar: React.FC<TitleToolbarProps> = ({
  locale,
  settings,
  isRefreshing,
  selectedArticle,
  readerModeActive,
  searchQuery,
  searchInputRef,
  onSearchChange,
  onCommand,
  onUpdateSettings
}) => {
  const [newMenuPos, setNewMenuPos] = useState<{ left: number; top: number } | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const L = (k: Parameters<typeof t>[1]) => t(locale, k)

  useEffect(() => {
    if (!newMenuPos) return
    const onDown = (e: MouseEvent) => {
      if (menuRef.current?.contains(e.target as Node)) return
      setNewMenuPos(null)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [newMenuPos])

  const hasArticle = Boolean(selectedArticle)
  const hasUrl = Boolean(selectedArticle?.externalUrl || selectedArticle?.url)

  return (
    <div className="nnw-toolbar">
      {/* Sidebar aligned zone */}
      <div
        className="toolbar-zone sidebar-zone"
        style={{ width: settings.showSidebar ? settings.sidebarWidth : 'auto' }}
      >
        <div className="toolbar-group">
          <button
            className={`tb-btn ${settings.showSidebar ? 'active' : ''}`}
            title={L('toggleSidebarTooltip')}
            onClick={() => onUpdateSettings({ showSidebar: !settings.showSidebar })}
          >
            <PanelLeft size={16} strokeWidth={1.75} />
          </button>
          <button
            className={`tb-btn ${isRefreshing ? 'spinning' : ''}`}
            title={L('refreshTooltip')}
            onClick={() => onCommand('refresh')}
          >
            <RefreshCw size={15} strokeWidth={1.75} />
          </button>
        </div>

        <div className="toolbar-group">
          <button
            className="tb-btn"
            title={L('newItemTooltip')}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect()
              setNewMenuPos(newMenuPos ? null : { left: rect.left, top: rect.bottom + 4 })
            }}
          >
            <Plus size={16} strokeWidth={1.9} />
          </button>
        </div>
      </div>

      {/* Timeline aligned zone (in 3-pane mode matches timeline width) */}
      <div
        className="toolbar-zone timeline-zone"
        style={{ width: !settings.useColumnLayout ? settings.timelineWidth : 'auto' }}
      >
        <div className="toolbar-group">
          <button
            className="tb-btn"
            title={L('markAllAsReadTooltip')}
            onClick={() => onCommand('markAllAsRead')}
          >
            <CheckCheck size={16} strokeWidth={1.75} />
          </button>
          <button
            className={`tb-btn ${settings.hideReadArticles ? 'active' : ''}`}
            title={L('hideReadArticlesTooltip')}
            onClick={() => onUpdateSettings({ hideReadArticles: !settings.hideReadArticles })}
          >
            <Filter size={15} strokeWidth={1.75} />
          </button>
          <button
            className="tb-btn"
            title={L('cleanUpTooltip')}
            onClick={() => onCommand('cleanUp')}
          >
            <Sparkles size={15} strokeWidth={1.75} />
          </button>
        </div>

        <div className="toolbar-group">
          <button
            className="tb-btn"
            title={L('nextUnreadTooltip')}
            onClick={() => onCommand('nextUnread')}
          >
            <ArrowDownCircle size={16} strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Article Detail zone */}
      <div className="toolbar-zone detail-zone">
        <div className="toolbar-group">
          <button
            className="tb-btn"
            disabled={!hasArticle}
            title={L('markReadTooltip')}
            onClick={() => onCommand('toggleRead')}
          >
            {selectedArticle?.read ? (
              <Circle size={15} strokeWidth={1.75} />
            ) : (
              <CircleDot size={15} strokeWidth={1.75} color="var(--nnw-accent)" />
            )}
          </button>
          <button
            className={`tb-btn ${selectedArticle?.starred ? 'starred' : ''}`}
            disabled={!hasArticle}
            title={L('markStarTooltip')}
            onClick={() => onCommand('toggleStarred')}
          >
            <Star
              size={15}
              strokeWidth={1.75}
              fill={selectedArticle?.starred ? 'currentColor' : 'none'}
            />
          </button>
          <button
            className={`tb-btn ${readerModeActive ? 'active' : ''}`}
            disabled={!hasUrl}
            title={L('readerViewTooltip')}
            onClick={() => onCommand('toggleReaderView')}
          >
            <BookOpen size={15} strokeWidth={1.75} />
          </button>
          <button
            className="tb-btn"
            disabled={!hasUrl}
            title={L('openInBrowserTooltip')}
            onClick={() => onCommand('openInBrowser')}
          >
            <ExternalLink size={15} strokeWidth={1.75} />
          </button>
          <button
            className="tb-btn"
            disabled={!hasUrl}
            title={L('shareTooltip')}
            onClick={() => onCommand('copyArticleUrl')}
          >
            <Share2 size={15} strokeWidth={1.75} />
          </button>
          <button
            className="tb-btn"
            title={L('preferences')}
            onClick={() => onCommand('openPreferences')}
          >
            <SlidersHorizontal size={15} strokeWidth={1.75} />
          </button>
        </div>

        <div className="tb-search-wrap">
          <Search size={13} className="tb-search-icon" />
          <input
            ref={searchInputRef}
            type="text"
            className="tb-search-input"
            placeholder={L('searchPlaceholder')}
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                onSearchChange('')
                e.currentTarget.blur()
              }
            }}
          />
          {searchQuery && (
            <button
              className="tb-search-clear"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
            >
              <X size={10} />
            </button>
          )}
        </div>
      </div>

      {newMenuPos && (
        <div
          ref={menuRef}
          className="dropdown-menu"
          style={{ left: newMenuPos.left, top: newMenuPos.top }}
        >
          <button
            className="dropdown-item"
            onClick={() => {
              setNewMenuPos(null)
              onCommand('newFeed')
            }}
          >
            <span>{L('newFeed')}</span>
            <span className="dropdown-shortcut">Ctrl+N</span>
          </button>
          <button
            className="dropdown-item"
            onClick={() => {
              setNewMenuPos(null)
              onCommand('newFolder')
            }}
          >
            <span>{L('newFolder')}</span>
            <span className="dropdown-shortcut">Ctrl+Shift+N</span>
          </button>
          <div className="dropdown-sep" />
          <button
            className="dropdown-item"
            onClick={() => {
              setNewMenuPos(null)
              onCommand('importOpml')
            }}
          >
            <span>{L('importOPML')}</span>
          </button>
          <button
            className="dropdown-item"
            onClick={() => {
              setNewMenuPos(null)
              onCommand('exportOpml')
            }}
          >
            <span>{L('exportOPML')}</span>
          </button>
        </div>
      )}
    </div>
  )
}
