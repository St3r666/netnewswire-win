import fs from 'fs'
import path from 'path'
import { Notification } from 'electron'
import { ACCOUNT_TYPE_META } from '@shared/defaults'
import { resolveLocale } from '@shared/i18n'
import type {
  AccountRecord,
  AccountType,
  FeedRecord,
  RemoteCredentials,
  SidebarSelection
} from '@shared/types'
import type { NNWDatabase } from '../db/database'
import { discoverFeeds, fetchWithTimeout } from '../parser/feed-finder'
import { parseFeed } from '../parser/feed-parser'
import { generateOpml, parseOpml } from '../parser/opml'
import { syncFeedbinAccount, verifyFeedbinCredentials } from '../sync/feedbin'
import { syncFeedlyAccount, verifyFeedlyCredentials } from '../sync/feedly'
import {
  cleanUpGoogleDriveStorage,
  scanGoogleDriveStats,
  syncGoogleDriveAccount
} from '../sync/google-drive'
import { syncMinifluxAccount, verifyMinifluxCredentials } from '../sync/miniflux'
import { syncNewsBlurAccount, verifyNewsBlurCredentials } from '../sync/newsblur'
import { syncReaderApiAccount, verifyReaderApiCredentials } from '../sync/reader-api'
import type { LocalSyncContext, RemoteSubscriptionSyncResult } from '../sync/types'
import type { ActivityService } from './activity-log'
import type { FaviconService } from './favicon-service'
import type { SettingsStore } from './settings-store'

interface UndoEntry {
  kind: 'status'
  statusKey: 'read' | 'starred'
  previous: Array<{ articleId: string; previous: boolean }>
  nextFlag: boolean
}

export class AccountManager {
  private db: NNWDatabase
  private settings: SettingsStore
  private activity: ActivityService
  private favicons: FaviconService
  private resourcesDir: string
  private onDataChanged: () => void
  private refreshTimer: NodeJS.Timeout | null = null
  private undoStack: UndoEntry[] = []
  private redoStack: UndoEntry[] = []
  private refreshingAccounts = new Set<string>()

  constructor(opts: {
    db: NNWDatabase
    settings: SettingsStore
    activity: ActivityService
    favicons: FaviconService
    resourcesDir: string
    onDataChanged: () => void
  }) {
    this.db = opts.db
    this.settings = opts.settings
    this.activity = opts.activity
    this.favicons = opts.favicons
    this.resourcesDir = opts.resourcesDir
    this.onDataChanged = opts.onDataChanged

    this.settings.onChange(() => this.rescheduleAutoRefresh())
  }

  ensureInitialAccount(systemLocale: string): boolean {
    const accounts = this.db.listAccounts()
    if (accounts.length > 0) return false

    const loc = resolveLocale(this.settings.get().language, systemLocale)
    const defaultName = loc === 'zh-CN' ? ACCOUNT_TYPE_META.onMyPC.defaultNameZh : ACCOUNT_TYPE_META.onMyPC.defaultNameEn
    const localAcc = this.db.createAccount({
      name: defaultName,
      type: 'onMyPC',
      isActive: true
    })

    // Import official NetNewsWire DefaultFeeds.opml on first run
    const defaultOpmlPath = path.join(this.resourcesDir, 'DefaultFeeds.opml')
    if (fs.existsSync(defaultOpmlPath)) {
      try {
        const xml = fs.readFileSync(defaultOpmlPath, 'utf-8')
        this.importOpmlXml(localAcc.id, xml)
      } catch (err) {
        this.db.appendError(localAcc.name, 'onMyPC', 'Import Default Feeds', String(err))
      }
    }
    this.onDataChanged()
    return true
  }

