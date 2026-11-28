import React, { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, CircleDot, Star } from 'lucide-react'
import { TIMELINE_FONT_SIZES, TIMELINE_ICON_SIZES } from '@shared/defaults'
import { t, type ResolvedLocale } from '@shared/i18n'
import type { AppSettings, ArticleRecord, ArticleSortKey, SidebarSelection } from '@shared/types'
import { ContextMenu, type ContextMenuItem } from './ContextMenu'
import { FeedIcon } from './FeedIcon'

interface TimelineProps {
  locale: ResolvedLocale
  settings: AppSettings
  selection: SidebarSelection
  articles: ArticleRecord[]
  selectedIds: string[]
  focused: boolean
  timelineRef: React.RefObject<HTMLDivElement | null>
  onFocus: () => void
  onSelectArticles: (ids: string[], anchorId?: string) => void
  onToggleRead: (ids: string[], nextRead: boolean) => void
  onToggleStarred: (ids: string[], nextStarred: boolean) => void
  onMarkAboveRead: (articleId: string) => void
  onMarkBelowRead: (articleId: string) => void
  onMarkOlderRead: (articleId: string) => void
  onMarkAllRead: () => void
  onOpenInBrowser: (article: ArticleRecord, inverted?: boolean) => void
  onUpdateSettings: (patch: Partial<AppSettings>) => void
}

function formatTimelineDate(timestamp: number | null | undefined, locale: ResolvedLocale): string {
  if (!timestamp) return ''
  const d = new Date(timestamp)
  const now = new Date()
  const loc = locale === 'zh-CN' ? 'zh-CN' : 'en-US'
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  if (sameDay) {
    return new Intl.DateTimeFormat(loc, { hour: 'numeric', minute: '2-digit' }).format(d)
  }
  const sameYear = d.getFullYear() === now.getFullYear()
  if (sameYear) {
    return new Intl.DateTimeFormat(loc, { month: 'short', day: 'numeric' }).format(d)
  }
  return new Intl.DateTimeFormat(loc, { year: 'numeric', month: 'short', day: 'numeric' }).format(d)
}

