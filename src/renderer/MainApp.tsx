import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DEFAULT_SETTINGS } from '@shared/defaults'
import { resolveLocale, t } from '@shared/i18n'
import type {
  AppSettings,
  ArticleRecord,
  AuxWindowKind,
  CurrentActivityEntry,
  ExtractedReaderArticle,
  FeedRecord,
  FolderRecord,
  RenderedArticlePayload,
  SidebarSelection,
  SidebarTreeData,
  ThemeInfo
} from '@shared/types'
import { ArticleDetail } from './components/ArticleDetail'
import { MenuBar } from './components/MenuBar'
import { Sidebar } from './components/Sidebar'
import { StatusBar, nextStatusBarCountMode } from './components/StatusBar'
import { Timeline } from './components/Timeline'
import { TitleToolbar } from './components/TitleToolbar'
import { AddFeedModal } from './components/sheets/AddFeedModal'
import { AddFolderModal } from './components/sheets/AddFolderModal'
import { OpmlModal } from './components/sheets/OpmlModal'
import { RenameModal } from './components/sheets/RenameModal'

type FocusPane = 'sidebar' | 'timeline' | 'detail'

export const MainApp: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [systemLocale, setSystemLocale] = useState('zh-CN')
  const [systemTheme, setSystemTheme] = useState<'dark' | 'light'>('light')
  const [tree, setTree] = useState<SidebarTreeData | null>(null)
  const [themes, setThemes] = useState<ThemeInfo[]>([])
  const [currentActivity, setCurrentActivity] = useState<CurrentActivityEntry[]>([])

  const [selection, setSelection] = useState<SidebarSelection>({ kind: 'smart', smartId: 'today' })
  const [searchQuery, setSearchQuery] = useState('')
  const [articles, setArticles] = useState<ArticleRecord[]>([])
  const [selectedArticleIds, setSelectedArticleIds] = useState<string[]>([])
  const [rendered, setRendered] = useState<RenderedArticlePayload | null>(null)
  const [focusedPane, setFocusedPane] = useState<FocusPane>('timeline')
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({})
  const [readHistory, setReadHistory] = useState<string[]>([])

  // Reader view state
  const [readerModeActive, setReaderModeActive] = useState(false)
  const [readerLoading, setReaderLoading] = useState(false)
  const [readerError, setReaderError] = useState<string | null>(null)
  const [extractedCache, setExtractedCache] = useState<Record<string, ExtractedReaderArticle>>({})
  const [findOpen, setFindOpen] = useState(false)

  // Modals
  const [addFeedModal, setAddFeedModal] = useState<{ accountId?: string; folderId?: string | null } | null>(null)
  const [addFolderModal, setAddFolderModal] = useState<{ accountId?: string } | null>(null)
  const [renameTarget, setRenameTarget] = useState<
    { kind: 'feed'; feed: FeedRecord } | { kind: 'folder'; folder: FolderRecord } | null
  >(null)
  const [opmlModal, setOpmlModal] = useState<{ mode: 'import' | 'export'; accountId?: string } | null>(null)

  // Keep read articles visible during current view until user runs Clean Up or switches feed (classic NNW UX)
  const [sessionKeptReadIds, setSessionKeptReadIds] = useState<Set<string>>(new Set())

  const sidebarRef = useRef<HTMLDivElement>(null)
  const timelineRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const iframeRef = useRef<HTMLIFrameElement>(null)

  const locale = resolveLocale(settings.language, systemLocale)
  const isDark =
    settings.colorPalette === 'dark' || (settings.colorPalette === 'automatic' && systemTheme === 'dark')

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light')
  }, [isDark])

  const loadSidebarAndThemes = useCallback(async () => {
    const [nextTree, nextThemes] = await Promise.all([
      window.nnw.getSidebarTree(),
      window.nnw.listThemes()
    ])
    setTree(nextTree)
    setThemes(nextThemes)
  }, [])

  const loadArticles = useCallback(
    async (sel: SidebarSelection, q: string, curSettings: AppSettings, keptReadIds: Set<string>) => {
      const effectiveSelection: SidebarSelection = q.trim()
        ? { kind: 'smart', smartId: 'search' }
        : sel
      const raw = await window.nnw.fetchArticles({
        selection: effectiveSelection,
        searchQuery: q,
        hideRead: false,
        sortKey: curSettings.timelineSortKey,
        sortDirection: curSettings.timelineSortDirection,
        groupByFeed: curSettings.timelineGroupByFeed
      })
      const filtered =
        curSettings.hideReadArticles && !(effectiveSelection.kind === 'smart' && effectiveSelection.smartId === 'starred')
          ? raw.filter((a) => !a.read || keptReadIds.has(a.articleId))
          : raw
      setArticles(filtered)
    },
    []
  )

  // Initial bootstrap
  useEffect(() => {
    let active = true
    ;(async () => {
      const [s, loc, sysTheme, acts] = await Promise.all([
        window.nnw.getSettings(),
        window.nnw.getSystemLocale(),
        window.nnw.getSystemTheme(),
        window.nnw.getCurrentActivity()
      ])
      if (!active) return
      setSettings(s)
      setSystemLocale(loc)
      setSystemTheme(sysTheme)
      setCurrentActivity(acts)
      await loadSidebarAndThemes()
    })()

    const unsubSettings = window.nnw.onSettingsChanged((s) => {
      setSettings(s)
      void window.nnw.listThemes().then(setThemes)
    })
    const unsubData = window.nnw.onDataChanged(() => {
      void loadSidebarAndThemes()
    })
    const unsubAct = window.nnw.onActivityChanged(() => {
      void window.nnw.getCurrentActivity().then(setCurrentActivity)
    })
    const unsubTheme = window.nnw.onSystemThemeChanged((th) => setSystemTheme(th))

    return () => {
      active = false
      unsubSettings()
      unsubData()
      unsubAct()
      unsubTheme()
    }
  }, [loadSidebarAndThemes])

  // Reload articles when selection, search, sort, hideRead, or tree changes
  useEffect(() => {
    void loadArticles(selection, searchQuery, settings, sessionKeptReadIds)
  }, [
    selection,
    searchQuery,
    settings.timelineSortKey,
    settings.timelineSortDirection,
    settings.timelineGroupByFeed,
    settings.hideReadArticles,
    tree,
    sessionKeptReadIds,
    loadArticles
  ])

  const selectedArticle = useMemo(() => {
    if (selectedArticleIds.length !== 1) return null
    return articles.find((a) => a.articleId === selectedArticleIds[0]) ?? null
  }, [articles, selectedArticleIds])

  // Publish selection to floating Inspector window
  useEffect(() => {
    if (!tree) return
    if (selection.kind === 'smart') {
      window.nnw.publishInspectorTarget({ kind: 'smart', smartId: selection.smartId })
    } else if (selection.kind === 'folder') {
      for (const acc of tree.accounts) {
        const fg = acc.folders.find((f) => f.folder.id === selection.folderId)
        if (fg) {
          window.nnw.publishInspectorTarget({ kind: 'folder', folder: fg.folder, feedCount: fg.feeds.length })
          return
        }
      }
    } else if (selection.kind === 'feed') {
      for (const acc of tree.accounts) {
        const all = [...acc.topLevelFeeds, ...acc.folders.flatMap((fg) => fg.feeds)]
        const feed = all.find((f) => f.id === selection.feedId)
        if (feed) {
          window.nnw.publishInspectorTarget({ kind: 'feed', feed })
          return
        }
      }
    } else {
      window.nnw.publishInspectorTarget({ kind: 'none' })
    }
  }, [selection, tree])

  // Render active article into iframe whenever article/theme/reader changes
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      if (selectedArticleIds.length === 0) {
        const res = await window.nnw.renderArticle({ emptyKind: 'noSelection' })
        if (!cancelled) setRendered(res)
        return
      }
      if (selectedArticleIds.length > 1) {
        const res = await window.nnw.renderArticle({ emptyKind: 'multipleSelection' })
        if (!cancelled) setRendered(res)
        return
      }
      const artId = selectedArticleIds[0]
      const extracted = readerModeActive ? extractedCache[artId] ?? null : null
      const res = await window.nnw.renderArticle({ articleId: artId, extractedArticle: extracted })
      if (!cancelled) setRendered(res)
    })()
    return () => {
      cancelled = true
    }
  }, [
    selectedArticleIds,
    readerModeActive,
    extractedCache,
    settings.currentThemeName,
    settings.articleTextSize,
    settings.colorPalette,
    settings.articleContentJavascriptEnabled,
    settings.language,
    systemTheme
  ])

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }))
    void window.nnw.updateSettings(patch)
  }, [])

  const selectArticleAndMarkRead = useCallback(
    async (ids: string[]) => {
      iframeRef.current?.contentWindow?.postMessage({ source: 'nnw-host', type: 'stopMedia' }, '*')
      setSelectedArticleIds(ids)
      setReaderError(null)
      if (ids.length === 1) {
        const art = articles.find((a) => a.articleId === ids[0])
        if (art) {
          setReadHistory((prev) => [...prev.filter((id) => id !== art.articleId).slice(-50), art.articleId])
          if (!art.read) {
            setSessionKeptReadIds((prev) => new Set(prev).add(art.articleId))
            await window.nnw.markArticlesRead([art.articleId], true)
          }
          if (art.feedAlwaysShowReaderView && (art.externalUrl || art.url)) {
            setReaderModeActive(true)
            if (!extractedCache[art.articleId]) {
              setReaderLoading(true)
              try {
                const ext = await window.nnw.extractReader(art.articleId)
                setExtractedCache((prev) => ({ ...prev, [art.articleId]: ext }))
              } catch (err) {
                setReaderError(err instanceof Error ? err.message : String(err))
              } finally {
                setReaderLoading(false)
              }
            }
          } else {
            setReaderModeActive(false)
          }
        }
      } else {
        setReaderModeActive(false)
      }
    },
    [articles, extractedCache]
  )

  const handleSelectSidebar = useCallback((sel: SidebarSelection) => {
    setSelection(sel)
    setSessionKeptReadIds(new Set())
    setSelectedArticleIds([])
    setReaderModeActive(false)
    setReaderError(null)
  }, [])

  const scrollArticleIntoView = useCallback((articleId: string) => {
    requestAnimationFrame(() => {
      const el = timelineRef.current?.querySelector(`[data-article-id="${articleId}"]`)
      el?.scrollIntoView({ block: 'nearest' })
    })
  }, [])

  const goToNextUnread = useCallback(() => {
    const curIdx =
      selectedArticleIds.length > 0
        ? articles.findIndex((a) => a.articleId === selectedArticleIds[0])
        : -1
    const after = articles.slice(curIdx + 1).find((a) => !a.read)
    if (after) {
      void selectArticleAndMarkRead([after.articleId])
      scrollArticleIntoView(after.articleId)
      return
    }
    const before = articles.slice(0, Math.max(0, curIdx)).find((a) => !a.read)
    if (before) {
      void selectArticleAndMarkRead([before.articleId])
      scrollArticleIntoView(before.articleId)
      return
    }
    // Otherwise jump to next feed with unread articles in sidebar
    if (tree) {
      const allFeeds = tree.accounts.flatMap((a) => [
        ...a.folders.flatMap((fg) => fg.feeds),
        ...a.topLevelFeeds
      ])
      const nextUnreadFeed = allFeeds.find((f) => (f.unreadCount ?? 0) > 0 && !(selection.kind === 'feed' && selection.feedId === f.id))
      if (nextUnreadFeed) {
        handleSelectSidebar({ kind: 'feed', accountId: nextUnreadFeed.accountId, feedId: nextUnreadFeed.id })
      }
    }
  }, [articles, selectedArticleIds, selectArticleAndMarkRead, scrollArticleIntoView, tree, selection, handleSelectSidebar])

  const goToPreviousUnread = useCallback(() => {
    if (readHistory.length >= 2) {
      const prevId = readHistory[readHistory.length - 2]
      setReadHistory((h) => h.slice(0, -1))
      if (articles.some((a) => a.articleId === prevId)) {
        void selectArticleAndMarkRead([prevId])
        scrollArticleIntoView(prevId)
      }
    }
  }, [readHistory, articles, selectArticleAndMarkRead, scrollArticleIntoView])

  const flatSidebarItems = useMemo((): SidebarSelection[] => {
    if (!tree) return []
    const items: SidebarSelection[] = []
    if (settings.showTodayFeed) items.push({ kind: 'smart', smartId: 'today' })
    if (settings.showUnreadFeed) items.push({ kind: 'smart', smartId: 'unread' })
    if (settings.showStarredFeed) items.push({ kind: 'smart', smartId: 'starred' })
    for (const acc of tree.accounts) {
      for (const fg of acc.folders) {
        items.push({ kind: 'folder', accountId: acc.account.id, folderId: fg.folder.id })
        if (expandedFolders[fg.folder.id] !== false) {
          for (const f of fg.feeds) {
            if (!settings.hideReadFeeds || (f.unreadCount ?? 0) > 0) {
              items.push({ kind: 'feed', accountId: acc.account.id, feedId: f.id })
            }
          }
        }
      }
      for (const f of acc.topLevelFeeds) {
        if (!settings.hideReadFeeds || (f.unreadCount ?? 0) > 0) {
          items.push({ kind: 'feed', accountId: acc.account.id, feedId: f.id })
        }
      }
    }
    return items
  }, [tree, settings.showTodayFeed, settings.showUnreadFeed, settings.showStarredFeed, settings.hideReadFeeds, expandedFolders])

  const stepSidebarFeed = useCallback(
    (delta: 1 | -1) => {
      if (flatSidebarItems.length === 0) return
      const idx = flatSidebarItems.findIndex((item) => JSON.stringify(item) === JSON.stringify(selection))
      const nextIdx = Math.max(0, Math.min(flatSidebarItems.length - 1, (idx < 0 ? 0 : idx) + delta))
      handleSelectSidebar(flatSidebarItems[nextIdx])
    },
    [flatSidebarItems, selection, handleSelectSidebar]
  )

  const toggleReaderView = useCallback(async () => {
    if (!selectedArticle) return
    if (readerModeActive) {
      setReaderModeActive(false)
      setReaderError(null)
      return
    }
    setReaderModeActive(true)
    setReaderError(null)
    if (!extractedCache[selectedArticle.articleId]) {
      setReaderLoading(true)
      try {
        const ext = await window.nnw.extractReader(selectedArticle.articleId)
        setExtractedCache((prev) => ({ ...prev, [selectedArticle.articleId]: ext }))
      } catch (err) {
        setReaderError(err instanceof Error ? err.message : String(err))
      } finally {
        setReaderLoading(false)
      }
    }
  }, [selectedArticle, readerModeActive, extractedCache])

  const openArticleInBrowser = useCallback((art: ArticleRecord | null) => {
    const url = art?.externalUrl || art?.url
    if (url) void window.nnw.openExternal(url)
  }, [])

  const handleDeleteCurrentSelection = useCallback(() => {
    if (!tree) return
    if (selection.kind === 'feed') {
      const feed = tree.accounts
        .flatMap((a) => [...a.topLevelFeeds, ...a.folders.flatMap((fg) => fg.feeds)])
        .find((f) => f.id === selection.feedId)
      if (feed && window.confirm(t(locale, 'confirmDeleteFeed', { name: feed.editedName || feed.title }))) {
        void window.nnw.deleteFeed(feed.id)
        handleSelectSidebar({ kind: 'smart', smartId: 'today' })
      }
    } else if (selection.kind === 'folder') {
      const folder = tree.accounts
        .flatMap((a) => a.folders.map((fg) => fg.folder))
        .find((f) => f.id === selection.folderId)
      if (folder && window.confirm(t(locale, 'confirmDeleteFolder', { name: folder.name }))) {
        void window.nnw.deleteFolder(folder.id, true)
        handleSelectSidebar({ kind: 'smart', smartId: 'today' })
      }
    }
  }, [tree, selection, locale, handleSelectSidebar])

  const executeCommand = useCallback(
    (cmd: string, payload?: unknown) => {
      switch (cmd) {
        case 'newFeed': {
          const accId =
            selection.kind === 'account' || selection.kind === 'folder' || selection.kind === 'feed'
              ? selection.accountId
              : undefined
          const fldId = selection.kind === 'folder' ? selection.folderId : null
          setAddFeedModal({ accountId: accId, folderId: fldId })
          break
        }
        case 'newFolder': {
          const accId =
            selection.kind === 'account' || selection.kind === 'folder' || selection.kind === 'feed'
              ? selection.accountId
              : undefined
          setAddFolderModal({ accountId: accId })
          break
        }
        case 'refresh':
          void window.nnw.refreshAll()
          break
        case 'importOpml':
          setOpmlModal({ mode: 'import' })
          break
        case 'exportOpml':
          setOpmlModal({ mode: 'export' })
          break
        case 'openPreferences':
          void window.nnw.openAuxWindow('preferences')
          break
        case 'undo':
          void window.nnw.undo()
          break
        case 'redo':
          void window.nnw.redo()
          break
        case 'copyArticleUrl':
          if (selectedArticle?.url) void navigator.clipboard.writeText(selectedArticle.url)
          else if (selectedArticle?.externalUrl) void navigator.clipboard.writeText(selectedArticle.externalUrl)
          break
        case 'copyExternalUrl':
          if (selectedArticle?.externalUrl) void navigator.clipboard.writeText(selectedArticle.externalUrl)
          break
        case 'deleteSelected':
          handleDeleteCurrentSelection()
          break
        case 'focusSearch':
          searchInputRef.current?.focus()
          searchInputRef.current?.select()
          break
        case 'findInArticle':
          setFindOpen(true)
          break
        case 'cleanUp':
          setSessionKeptReadIds(new Set())
          break
        case 'nextUnread':
          goToNextUnread()
          break
        case 'gotoSmart':
          if (payload === 'today' || payload === 'unread' || payload === 'starred') {
            handleSelectSidebar({ kind: 'smart', smartId: payload })
          }
          break
        case 'toggleRead':
          if (selectedArticleIds.length > 0) {
            const first = articles.find((a) => a.articleId === selectedArticleIds[0])
            const nextRead = first ? !first.read : true
            if (nextRead) {
              setSessionKeptReadIds((prev) => {
                const copy = new Set(prev)
                selectedArticleIds.forEach((id) => copy.add(id))
                return copy
              })
            }
            void window.nnw.markArticlesRead(selectedArticleIds, nextRead)
          }
          break
        case 'toggleStarred':
          if (selectedArticleIds.length > 0) {
            const first = articles.find((a) => a.articleId === selectedArticleIds[0])
            const nextStar = first ? !first.starred : true
            void window.nnw.markArticlesStarred(selectedArticleIds, nextStar)
          }
          break
        case 'markAllAsRead':
          void window.nnw.markAllRead(selection)
          break
        case 'markAboveAsRead':
          if (selectedArticleIds.length > 0) {
            const idx = articles.findIndex((a) => a.articleId === selectedArticleIds[0])
            if (idx > 0) {
              void window.nnw.markArticlesRead(
                articles.slice(0, idx).map((a) => a.articleId),
                true
              )
            }
          }
          break
        case 'markBelowAsRead':
          if (selectedArticleIds.length > 0) {
            const idx = articles.findIndex((a) => a.articleId === selectedArticleIds[0])
            if (idx >= 0 && idx < articles.length - 1) {
              void window.nnw.markArticlesRead(
                articles.slice(idx + 1).map((a) => a.articleId),
                true
              )
            }
          }
          break
        case 'markOlderAsRead':
          if (selectedArticle) {
            const refTime = selectedArticle.datePublished ?? selectedArticle.dateArrived
            const older = articles
              .filter((a) => (a.datePublished ?? a.dateArrived) < refTime && !a.read)
              .map((a) => a.articleId)
            if (older.length > 0) void window.nnw.markArticlesRead(older, true)
          }
          break
        case 'toggleReaderView':
          void toggleReaderView()
          break
        case 'openInBrowser':
          openArticleInBrowser(selectedArticle)
          break
      }
    },
    [
      selection,
      selectedArticle,
      selectedArticleIds,
      articles,
      goToNextUnread,
      handleSelectSidebar,
      handleDeleteCurrentSelection,
      toggleReaderView,
      openArticleInBrowser
    ]
  )

  // Listen to native Electron application menu commands
  useEffect(() => {
    return window.nnw.onMenuCommand(({ cmd, payload }) => executeCommand(cmd, payload))
  }, [executeCommand])

  // Complete NetNewsWire 7.3 Keyboard Engine (Global + Sidebar + Timeline + Detail)
  const handleShortcutKey = useCallback(
    (ev: { key: string; shiftKey: boolean; ctrlKey: boolean; altKey: boolean; preventDefault?: () => void }) => {
      const k = ev.key
      const ctrl = ev.ctrlKey
      const shift = ev.shiftKey
      const alt = ev.altKey

      // Ctrl combos
      if (ctrl && !alt && !shift && k.toLowerCase() === 'n') {
        ev.preventDefault?.()
        executeCommand('newFeed')
        return
      }
      if (ctrl && shift && k.toLowerCase() === 'n') {
        ev.preventDefault?.()
        executeCommand('newFolder')
        return
      }
      if (ctrl && !shift && k.toLowerCase() === 'r') {
        ev.preventDefault?.()
        executeCommand('refresh')
        return
      }
      if (ctrl && shift && k.toLowerCase() === 'r') {
        ev.preventDefault?.()
        executeCommand('toggleReaderView')
        return
      }
      if (ctrl && !shift && !alt && k.toLowerCase() === 'f') {
        ev.preventDefault?.()
        executeCommand('findInArticle')
        return
      }
      if (ctrl && alt && k.toLowerCase() === 'f') {
        ev.preventDefault?.()
        executeCommand('focusSearch')
        return
      }
      if (ctrl && k === ',') {
        ev.preventDefault?.()
        void window.nnw.openAuxWindow('preferences')
        return
      }
      if (ctrl && !shift && k.toLowerCase() === 'i') {
        ev.preventDefault?.()
        void window.nnw.openAuxWindow('inspector')
        return
      }
      if (ctrl && k === "'") {
        ev.preventDefault?.()
        executeCommand('cleanUp')
        return
      }
      if (ctrl && k === '/') {
        ev.preventDefault?.()
        goToNextUnread()
        return
      }
      if (ctrl && k === '1') {
        ev.preventDefault?.()
        handleSelectSidebar({ kind: 'smart', smartId: 'today' })
        return
      }
      if (ctrl && k === '2') {
        ev.preventDefault?.()
        handleSelectSidebar({ kind: 'smart', smartId: 'unread' })
        return
      }
      if (ctrl && k === '3') {
        ev.preventDefault?.()
        handleSelectSidebar({ kind: 'smart', smartId: 'starred' })
        return
      }
      if (ctrl && k === '6') {
        ev.preventDefault?.()
        void window.nnw.openAuxWindow('dinosaurs')
        return
      }
      if (ctrl && k === '7') {
        ev.preventDefault?.()
        void window.nnw.openAuxWindow('currentActivity')
        return
      }
      if (ctrl && k === '8') {
        ev.preventDefault?.()
        void window.nnw.openAuxWindow('activityLog')
        return
      }
      if (ctrl && k === '9') {
        ev.preventDefault?.()
        void window.nnw.openAuxWindow('errorLog')
        return
      }
      if (ctrl && shift && k.toLowerCase() === 's') {
        ev.preventDefault?.()
        updateSettings({ showSidebar: !settings.showSidebar })
        return
      }
      if (ctrl && shift && k.toLowerCase() === 'h') {
        ev.preventDefault?.()
        updateSettings({ hideReadArticles: !settings.hideReadArticles })
        return
      }
      if (ctrl && shift && k.toLowerCase() === 'f') {
        ev.preventDefault?.()
        updateSettings({ hideReadFeeds: !settings.hideReadFeeds })
        return
      }
      if (ctrl && !shift && !alt && k.toLowerCase() === 'k') {
        ev.preventDefault?.()
        executeCommand('markAllAsRead')
        return
      }
      if (ctrl && alt && k.toLowerCase() === 'k') {
        ev.preventDefault?.()
        executeCommand('markAboveAsRead')
        return
      }
      if (ctrl && shift && k.toLowerCase() === 'k') {
        ev.preventDefault?.()
        executeCommand('markBelowAsRead')
        return
      }
      if (ctrl && shift && k.toLowerCase() === 'u') {
        ev.preventDefault?.()
        executeCommand('toggleRead')
        return
      }
      if (ctrl && shift && k.toLowerCase() === 'l') {
        ev.preventDefault?.()
        executeCommand('toggleStarred')
        return
      }
      if (ctrl && !shift && k.toLowerCase() === 'z') {
        ev.preventDefault?.()
        void window.nnw.undo()
        return
      }
      if (ctrl && shift && k.toLowerCase() === 'z') {
        ev.preventDefault?.()
        void window.nnw.redo()
        return
      }

      if (ctrl || alt) return

      // Unmodified Global Shortcuts (Exact GlobalKeyboardShortcuts.plist)
      if (k === ' ') {
        ev.preventDefault?.()
        if (shift) {
          iframeRef.current?.contentWindow?.postMessage({ source: 'nnw-host', type: 'scrollUp' }, '*')
        } else if (selectedArticle) {
          iframeRef.current?.contentWindow?.postMessage({ source: 'nnw-host', type: 'scrollDownOrNext' }, '*')
        } else {
          goToNextUnread()
        }
        return
      }
      if (k === 'n' || k === '+') {
        ev.preventDefault?.()
        goToNextUnread()
        return
      }
      if (k === '-') {
        ev.preventDefault?.()
        goToPreviousUnread()
        return
      }
      if (k === 'r' || k === 'u') {
        ev.preventDefault?.()
        executeCommand('toggleRead')
        return
      }
      if (k === 'k') {
        ev.preventDefault?.()
        executeCommand('markAllAsRead')
        return
      }
      if (k === 'm') {
        ev.preventDefault?.()
        if (selectedArticleIds.length > 0) {
          void window.nnw.markArticlesRead(selectedArticleIds, false).then(() => goToNextUnread())
        }
        return
      }
      if (k === 'l') {
        ev.preventDefault?.()
        void window.nnw.markAllRead(selection).then(() => goToNextUnread())
        return
      }
      if (k === 'o') {
        ev.preventDefault?.()
        executeCommand('markOlderAsRead')
        return
      }
      if (k === 's') {
        ev.preventDefault?.()
        executeCommand('toggleStarred')
        return
      }
      if (k === 'b' || k === 'B' || k === 'Enter') {
        ev.preventDefault?.()
        openArticleInBrowser(selectedArticle)
        return
      }
      if (k === 'a') {
        ev.preventDefault?.()
        stepSidebarFeed(-1)
        return
      }
      if (k === 'z') {
        ev.preventDefault?.()
        stepSidebarFeed(1)
        return
      }

      // Pane-specific navigation (SidebarKeyboardShortcuts / TimelineKeyboardShortcuts / DetailKeyboardShortcuts)
      if (focusedPane === 'sidebar') {
        if (k === 'ArrowDown') {
          ev.preventDefault?.()
          stepSidebarFeed(1)
        } else if (k === 'ArrowUp') {
          ev.preventDefault?.()
          stepSidebarFeed(-1)
        } else if (k === 'ArrowRight' || k === 'Tab') {
          ev.preventDefault?.()
          setFocusedPane('timeline')
          timelineRef.current?.focus()
        } else if (k === ',' && selection.kind === 'folder') {
          setExpandedFolders((p) => ({ ...p, [selection.folderId]: false }))
        } else if (k === '.' && selection.kind === 'folder') {
          setExpandedFolders((p) => ({ ...p, [selection.folderId]: true }))
        } else if (k === ';') {
          const collapsed: Record<string, boolean> = {}
          tree?.accounts.forEach((a) => a.folders.forEach((fg) => (collapsed[fg.folder.id] = false)))
          setExpandedFolders(collapsed)
        } else if (k === "'") {
          setExpandedFolders({})
        } else if (k === 'Delete' || k === 'Backspace') {
          handleDeleteCurrentSelection()
        }
      } else if (focusedPane === 'timeline') {
        if (k === 'ArrowDown' || k === 'ArrowUp') {
          ev.preventDefault?.()
          if (articles.length === 0) return
          const curIdx =
            selectedArticleIds.length > 0
              ? articles.findIndex((a) => a.articleId === selectedArticleIds[0])
              : -1
          const nextIdx =
            k === 'ArrowDown'
              ? Math.min(articles.length - 1, curIdx + 1)
              : Math.max(0, curIdx <= 0 ? 0 : curIdx - 1)
          const nextArt = articles[nextIdx]
          if (nextArt) {
            void selectArticleAndMarkRead([nextArt.articleId])
            scrollArticleIntoView(nextArt.articleId)
          }
        } else if (k === 'ArrowLeft') {
          ev.preventDefault?.()
          setFocusedPane('sidebar')
          sidebarRef.current?.focus()
        } else if (k === 'ArrowRight') {
          ev.preventDefault?.()
          setFocusedPane('detail')
          iframeRef.current?.focus()
        }
      } else if (focusedPane === 'detail') {
        if (k === 'ArrowLeft') {
          ev.preventDefault?.()
          setFocusedPane('timeline')
          timelineRef.current?.focus()
        }
      }
    },
    [
      executeCommand,
      goToNextUnread,
      goToPreviousUnread,
      handleSelectSidebar,
      updateSettings,
      settings.showSidebar,
      settings.hideReadArticles,
      settings.hideReadFeeds,
      selectedArticle,
      selectedArticleIds,
      selection,
      openArticleInBrowser,
      stepSidebarFeed,
      focusedPane,
      tree,
      handleDeleteCurrentSelection,
      articles,
      selectArticleAndMarkRead,
      scrollArticleIntoView
    ]
  )

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        if (e.ctrlKey && e.key.toLowerCase() === 'r') {
          // allow refresh
        } else {
          return
        }
      }
      handleShortcutKey({
        key: e.key,
        shiftKey: e.shiftKey,
        ctrlKey: e.ctrlKey || e.metaKey,
        altKey: e.altKey,
        preventDefault: () => e.preventDefault()
      })
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleShortcutKey])

  // Split pane drag handlers
  const startVerticalDrag = (which: 'sidebar' | 'timeline', startEvent: React.MouseEvent) => {
    startEvent.preventDefault()
    const startX = startEvent.clientX
    const startVal = which === 'sidebar' ? settings.sidebarWidth : settings.timelineWidth
    const onMove = (e: MouseEvent) => {
      const delta = e.clientX - startX
      const clamped =
        which === 'sidebar'
          ? Math.max(170, Math.min(460, startVal + delta))
          : Math.max(240, Math.min(680, startVal + delta))
      setSettings((prev) =>
        which === 'sidebar' ? { ...prev, sidebarWidth: clamped } : { ...prev, timelineWidth: clamped }
      )
    }
    const onUp = (e: MouseEvent) => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      const delta = e.clientX - startX
      const clamped =
        which === 'sidebar'
          ? Math.max(170, Math.min(460, startVal + delta))
          : Math.max(240, Math.min(680, startVal + delta))
      updateSettings(which === 'sidebar' ? { sidebarWidth: clamped } : { timelineWidth: clamped })
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const startHorizontalDrag = (startEvent: React.MouseEvent) => {
    startEvent.preventDefault()
    const startY = startEvent.clientY
    const startVal = settings.columnTimelineHeight
    const onMove = (e: MouseEvent) => {
      const clamped = Math.max(140, Math.min(window.innerHeight - 240, startVal + (e.clientY - startY)))
      setSettings((prev) => ({ ...prev, columnTimelineHeight: clamped }))
    }
    const onUp = (e: MouseEvent) => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      const clamped = Math.max(140, Math.min(window.innerHeight - 240, startVal + (e.clientY - startY)))
      updateSettings({ columnTimelineHeight: clamped })
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  // Dynamic window title matching active feed / smart feed
  const windowTitle = useMemo(() => {
    if (searchQuery.trim()) return `${t(locale, 'searchResults')}: ${searchQuery.trim()} — NetNewsWire`
    if (selection.kind === 'smart') {
      const map = { today: t(locale, 'today'), unread: t(locale, 'allUnread'), starred: t(locale, 'starred'), search: t(locale, 'searchResults') }
      return `${map[selection.smartId]} — NetNewsWire`
    }
    if (tree && selection.kind === 'feed') {
      const f = tree.accounts
        .flatMap((a) => [...a.topLevelFeeds, ...a.folders.flatMap((fg) => fg.feeds)])
        .find((x) => x.id === selection.feedId)
      if (f) return `${f.editedName || f.title} — NetNewsWire`
    }
    if (tree && selection.kind === 'folder') {
      const fld = tree.accounts.flatMap((a) => a.folders.map((fg) => fg.folder)).find((x) => x.id === selection.folderId)
      if (fld) return `${fld.name} — NetNewsWire`
    }
    return 'NetNewsWire'
  }, [selection, tree, searchQuery, locale])

  const isRefreshing = currentActivity.length > 0
  const activityText =
    currentActivity.length > 0
      ? currentActivity[0].total > 0
        ? `${currentActivity[0].title} (${currentActivity[0].completed}/${currentActivity[0].total})`
        : currentActivity[0].title
      : null

  const timelineComponent = (
    <Timeline
      locale={locale}
      settings={settings}
      selection={selection}
      articles={articles}
      selectedIds={selectedArticleIds}
      focused={focusedPane === 'timeline'}
      timelineRef={timelineRef}
      onFocus={() => setFocusedPane('timeline')}
      onSelectArticles={(ids) => void selectArticleAndMarkRead(ids)}
      onToggleRead={(ids, nextRead) => void window.nnw.markArticlesRead(ids, nextRead)}
      onToggleStarred={(ids, nextStar) => void window.nnw.markArticlesStarred(ids, nextStar)}
      onMarkAboveRead={(id) => {
        const idx = articles.findIndex((a) => a.articleId === id)
        if (idx > 0) void window.nnw.markArticlesRead(articles.slice(0, idx).map((a) => a.articleId), true)
      }}
      onMarkBelowRead={(id) => {
        const idx = articles.findIndex((a) => a.articleId === id)
        if (idx >= 0 && idx < articles.length - 1) {
          void window.nnw.markArticlesRead(articles.slice(idx + 1).map((a) => a.articleId), true)
        }
      }}
      onMarkOlderRead={(id) => {
        const target = articles.find((a) => a.articleId === id)
        if (!target) return
        const refTs = target.datePublished ?? target.dateArrived
        const older = articles.filter((a) => (a.datePublished ?? a.dateArrived) < refTs && !a.read).map((a) => a.articleId)
        if (older.length > 0) void window.nnw.markArticlesRead(older, true)
      }}
      onMarkAllRead={() => void window.nnw.markAllRead(selection)}
      onOpenInBrowser={(art) => openArticleInBrowser(art)}
      onUpdateSettings={updateSettings}
    />
  )

  const detailComponent = (
    <ArticleDetail
      locale={locale}
      rendered={rendered}
      readerModeActive={readerModeActive}
      readerLoading={readerLoading}
      readerError={readerError}
      findOpen={findOpen}
      iframeRef={iframeRef}
      onCloseFind={() => setFindOpen(false)}
      onExitReader={() => {
        setReaderModeActive(false)
        setReaderError(null)
      }}
      onOpenLink={(url) => void window.nnw.openExternal(url)}
      onIframeKeydown={(ev) => handleShortcutKey(ev)}
      onReachedBottomNextUnread={goToNextUnread}
      onFocus={() => setFocusedPane('detail')}
    />
  )

  return (
    <div className={`app-shell ${settings.grayscaleIcons ? 'grayscale-icons' : ''}`}>
      <MenuBar
        locale={locale}
        settings={settings}
        windowTitle={windowTitle}
        onCommand={executeCommand}
        onUpdateSettings={updateSettings}
        onOpenAux={(kind: AuxWindowKind) => void window.nnw.openAuxWindow(kind)}
      />

      {settings.showToolbar && (
        <TitleToolbar
          locale={locale}
          settings={settings}
          isRefreshing={isRefreshing}
          selectedArticle={selectedArticle}
          readerModeActive={readerModeActive}
          searchQuery={searchQuery}
          searchInputRef={searchInputRef}
          onSearchChange={setSearchQuery}
          onCommand={executeCommand}
          onUpdateSettings={updateSettings}
        />
      )}

      <div className="workspace">
        {settings.showSidebar && (
          <>
            <Sidebar
              locale={locale}
              settings={settings}
              tree={tree}
              selection={selection}
              focused={focusedPane === 'sidebar'}
              expandedFolders={expandedFolders}
              sidebarRef={sidebarRef}
              onFocus={() => setFocusedPane('sidebar')}
              onSelect={handleSelectSidebar}
              onToggleFolder={(id) =>
                setExpandedFolders((prev) => ({ ...prev, [id]: prev[id] === false ? true : false }))
              }
              onMoveFeed={(feedId, accId, fldId) => void window.nnw.moveFeed(feedId, accId, fldId)}
              onMarkSelectionRead={(sel) => void window.nnw.markAllRead(sel)}
              onOpenNewFeed={(accountId, folderId) => setAddFeedModal({ accountId, folderId })}
              onOpenNewFolder={(accountId) => setAddFolderModal({ accountId })}
              onOpenRename={(target) => setRenameTarget(target)}
              onDeleteFeed={(feed) => {
                if (window.confirm(t(locale, 'confirmDeleteFeed', { name: feed.editedName || feed.title }))) {
                  void window.nnw.deleteFeed(feed.id)
                }
              }}
              onDeleteFolder={(folder) => {
                if (window.confirm(t(locale, 'confirmDeleteFolder', { name: folder.name }))) {
                  void window.nnw.deleteFolder(folder.id, true)
                }
              }}
              onRefreshFeed={(feedId) => void window.nnw.refreshFeed(feedId)}
              onSyncAccount={(accId) => void window.nnw.syncAccount(accId)}
              onOpenInspector={() => void window.nnw.openAuxWindow('inspector')}
              onImportOpml={(accountId) => setOpmlModal({ mode: 'import', accountId })}
              onExportOpml={(accountId) => setOpmlModal({ mode: 'export', accountId })}
            />
            <div className="pane-divider-v" onMouseDown={(e) => startVerticalDrag('sidebar', e)} />
          </>
        )}

        {settings.useColumnLayout ? (
          <div className="right-column-stack">
            {timelineComponent}
            <div className="pane-divider-h" onMouseDown={startHorizontalDrag} />
            {detailComponent}
          </div>
        ) : (
          <>
            {timelineComponent}
            <div className="pane-divider-v" onMouseDown={(e) => startVerticalDrag('timeline', e)} />
            {detailComponent}
          </>
        )}
      </div>

      {settings.showStatusBar && (
        <StatusBar
          locale={locale}
          settings={settings}
          tree={tree}
          themes={themes}
          isRefreshing={isRefreshing}
          activityText={activityText}
          onCycleCountMode={() =>
            updateSettings({
              statusBarCountMode: nextStatusBarCountMode(
                settings.statusBarCountMode,
                settings.unreadCountDisplay !== 'hidden'
              )
            })
          }
          onChangeTheme={(themeName) => updateSettings({ currentThemeName: themeName })}
          onOpenCurrentActivity={() => void window.nnw.openAuxWindow('currentActivity')}
        />
      )}

      {/* Sheets / Modals */}
      {addFeedModal && (
        <AddFeedModal
          locale={locale}
          tree={tree}
          initialAccountId={addFeedModal.accountId}
          initialFolderId={addFeedModal.folderId}
          onClose={() => setAddFeedModal(null)}
          onAdded={() => void loadSidebarAndThemes()}
        />
      )}

      {addFolderModal && (
        <AddFolderModal
          locale={locale}
          tree={tree}
          initialAccountId={addFolderModal.accountId}
          onClose={() => setAddFolderModal(null)}
          onAdded={() => void loadSidebarAndThemes()}
        />
      )}

      {renameTarget && (
        <RenameModal
          locale={locale}
          initialName={
            renameTarget.kind === 'feed'
              ? renameTarget.feed.editedName || renameTarget.feed.title
              : renameTarget.folder.name
          }
          onConfirm={async (newName) => {
            if (renameTarget.kind === 'feed') {
              await window.nnw.updateFeed(renameTarget.feed.id, { editedName: newName })
            } else {
              await window.nnw.renameFolder(renameTarget.folder.id, newName)
            }
          }}
          onClose={() => setRenameTarget(null)}
        />
      )}

      {opmlModal && (
        <OpmlModal
          mode={opmlModal.mode}
          locale={locale}
          tree={tree}
          initialAccountId={opmlModal.accountId}
          onClose={() => setOpmlModal(null)}
        />
      )}
    </div>
  )
}
