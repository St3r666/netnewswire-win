import React, { useEffect, useRef, useState } from 'react'
import { BookOpen, ChevronDown, ChevronUp, X } from 'lucide-react'
import { t, type ResolvedLocale } from '@shared/i18n'
import type { RenderedArticlePayload } from '@shared/types'

interface ArticleDetailProps {
  locale: ResolvedLocale
  rendered: RenderedArticlePayload | null
  readerModeActive: boolean
  readerLoading: boolean
  readerError: string | null
  findOpen: boolean
  iframeRef: React.RefObject<HTMLIFrameElement | null>
  onCloseFind: () => void
  onExitReader: () => void
  onOpenLink: (url: string, inverted: boolean) => void
  onIframeKeydown: (ev: { key: string; shiftKey: boolean; ctrlKey: boolean; altKey: boolean }) => void
  onReachedBottomNextUnread: () => void
  onFocus: () => void
}

export const ArticleDetail: React.FC<ArticleDetailProps> = ({
  locale,
  rendered,
  readerModeActive,
  readerLoading,
  readerError,
  findOpen,
  iframeRef,
  onCloseFind,
  onExitReader,
  onOpenLink,
  onIframeKeydown,
  onReachedBottomNextUnread,
  onFocus
}) => {
  const [hoveredUrl, setHoveredUrl] = useState('')
  const [findQuery, setFindQuery] = useState('')
  const findInputRef = useRef<HTMLInputElement>(null)
  const L = (k: Parameters<typeof t>[1]) => t(locale, k)

  useEffect(() => {
    if (findOpen) {
      setTimeout(() => findInputRef.current?.focus(), 20)
    }
  }, [findOpen])

  useEffect(() => {
    setHoveredUrl('')
  }, [rendered])

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const msg = ev.data as { source?: string; type?: string; payload?: unknown }
      if (!msg || msg.source !== 'nnw-article') return
      if (msg.type === 'linkHover') {
        setHoveredUrl(typeof msg.payload === 'string' ? msg.payload : '')
      } else if (msg.type === 'linkLeave') {
        setHoveredUrl('')
      } else if (msg.type === 'openLink') {
        const p = msg.payload as { url?: string; shiftKey?: boolean }
        if (p?.url) onOpenLink(p.url, Boolean(p.shiftKey))
      } else if (msg.type === 'keydown') {
        onIframeKeydown(msg.payload as { key: string; shiftKey: boolean; ctrlKey: boolean; altKey: boolean })
      } else if (msg.type === 'reachedBottomNextUnread') {
        onReachedBottomNextUnread()
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [onOpenLink, onIframeKeydown, onReachedBottomNextUnread])

  const triggerFind = (backwards = false) => {
    if (!findQuery.trim()) return
    iframeRef.current?.contentWindow?.postMessage(
      { source: 'nnw-host', type: 'find', payload: { query: findQuery, backwards } },
      '*'
    )
  }

  return (
    <main className="detail-pane" onMouseDown={onFocus}>
      {(readerModeActive || readerLoading || readerError) && (
        <div className="detail-banner">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <BookOpen size={14} />
            {readerLoading
              ? L('loading')
              : readerError
                ? readerError
                : L('readerViewBadge')}
          </span>
          <button className="btn btn-sm" onClick={onExitReader}>
            {L('hideReaderView')}
          </button>
        </div>
      )}

      {findOpen && (
        <div className="detail-findbar">
          <input
            ref={findInputRef}
            type="text"
            className="detail-find-input"
            placeholder={L('findPlaceholder')}
            value={findQuery}
            onChange={(e) => setFindQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') triggerFind(e.shiftKey)
              if (e.key === 'Escape') onCloseFind()
            }}
          />
          <button className="btn btn-sm" onClick={() => triggerFind(true)} title="Previous">
            <ChevronUp size={13} />
          </button>
          <button className="btn btn-sm" onClick={() => triggerFind(false)} title="Next">
            <ChevronDown size={13} />
          </button>
          <button className="btn btn-sm" onClick={onCloseFind} title={L('close')}>
            <X size={13} />
          </button>
        </div>
      )}

      <iframe
        ref={iframeRef}
        title="Article Content"
        className="detail-iframe"
        sandbox="allow-scripts allow-popups allow-same-origin"
        srcDoc={rendered?.html || ''}
      />

      {hoveredUrl && <div className="detail-link-overlay">{hoveredUrl}</div>}
    </main>
  )
}