export const Timeline: React.FC<TimelineProps> = ({
  locale,
  settings,
  selection,
  articles,
  selectedIds,
  focused,
  timelineRef,
  onFocus,
  onSelectArticles,
  onToggleRead,
  onToggleStarred,
  onMarkAboveRead,
  onMarkBelowRead,
  onMarkOlderRead,
  onMarkAllRead,
  onOpenInBrowser,
  onUpdateSettings
}) => {
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null)
  const L = (k: Parameters<typeof t>[1]) => t(locale, k)

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])
  const fontSize = TIMELINE_FONT_SIZES[settings.timelineTextSize] ?? 14
  const metaFontSize = Math.floor(fontSize * 0.9)
  const iconDim = TIMELINE_ICON_SIZES[settings.timelineIconSize] ?? 48

  const isMultiFeedView = selection.kind !== 'feed'
  const showIcon =
    settings.timelineFeedIconsDisplay === 'always' ||
    (settings.timelineFeedIconsDisplay === 'automatic' &&
      (isMultiFeedView || articles.some((a) => Boolean(a.authors[0]?.avatarUrl))))

  const handleRowClick = (e: React.MouseEvent, art: ArticleRecord, idx: number) => {
    onFocus()
    if (e.shiftKey && selectedIds.length > 0) {
      const lastId = selectedIds[selectedIds.length - 1]
      const anchorIdx = articles.findIndex((a) => a.articleId === lastId)
      if (anchorIdx >= 0) {
        const start = Math.min(anchorIdx, idx)
        const end = Math.max(anchorIdx, idx)
        onSelectArticles(articles.slice(start, end + 1).map((a) => a.articleId))
        return
      }
    }
    if (e.ctrlKey || e.metaKey) {
      if (selectedSet.has(art.articleId)) {
        onSelectArticles(selectedIds.filter((id) => id !== art.articleId))
      } else {
        onSelectArticles([...selectedIds, art.articleId])
      }
      return
    }
    onSelectArticles([art.articleId], art.articleId)
  }

  const openArticleContextMenu = (e: React.MouseEvent, art: ArticleRecord) => {
    e.preventDefault()
    const ids = selectedSet.has(art.articleId) ? selectedIds : [art.articleId]
    if (!selectedSet.has(art.articleId)) {
      onSelectArticles([art.articleId])
    }
    const url = art.externalUrl || art.url
    setCtxMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        {
          label: art.read ? L('markAsUnread') : L('markAsRead'),
          shortcut: 'R / U',
          onClick: () => onToggleRead(ids, !art.read)
        },
        {
          label: art.starred ? L('markAsUnstarred') : L('markAsStarred'),
          shortcut: 'S',
          onClick: () => onToggleStarred(ids, !art.starred)
        },
        { type: 'separator' },
        { label: L('markAboveAsRead'), onClick: () => onMarkAboveRead(art.articleId) },
        { label: L('markBelowAsRead'), onClick: () => onMarkBelowRead(art.articleId) },
        { label: L('markOlderAsRead'), shortcut: 'O', onClick: () => onMarkOlderRead(art.articleId) },
        { label: L('markAllAsRead'), shortcut: 'K', onClick: onMarkAllRead },
        { type: 'separator' },
        {
          label: L('openInBrowser'),
          shortcut: 'B',
          disabled: !url,
          onClick: () => onOpenInBrowser(art)
        },
        {
          label: L('copyArticleUrl'),
          disabled: !art.url,
          onClick: () => {
            if (art.url) void navigator.clipboard.writeText(art.url)
          }
        },
        {
          label: L('copyExternalUrl'),
          disabled: !art.externalUrl,
          onClick: () => {
            if (art.externalUrl) void navigator.clipboard.writeText(art.externalUrl)
          }
        }
      ]
    })
  }

  const handleSortHeader = (key: ArticleSortKey) => {
    if (settings.timelineSortKey === key) {
      onUpdateSettings({
        timelineSortDirection: settings.timelineSortDirection === 'descending' ? 'ascending' : 'descending'
      })
    } else {
      onUpdateSettings({ timelineSortKey: key, timelineSortDirection: 'descending' })
    }
  }

  const sortArrow = (key: ArticleSortKey) => {
    if (settings.timelineSortKey !== key) return null
    return settings.timelineSortDirection === 'ascending' ? (
      <ArrowUp size={11} style={{ marginLeft: 4, verticalAlign: -1 }} />
    ) : (
      <ArrowDown size={11} style={{ marginLeft: 4, verticalAlign: -1 }} />
    )
  }

  const paneStyle: React.CSSProperties = settings.useColumnLayout
    ? { height: settings.columnTimelineHeight, width: '100%' }
    : { width: settings.timelineWidth, flexShrink: 0 }

  return (
    <section
      ref={timelineRef}
      tabIndex={0}
      className={`timeline-pane ${focused ? 'focused' : ''}`}
      style={paneStyle}
      onFocus={onFocus}
      onMouseDown={onFocus}
    >
      <div className="timeline-scroll">
        {articles.length === 0 ? (
          <div className="timeline-empty">
            <CircleDot size={26} opacity={0.25} />
            <div>{settings.hideReadArticles ? L('allUnread') + ': 0' : L('noSelection')}</div>
          </div>
        ) : settings.useColumnLayout ? (
          /* Column Layout (macOS Mail / NetNewsWire 7.3 Column Layout) */
          <table className="column-table" style={{ fontSize }}>
            <thead>
              <tr>
                <th className="col-icon-cell" style={{ width: 30, textAlign: 'center' }} onClick={() => handleSortHeader('unread')} title={L('sortUnread')}>
                  •
                </th>
                <th className="col-icon-cell" style={{ width: 32, textAlign: 'center' }} onClick={() => handleSortHeader('starred')} title={L('sortStarred')}>
                  ★
                </th>
                <th style={{ width: '23%' }} onClick={() => handleSortHeader('feed')}>
                  {L('colFeed')}
                  {sortArrow('feed')}
                </th>
                <th onClick={() => handleSortHeader('title')}>
                  {L('colTitle')}
                  {sortArrow('title')}
                </th>
                <th style={{ width: 124, textAlign: 'right' }} onClick={() => handleSortHeader('date')}>
                  {L('colDate')}
                  {sortArrow('date')}
                </th>
              </tr>
            </thead>
            <tbody>
              {articles.map((art, idx) => {
                const isSelected = selectedSet.has(art.articleId)
                const displayTitle = art.title?.trim() || art.summary || '(Untitled)'
                return (
                  <tr
                    key={art.articleId}
                    data-article-id={art.articleId}
                    className={`${isSelected ? 'selected' : ''} ${
                      settings.timelineFadeReadArticles && art.read ? 'faded-read' : ''
                    }`}
                    onClick={(e) => handleRowClick(e, art, idx)}
                    onDoubleClick={() => onOpenInBrowser(art)}
                    onContextMenu={(e) => openArticleContextMenu(e, art)}
                  >
                    <td className="col-icon-cell">
                      {!art.read && (
                        <span
                          className="tl-unread-dot"
                          style={{ display: 'inline-block' }}
                          onClick={(e) => {
                            e.stopPropagation()
                            onToggleRead([art.articleId], true)
                          }}
                        />
                      )}
                    </td>
                    <td className="col-icon-cell">
                      <Star
                        size={13}
                        className="tl-star-icon"
                        fill={art.starred ? 'currentColor' : 'none'}
                        opacity={art.starred ? 1 : 0.28}
                        onClick={(e) => {
                          e.stopPropagation()
                          onToggleStarred([art.articleId], !art.starred)
                        }}
                      />
                    </td>
                    <td style={{ color: isSelected && focused ? 'inherit' : art.read ? 'var(--text-tertiary)' : 'var(--text-secondary)' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: '100%' }}>
                        <FeedIcon url={art.feedIconUrl} size={15} title={art.feedName} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{art.feedName}</span>
                      </span>
                    </td>
                    <td style={{ fontWeight: art.read ? 400 : 600 }}>{displayTitle}</td>
                    <td
                      style={{
                        textAlign: 'right',
                        fontVariantNumeric: 'tabular-nums',
                        color: isSelected && focused ? 'inherit' : 'var(--text-secondary)'
                      }}
                    >
                      {formatTimelineDate(art.datePublished ?? art.dateArrived, locale)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : (
          /* Classic 3-Pane NetNewsWire 7.3 Timeline List */
          <div>
            {articles.map((art, idx) => {
              const isSelected = selectedSet.has(art.articleId)
              const prevFeed = idx > 0 ? articles[idx - 1].feedName : null
              const showGroupHeader = settings.timelineGroupByFeed && art.feedName !== prevFeed

              const hasTitle = Boolean(art.title?.trim())
              const maxTitleLines = settings.timelineShowFullTitles
                ? hasTitle
                  ? 12
                  : 4
                : Math.min(settings.timelineNumberOfLines, hasTitle ? 2 : settings.timelineNumberOfLines)
              const remainingSummaryLines = settings.timelineShowFullTitles
                ? 0
                : Math.max(0, settings.timelineNumberOfLines - (hasTitle ? 1 : 0))

              const dateLabel = formatTimelineDate(art.datePublished ?? art.dateArrived, locale)
              const authorOrFeed = isMultiFeedView
                ? art.feedName || ''
                : art.authors[0]?.name || art.feedName || ''

              const metaBlock = (
                <div
                  className={`tl-meta ${settings.timelineFeedNameAndDateAboveTitle ? '' : 'below'}`}
                  style={{ fontSize: metaFontSize }}
                >
                  <span className="tl-feed-name">{authorOrFeed}</span>
                  <span className="tl-date">{dateLabel}</span>
                </div>
              )

              return (
                <React.Fragment key={art.articleId}>
                  {showGroupHeader && <div className="timeline-group-header">{art.feedName}</div>}
                  <div
                    data-article-id={art.articleId}
                    className={`timeline-row ${isSelected ? 'selected' : ''} ${
                      settings.timelineShowSeparators ? 'with-separator' : ''
                    } ${settings.timelineFadeReadArticles && art.read ? 'faded-read' : ''}`}
                    onClick={(e) => handleRowClick(e, art, idx)}
                    onDoubleClick={() => onOpenInBrowser(art)}
                    onContextMenu={(e) => openArticleContextMenu(e, art)}
                  >
                    {/* Unread dot + Star indicator column */}
                    <div className="tl-indicator-col">
                      {!art.read && (
                        <span
                          className="tl-unread-dot"
                          title={L('markAsRead')}
                          onClick={(e) => {
                            e.stopPropagation()
                            onToggleRead([art.articleId], true)
                          }}
                        />
                      )}
                      {art.starred && (
                        <Star
                          size={13}
                          className="tl-star-icon"
                          fill="currentColor"
                          onClick={(e) => {
                            e.stopPropagation()
                            onToggleStarred([art.articleId], false)
                          }}
                        />
                      )}
                    </div>

                    {/* Feed Icon / Author Avatar */}
                    {showIcon && (
                      <div className="tl-icon-col">
                        <FeedIcon
                          url={art.authors[0]?.avatarUrl || art.feedIconUrl}
                          size={iconDim}
                          title={art.feedName}
                        />
                      </div>
                    )}

                    {/* Main Content */}
                    <div className="tl-body-col">
                      {settings.timelineFeedNameAndDateAboveTitle && metaBlock}

                      <div className="tl-main-row">
                        <div className="tl-text-stack">
                          {hasTitle ? (
                            <div
                              className="tl-title"
                              style={{ fontSize, WebkitLineClamp: maxTitleLines }}
                            >
                              {art.title}
                            </div>
                          ) : (
                            <div
                              className="tl-summary"
                              style={{
                                fontSize,
                                color: isSelected && focused ? 'inherit' : 'var(--text-primary)',
                                WebkitLineClamp: maxTitleLines
                              }}
                            >
                              {art.summary || art.contentText || ''}
                            </div>
                          )}

                          {hasTitle && remainingSummaryLines > 0 && art.summary && (
                            <div
                              className="tl-summary"
                              style={{ fontSize, WebkitLineClamp: remainingSummaryLines }}
                            >
                              {art.summary}
                            </div>
                          )}
                        </div>

                        {settings.timelineThumbnailsDisplay === 'small' && art.thumbnailUrl && (
                          <img
                            src={art.thumbnailUrl}
                            alt=""
                            className="tl-thumb-small"
                            loading="lazy"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none'
                            }}
                          />
                        )}
                      </div>

                      {!settings.timelineFeedNameAndDateAboveTitle && metaBlock}

                      {settings.timelineThumbnailsDisplay === 'large' && art.thumbnailUrl && (
                        <img
                          src={art.thumbnailUrl}
                          alt=""
                          className="tl-thumb-large"
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none'
                          }}
                        />
                      )}
                    </div>
                  </div>
                </React.Fragment>
              )
            })}
          </div>
        )}
      </div>

      {ctxMenu && <ContextMenu x={ctxMenu.x} y={ctxMenu.y} items={ctxMenu.items} onClose={() => setCtxMenu(null)} />}
    </section>
  )
}