  rescheduleAutoRefresh(): void {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer)
      this.refreshTimer = null
    }
    const mins = this.settings.get().refreshIntervalMinutes
    if (mins > 0) {
      this.refreshTimer = setInterval(() => {
        void this.refreshAll()
      }, mins * 60_000)
    }
  }

  stop(): void {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer)
      this.refreshTimer = null
    }
  }

  // ==================== Accounts CRUD ====================

  async createAccount(input: {
    name?: string
    type: AccountType
    credentials?: RemoteCredentials
  }): Promise<AccountRecord> {
    const meta = ACCOUNT_TYPE_META[input.type]
    const creds = input.credentials

    if (input.type === 'feedbin' && creds) {
      await verifyFeedbinCredentials(creds)
    } else if (
      (input.type === 'freshRSS' ||
        input.type === 'inoreader' ||
        input.type === 'bazQux' ||
        input.type === 'theOldReader') &&
      creds
    ) {
      const token = await verifyReaderApiCredentials(input.type, creds)
      creds.accessToken = token
    } else if (input.type === 'miniflux' && creds) {
      await verifyMinifluxCredentials(creds)
    } else if (input.type === 'feedly' && creds) {
      await verifyFeedlyCredentials(creds)
    } else if (input.type === 'newsBlur' && creds) {
      await verifyNewsBlurCredentials(creds)
    }

    const account = this.db.createAccount({
      name: input.name?.trim() || meta.defaultNameEn,
      type: input.type,
      isActive: true,
      credentials: creds
    })

    this.activity.addLog(account.id, account.name, account.type, 'Account Added', `Added ${account.name}`)
    this.onDataChanged()

    // Trigger initial sync in background for remote accounts when ready
    if (meta.isRemoteSync) {
      const gd = creds?.googleDrive
      const gdriveReady =
        input.type !== 'googleDrive' ||
        (gd?.mode === 'localFolder' && Boolean(gd.localSyncFolderPath)) ||
        (gd?.mode === 'oauth' && Boolean(gd.accessToken || gd.refreshToken))
      if (gdriveReady) {
        void this.refreshAccount(account.id)
      }
    }

    return account
  }

  // ==================== Feeds & OPML ====================

  async addFeed(input: {
    accountId: string
    url: string
    title?: string
    folderId?: string | null
  }): Promise<FeedRecord> {
    const account = this.db.getAccount(input.accountId)
    if (!account) throw new Error('Account not found')

    let feedUrl = input.url.trim()
    let discoveredTitle = input.title?.trim() || ''

    try {
      const found = await discoverFeeds(feedUrl)
      if (found.length > 0) {
        feedUrl = found[0].url
        if (!discoveredTitle) discoveredTitle = found[0].title
      }
    } catch {
      // Fall back to direct URL if already normalized
    }

    const feed = this.db.upsertFeed({
      accountId: account.id,
      folderId: input.folderId ?? null,
      url: feedUrl,
      title: discoveredTitle || feedUrl,
      editedName: input.title?.trim() || null
    })

    this.onDataChanged()
    await this.refreshSingleFeed(feed.id)
    if (account.type === 'googleDrive') {
      void this.syncRemoteAccount(account)
    }
    return this.db.getFeed(feed.id) ?? feed
  }

  importOpmlXml(accountId: string, xmlContent: string): { foldersAdded: number; feedsAdded: number } {
    const parsed = parseOpml(xmlContent)
    let foldersAdded = 0
    let feedsAdded = 0

    for (const f of parsed.topLevelFeeds) {
      this.db.upsertFeed({
        accountId,
        folderId: null,
        url: f.xmlUrl,
        title: f.title,
        homePageUrl: f.htmlUrl ?? null
      })
      feedsAdded++
    }

    for (const group of parsed.folders) {
      const folder = this.db.createFolder(accountId, group.name)
      foldersAdded++
      for (const f of group.feeds) {
        this.db.upsertFeed({
          accountId,
          folderId: folder.id,
          url: f.xmlUrl,
          title: f.title,
          homePageUrl: f.htmlUrl ?? null
        })
        feedsAdded++
      }
    }

    const acc = this.db.getAccount(accountId)
    if (acc) {
      this.activity.addLog(
        acc.id,
        acc.name,
        acc.type,
        'Import OPML',
        `Imported ${feedsAdded} feeds in ${foldersAdded} folders`
      )
    }
    this.onDataChanged()
    return { foldersAdded, feedsAdded }
  }

  exportOpmlXml(accountId: string): string {
    const acc = this.db.getAccount(accountId)
    if (!acc) throw new Error('Account not found')
    const folders = this.db.listFolders(accountId)
    const feeds = this.db.listFeeds(accountId)

    const topLevelFeeds = feeds
      .filter((f) => !f.folderId)
      .map((f) => ({ title: f.editedName || f.title, xmlUrl: f.url, htmlUrl: f.homePageUrl }))

    const folderGroups = folders.map((folder) => ({
      name: folder.name,
      feeds: feeds
        .filter((f) => f.folderId === folder.id)
        .map((f) => ({ title: f.editedName || f.title, xmlUrl: f.url, htmlUrl: f.homePageUrl }))
    }))

    return generateOpml({
      title: `NetNewsWire Subscriptions - ${acc.name}`,
      topLevelFeeds,
      folders: folderGroups
    })
  }

  // ==================== Refresh & Sync ====================

  async refreshAll(): Promise<void> {
    const accounts = this.db.listAccounts().filter((a) => a.isActive)
    await Promise.all(accounts.map((a) => this.refreshAccount(a.id)))
  }

  async refreshAccount(accountId: string): Promise<void> {
    const account = this.db.getAccount(accountId)
    if (!account || !account.isActive) return
    if (this.refreshingAccounts.has(accountId)) return
    this.refreshingAccounts.add(accountId)

    try {
      const meta = ACCOUNT_TYPE_META[account.type]
      if (meta.isRemoteSync) {
        await this.syncRemoteAccount(account)
      }

      // Local & Google Drive accounts download feeds directly via HTTP;
      // server-side sync accounts already pulled entries above, but can still refresh icons/feeds if needed.
      if (account.type === 'onMyPC' || account.type === 'googleDrive') {
        const feeds = this.db.listFeeds(account.id)
        const actId = this.activity.startActivity(
          account.id,
          account.name,
          account.type,
          `Refreshing ${account.name}`,
          feeds.length
        )

        let done = 0
        let totalNew = 0
        const concurrency = 6
        const queue = [...feeds]

        const worker = async () => {
          while (queue.length > 0) {
            const feed = queue.shift()
            if (!feed) break
            const added = await this.refreshSingleFeed(feed.id, false)
            totalNew += added
            done++
            this.activity.updateActivity(actId, done, feeds.length)
          }
        }

        await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, feeds.length)) }, worker))
        this.db.updateAccount(account.id, { lastRefreshAt: Date.now() })
        this.activity.finishActivity(actId, `Refreshed ${feeds.length} feeds (${totalNew} new articles)`)
      } else {
        this.db.updateAccount(account.id, { lastRefreshAt: Date.now() })
      }
      this.onDataChanged()
    } finally {
      this.refreshingAccounts.delete(accountId)
    }
  }

  async refreshSingleFeed(feedId: string, notifyUi = true): Promise<number> {
    const feed = this.db.getFeed(feedId)
    if (!feed) return 0
    const account = this.db.getAccount(feed.accountId)
    if (!account) return 0

    try {
      const headers: Record<string, string> = {
        Accept: 'application/feed+json, application/rss+xml, application/atom+xml, application/xml, text/xml, */*;q=0.5'
      }
      if (feed.etag) headers['If-None-Match'] = feed.etag
      if (feed.lastModified) headers['If-Modified-Since'] = feed.lastModified

      const resp = await fetchWithTimeout(feed.url, { headers }, 15000)
      if (resp.status === 304) {
        this.db.updateFeed(feed.id, { lastResponseCode: 304, lastRefreshAt: Date.now() })
        return 0
      }
      if (!resp.ok) {
        this.db.updateFeed(feed.id, { lastResponseCode: resp.status, lastRefreshAt: Date.now() })
        this.db.appendError(
          account.name,
          account.type,
          `Refresh ${feed.editedName || feed.title}`,
          `HTTP ${resp.status} for ${feed.url}`
        )
        return 0
      }

      const body = await resp.text()
      const parsed = parseFeed(body, resp.url || feed.url)
      const resolvedIcon = await this.favicons.resolveFeedIconUrl(
        parsed.iconUrl || parsed.faviconUrl || feed.iconUrl,
        parsed.homePageUrl || feed.homePageUrl
      )

      this.db.updateFeed(feed.id, {
        title: parsed.title || feed.title,
        homePageUrl: parsed.homePageUrl || feed.homePageUrl,
        iconUrl: resolvedIcon || parsed.iconUrl || feed.iconUrl,
        faviconUrl: parsed.faviconUrl || feed.faviconUrl,
        etag: resp.headers.get('etag') || feed.etag,
        lastModified: resp.headers.get('last-modified') || feed.lastModified,
        lastResponseCode: resp.status,
        lastRefreshAt: Date.now()
      })

      const res = this.db.upsertArticles(
        account.id,
        feed.id,
        parsed.items.map((article) => ({ article }))
      )

      if (feed.notifyNewArticles && res.newCount > 0 && Notification.isSupported()) {
        const firstNew = res.newArticleIds[0] ? this.db.getArticle(res.newArticleIds[0]) : undefined
        const notif = new Notification({
          title: feed.editedName || feed.title,
          body:
            res.newCount === 1 && firstNew?.title
              ? firstNew.title
              : `${res.newCount} new articles`
        })
        notif.show()
      }

      if (notifyUi) {
        this.onDataChanged()
      }
      return res.newCount
    } catch (err) {
      this.db.appendError(
        account.name,
        account.type,
        `Refresh ${feed.editedName || feed.title}`,
        err instanceof Error ? err.message : String(err)
      )
      return 0
    }
  }

  async syncRemoteAccount(account: AccountRecord): Promise<void> {
    const actId = this.activity.startActivity(
      account.id,
      account.name,
      account.type,
      `Syncing ${account.name}`,
      1
    )

    try {
      const ctx: LocalSyncContext = {
        account,
        folders: this.db.listFolders(account.id),
        feeds: this.db.listFeeds(account.id),
        statuses: this.db.getAccountStatuses(account.id),
        pendingChanges: this.db.getPendingSyncChanges(account.id),
        starredArticles: this.db.fetchArticles({
          selection: { kind: 'smart', smartId: 'starred' },
          sortKey: 'date',
          sortDirection: 'descending',
          groupByFeed: false,
          limit: 500
        }).filter((a) => a.accountId === account.id)
      }

      let result: RemoteSubscriptionSyncResult
      switch (account.type) {
        case 'googleDrive':
          result = await syncGoogleDriveAccount(ctx)
          break
        case 'feedbin':
          result = await syncFeedbinAccount(ctx)
          break
        case 'freshRSS':
        case 'inoreader':
        case 'bazQux':
        case 'theOldReader':
          result = await syncReaderApiAccount(ctx)
          break
        case 'miniflux':
          result = await syncMinifluxAccount(ctx)
          break
        case 'feedly':
          result = await syncFeedlyAccount(ctx)
          break
        case 'newsBlur':
          result = await syncNewsBlurAccount(ctx)
          break
        default:
          this.activity.finishActivity(actId)
          return
      }

      // Apply remote folders
      const folderByName = new Map<string, string>()
      for (const f of result.folders) {
        const created = this.db.createFolder(account.id, f.name, f.externalId)
        folderByName.set(f.name.toLowerCase(), created.id)
      }

      // Apply remote feeds
      const feedByUrl = new Map<string, FeedRecord>()
      for (const f of result.feeds) {
        const folderId = f.folderName ? folderByName.get(f.folderName.toLowerCase()) ?? null : null
        const saved = this.db.upsertFeed({
          accountId: account.id,
          folderId,
          url: f.url,
          title: f.title,
          editedName: f.editedName ?? null,
          homePageUrl: f.homePageUrl ?? null,
          alwaysShowReaderView: f.alwaysShowReaderView,
          notifyNewArticles: f.notifyNewArticles
        })
        feedByUrl.set(f.url, saved)
      }

      // Apply remote articles (for server-side sync providers)
      if (result.articles && result.articles.length > 0) {
        const grouped = new Map<string, Array<{ article: (typeof result.articles)[number]['article']; read: boolean; starred: boolean }>>()
        for (const item of result.articles) {
          const feed = feedByUrl.get(item.feedUrl) ?? this.db.findFeedByUrl(account.id, item.feedUrl)
          if (!feed) continue
          const arr = grouped.get(feed.id) ?? []
          arr.push({ article: item.article, read: item.read, starred: item.starred })
          grouped.set(feed.id, arr)
        }
        for (const [feedId, entries] of grouped.entries()) {
          this.db.upsertArticles(account.id, feedId, entries)
        }
      }

      // Apply remote status updates (Google Drive LWW statuses)
      if (result.statusUpdates && result.statusUpdates.length > 0) {
        this.db.applyRemoteStatusUpdates(account.id, result.statusUpdates)
      }

      if (result.updatedCredentials) {
        this.db.updateAccount(account.id, { credentials: result.updatedCredentials })
      }

      this.db.clearPendingSyncChanges(account.id)
      this.activity.finishActivity(
        actId,
        `Synced ${result.feeds.length} feeds, ${result.statusUpdates?.length ?? result.articles?.length ?? 0} statuses`
      )
      this.onDataChanged()
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.db.appendError(account.name, account.type, 'Sync Account', msg)
      this.activity.finishActivity(actId, `Sync error: ${msg}`)
    }
  }

  // ==================== Article Status & Undo/Redo ====================

  markArticlesRead(articleIds: string[], read: boolean): void {
    const prev = this.db.markArticlesStatus(articleIds, 'read', read, true)
    if (prev.length > 0) {
      this.undoStack.push({ kind: 'status', statusKey: 'read', previous: prev, nextFlag: read })
      if (this.undoStack.length > 50) this.undoStack.shift()
      this.redoStack = []
      this.onDataChanged()
    }
  }

  markArticlesStarred(articleIds: string[], starred: boolean): void {
    const prev = this.db.markArticlesStatus(articleIds, 'starred', starred, true)
    if (prev.length > 0) {
      this.undoStack.push({ kind: 'status', statusKey: 'starred', previous: prev, nextFlag: starred })
      if (this.undoStack.length > 50) this.undoStack.shift()
      this.redoStack = []
      this.onDataChanged()
    }
  }

  markAllRead(selection: SidebarSelection): void {
    const articles = this.db.fetchArticles({
      selection,
      hideRead: true,
      sortKey: 'date',
      sortDirection: 'descending',
      groupByFeed: false,
      limit: 5000
    })
    this.markArticlesRead(
      articles.map((a) => a.articleId),
      true
    )
  }

  undo(): boolean {
    const entry = this.undoStack.pop()
    if (!entry) return false
    if (entry.kind === 'status') {
      const toTrue = entry.previous.filter((p) => p.previous).map((p) => p.articleId)
      const toFalse = entry.previous.filter((p) => !p.previous).map((p) => p.articleId)
      if (toTrue.length) this.db.markArticlesStatus(toTrue, entry.statusKey, true, true)
      if (toFalse.length) this.db.markArticlesStatus(toFalse, entry.statusKey, false, true)
      this.redoStack.push(entry)
      this.onDataChanged()
      return true
    }
    return false
  }

  redo(): boolean {
    const entry = this.redoStack.pop()
    if (!entry) return false
    if (entry.kind === 'status') {
      this.db.markArticlesStatus(
        entry.previous.map((p) => p.articleId),
        entry.statusKey,
        entry.nextFlag,
        true
      )
      this.undoStack.push(entry)
      this.onDataChanged()
      return true
    }
    return false
  }

  // ==================== Google Drive Stats & Clean Up ====================

  async scanGoogleDriveStats(accountId: string) {
    const account = this.db.getAccount(accountId)
    if (!account || account.type !== 'googleDrive' || !account.credentials?.googleDrive) {
      throw new Error('Google Drive account not found')
    }
    const knownIds = this.db.getKnownArticleIds(account.id)
    return await scanGoogleDriveStats(account.id, account.name, account.credentials.googleDrive, knownIds)
  }

  async cleanUpGoogleDrive(accountId: string) {
    const account = this.db.getAccount(accountId)
    if (!account || account.type !== 'googleDrive' || !account.credentials?.googleDrive) {
      throw new Error('Google Drive account not found')
    }
    const knownIds = this.db.getKnownArticleIds(account.id)
    return await cleanUpGoogleDriveStorage(account.id, account.name, account.credentials.googleDrive, knownIds)
  }
}
