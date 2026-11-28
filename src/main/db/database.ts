import crypto from 'crypto'
import type {
  AccountRecord,
  AccountStatsRow,
  AccountType,
  ArticleRecord,
  ArticleSortDirection,
  ArticleSortKey,
  AttachmentRecord,
  AuthorRecord,
  DinosaurRow,
  ErrorLogEntry,
  FeedRecord,
  FolderRecord,
  RemoteCredentials,
  SidebarSelection,
  SidebarTreeData
} from '@shared/types'
import { calculateArticleId, stripHtmlToText, type ParsedArticle } from '../parser/feed-parser'
import type { SyncStatusChange } from '../sync/types'
import { openSqliteEngine, type SqliteEngine } from './sqlite-engine'

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000

function randomId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export class NNWDatabase {
  private engine: SqliteEngine

  private constructor(engine: SqliteEngine) {
    this.engine = engine
    this.initSchema()
  }

  static async open(dbPath: string): Promise<NNWDatabase> {
    const engine = await openSqliteEngine(dbPath)
    return new NNWDatabase(engine)
  }

  get backend(): string {
    return this.engine.backend
  }

  get supportsFts5(): boolean {
    return this.engine.supportsFts5
  }

  flush(): void {
    this.engine.flush()
  }

  close(): void {
    this.engine.close()
  }

  getDatabaseSizeBytes(): number {
    return this.engine.getFileSizeBytes()
  }

  private initSchema(): void {
    this.engine.exec(`
      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        isActive INTEGER NOT NULL DEFAULT 1,
        credentialsJson TEXT,
        lastRefreshAt INTEGER,
        createdAt INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS folders (
        id TEXT PRIMARY KEY,
        accountId TEXT NOT NULL,
        name TEXT NOT NULL,
        externalId TEXT,
        sortOrder INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (accountId) REFERENCES accounts(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_folders_account ON folders(accountId);

      CREATE TABLE IF NOT EXISTS feeds (
        id TEXT PRIMARY KEY,
        accountId TEXT NOT NULL,
        folderId TEXT,
        url TEXT NOT NULL,
        title TEXT NOT NULL,
        editedName TEXT,
        homePageUrl TEXT,
        iconUrl TEXT,
        faviconUrl TEXT,
        etag TEXT,
        lastModified TEXT,
        contentHash TEXT,
        lastResponseCode INTEGER,
        lastRefreshAt INTEGER,
        alwaysShowReaderView INTEGER NOT NULL DEFAULT 0,
        notifyNewArticles INTEGER NOT NULL DEFAULT 0,
        sortOrder INTEGER NOT NULL DEFAULT 0,
        UNIQUE(accountId, url),
        FOREIGN KEY (accountId) REFERENCES accounts(id) ON DELETE CASCADE,
        FOREIGN KEY (folderId) REFERENCES folders(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_feeds_account ON feeds(accountId);
      CREATE INDEX IF NOT EXISTS idx_feeds_folder ON feeds(folderId);

      CREATE TABLE IF NOT EXISTS articles (
        articleId TEXT NOT NULL PRIMARY KEY,
        accountId TEXT NOT NULL,
        feedId TEXT NOT NULL,
        uniqueId TEXT NOT NULL,
        title TEXT,
        contentHtml TEXT,
        contentText TEXT,
        markdown TEXT,
        url TEXT,
        externalUrl TEXT,
        summary TEXT,
        imageUrl TEXT,
        bannerImageUrl TEXT,
        thumbnailUrl TEXT,
        datePublished INTEGER,
        dateModified INTEGER,
        authorsJson TEXT,
        attachmentsJson TEXT,
        searchBody TEXT,
        FOREIGN KEY (accountId) REFERENCES accounts(id) ON DELETE CASCADE,
        FOREIGN KEY (feedId) REFERENCES feeds(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_articles_feed_date ON articles(feedId, datePublished, articleId);
      CREATE INDEX IF NOT EXISTS idx_articles_account ON articles(accountId);

      CREATE TABLE IF NOT EXISTS statuses (
        articleId TEXT NOT NULL PRIMARY KEY,
        accountId TEXT NOT NULL,
        read INTEGER NOT NULL DEFAULT 0,
        starred INTEGER NOT NULL DEFAULT 0,
        dateArrived INTEGER NOT NULL DEFAULT 0,
        readUpdatedAt INTEGER NOT NULL DEFAULT 0,
        starredUpdatedAt INTEGER NOT NULL DEFAULT 0
      );

      CREATE INDEX IF NOT EXISTS idx_statuses_account_read ON statuses(accountId, read);
      CREATE INDEX IF NOT EXISTS idx_statuses_starred ON statuses(starred);
      CREATE INDEX IF NOT EXISTS idx_statuses_arrived ON statuses(dateArrived);

      CREATE TABLE IF NOT EXISTS sync_queue (
        accountId TEXT NOT NULL,
        articleId TEXT NOT NULL,
        statusKey TEXT NOT NULL,
        flag INTEGER NOT NULL DEFAULT 0,
        updatedAt INTEGER NOT NULL,
        PRIMARY KEY (accountId, articleId, statusKey)
      );

      CREATE TABLE IF NOT EXISTS error_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        date INTEGER NOT NULL,
        sourceName TEXT NOT NULL,
        sourceType TEXT NOT NULL,
        operation TEXT NOT NULL DEFAULT '',
        message TEXT NOT NULL
      );
    `)

    if (this.engine.supportsFts5) {
      this.engine.exec(`
        CREATE VIRTUAL TABLE IF NOT EXISTS articles_fts USING fts5(
          articleId UNINDEXED,
          title,
          body
        );
      `)
    }
  }

  // ==================== Accounts ====================

  listAccounts(): AccountRecord[] {
    const rows = this.engine
      .prepare('SELECT * FROM accounts ORDER BY createdAt ASC')
      .all<Record<string, unknown>>()
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      type: String(r.type) as AccountType,
      isActive: Boolean(r.isActive),
      credentials: safeJsonParse<RemoteCredentials | undefined>(r.credentialsJson, undefined),
      lastRefreshAt: r.lastRefreshAt != null ? Number(r.lastRefreshAt) : null,
      createdAt: Number(r.createdAt)
    }))
  }

  getAccount(id: string): AccountRecord | undefined {
    return this.listAccounts().find((a) => a.id === id)
  }

  createAccount(input: {
    id?: string
    name: string
    type: AccountType
    isActive?: boolean
    credentials?: RemoteCredentials
  }): AccountRecord {
    const id = input.id || randomId('acc')
    const now = Date.now()
    this.engine
      .prepare(
        'INSERT INTO accounts (id, name, type, isActive, credentialsJson, lastRefreshAt, createdAt) VALUES (?, ?, ?, ?, ?, NULL, ?)'
      )
      .run(
        id,
        input.name,
        input.type,
        input.isActive === false ? 0 : 1,
        input.credentials ? JSON.stringify(input.credentials) : null,
        now
      )
    return this.getAccount(id)!
  }

  updateAccount(
    id: string,
    patch: Partial<{
      name: string
      isActive: boolean
      credentials: RemoteCredentials
      lastRefreshAt: number | null
    }>
  ): AccountRecord | undefined {
    const cur = this.getAccount(id)
    if (!cur) return undefined
    const name = patch.name ?? cur.name
    const isActive = patch.isActive ?? cur.isActive
    const credentials = patch.credentials !== undefined ? patch.credentials : cur.credentials
    const lastRefreshAt = patch.lastRefreshAt !== undefined ? patch.lastRefreshAt : cur.lastRefreshAt ?? null

    this.engine
      .prepare('UPDATE accounts SET name = ?, isActive = ?, credentialsJson = ?, lastRefreshAt = ? WHERE id = ?')
      .run(name, isActive ? 1 : 0, credentials ? JSON.stringify(credentials) : null, lastRefreshAt, id)

    return this.getAccount(id)
  }

  deleteAccount(id: string): void {
    this.engine.transaction(() => {
      if (this.engine.supportsFts5) {
        this.engine
          .prepare('DELETE FROM articles_fts WHERE articleId IN (SELECT articleId FROM articles WHERE accountId = ?)')
          .run(id)
      }
      this.engine.prepare('DELETE FROM statuses WHERE accountId = ?').run(id)
      this.engine.prepare('DELETE FROM sync_queue WHERE accountId = ?').run(id)
      this.engine.prepare('DELETE FROM accounts WHERE id = ?').run(id)
    })
  }

  // ==================== Folders ====================

  listFolders(accountId?: string): FolderRecord[] {
    const rows = accountId
      ? this.engine
          .prepare('SELECT * FROM folders WHERE accountId = ? ORDER BY sortOrder ASC, name COLLATE NOCASE ASC')
          .all<Record<string, unknown>>(accountId)
      : this.engine
          .prepare('SELECT * FROM folders ORDER BY sortOrder ASC, name COLLATE NOCASE ASC')
          .all<Record<string, unknown>>()

    return rows.map((r) => ({
      id: String(r.id),
      accountId: String(r.accountId),
      name: String(r.name),
      externalId: r.externalId != null ? String(r.externalId) : null,
      sortOrder: Number(r.sortOrder ?? 0)
    }))
  }

  createFolder(accountId: string, name: string, externalId?: string | null): FolderRecord {
    const existing = this.engine
      .prepare('SELECT * FROM folders WHERE accountId = ? AND lower(name) = lower(?)')
      .get<Record<string, unknown>>(accountId, name.trim())
    if (existing) {
      return {
        id: String(existing.id),
        accountId: String(existing.accountId),
        name: String(existing.name),
        externalId: existing.externalId != null ? String(existing.externalId) : null,
        sortOrder: Number(existing.sortOrder ?? 0)
      }
    }
    const id = randomId('fld')
    this.engine
      .prepare('INSERT INTO folders (id, accountId, name, externalId, sortOrder) VALUES (?, ?, ?, ?, 0)')
      .run(id, accountId, name.trim(), externalId ?? null)
    return { id, accountId, name: name.trim(), externalId: externalId ?? null, sortOrder: 0 }
  }

  renameFolder(folderId: string, newName: string): void {
    this.engine.prepare('UPDATE folders SET name = ? WHERE id = ?').run(newName.trim(), folderId)
  }

  deleteFolder(folderId: string, deleteFeedsInside = true): void {
    this.engine.transaction(() => {
      if (deleteFeedsInside) {
        const feeds = this.engine
          .prepare('SELECT id FROM feeds WHERE folderId = ?')
          .all<{ id: string }>(folderId)
        for (const f of feeds) {
          this.deleteFeedInternal(f.id)
        }
      } else {
        this.engine.prepare('UPDATE feeds SET folderId = NULL WHERE folderId = ?').run(folderId)
      }
      this.engine.prepare('DELETE FROM folders WHERE id = ?').run(folderId)
    })
  }

  // ==================== Feeds ====================

  private mapFeedRow(r: Record<string, unknown>): FeedRecord {
    return {
      id: String(r.id),
      accountId: String(r.accountId),
      folderId: r.folderId != null ? String(r.folderId) : null,
      url: String(r.url),
      title: String(r.title),
      editedName: r.editedName != null ? String(r.editedName) : null,
      homePageUrl: r.homePageUrl != null ? String(r.homePageUrl) : null,
      iconUrl: r.iconUrl != null ? String(r.iconUrl) : null,
      faviconUrl: r.faviconUrl != null ? String(r.faviconUrl) : null,
      etag: r.etag != null ? String(r.etag) : null,
      lastModified: r.lastModified != null ? String(r.lastModified) : null,
      contentHash: r.contentHash != null ? String(r.contentHash) : null,
      lastResponseCode: r.lastResponseCode != null ? Number(r.lastResponseCode) : null,
      lastRefreshAt: r.lastRefreshAt != null ? Number(r.lastRefreshAt) : null,
      alwaysShowReaderView: Boolean(r.alwaysShowReaderView),
      notifyNewArticles: Boolean(r.notifyNewArticles),
      sortOrder: Number(r.sortOrder ?? 0)
    }
  }

  listFeeds(accountId?: string): FeedRecord[] {
    const rows = accountId
      ? this.engine
          .prepare('SELECT * FROM feeds WHERE accountId = ? ORDER BY COALESCE(editedName, title) COLLATE NOCASE ASC')
          .all<Record<string, unknown>>(accountId)
      : this.engine
          .prepare('SELECT * FROM feeds ORDER BY COALESCE(editedName, title) COLLATE NOCASE ASC')
          .all<Record<string, unknown>>()
    return rows.map((r) => this.mapFeedRow(r))
  }

  getFeed(feedId: string): FeedRecord | undefined {
    const row = this.engine.prepare('SELECT * FROM feeds WHERE id = ?').get<Record<string, unknown>>(feedId)
    return row ? this.mapFeedRow(row) : undefined
  }

  findFeedByUrl(accountId: string, url: string): FeedRecord | undefined {
    const row = this.engine
      .prepare('SELECT * FROM feeds WHERE accountId = ? AND url = ?')
      .get<Record<string, unknown>>(accountId, url)
    return row ? this.mapFeedRow(row) : undefined
  }

  upsertFeed(input: {
    accountId: string
    folderId?: string | null
    url: string
    title: string
    editedName?: string | null
    homePageUrl?: string | null
    iconUrl?: string | null
    faviconUrl?: string | null
    alwaysShowReaderView?: boolean
    notifyNewArticles?: boolean
  }): FeedRecord {
    const existing = this.findFeedByUrl(input.accountId, input.url)
    if (existing) {
      this.engine
        .prepare(
          `UPDATE feeds SET
            folderId = COALESCE(?, folderId),
            title = ?,
            editedName = COALESCE(?, editedName),
            homePageUrl = COALESCE(?, homePageUrl),
            iconUrl = COALESCE(?, iconUrl),
            faviconUrl = COALESCE(?, faviconUrl)
          WHERE id = ?`
        )
        .run(
          input.folderId !== undefined ? input.folderId : null,
          input.title || existing.title,
          input.editedName !== undefined ? input.editedName : null,
          input.homePageUrl ?? null,
          input.iconUrl ?? null,
          input.faviconUrl ?? null,
          existing.id
        )
      return this.getFeed(existing.id)!
    }

    const id = randomId('feed')
    this.engine
      .prepare(
        `INSERT INTO feeds (
          id, accountId, folderId, url, title, editedName, homePageUrl, iconUrl, faviconUrl,
          alwaysShowReaderView, notifyNewArticles, sortOrder
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
      )
      .run(
        id,
        input.accountId,
        input.folderId ?? null,
        input.url,
        input.title || input.url,
        input.editedName ?? null,
        input.homePageUrl ?? null,
        input.iconUrl ?? null,
        input.faviconUrl ?? null,
        input.alwaysShowReaderView ? 1 : 0,
        input.notifyNewArticles ? 1 : 0
      )
    return this.getFeed(id)!
  }

  updateFeed(
    feedId: string,
    patch: Partial<{
      folderId: string | null
      title: string
      editedName: string | null
      homePageUrl: string | null
      iconUrl: string | null
      faviconUrl: string | null
      etag: string | null
      lastModified: string | null
      contentHash: string | null
      lastResponseCode: number | null
      lastRefreshAt: number | null
      alwaysShowReaderView: boolean
      notifyNewArticles: boolean
    }>
  ): FeedRecord | undefined {
    const cur = this.getFeed(feedId)
    if (!cur) return undefined

    this.engine
      .prepare(
        `UPDATE feeds SET
          folderId = ?, title = ?, editedName = ?, homePageUrl = ?,
          iconUrl = ?, faviconUrl = ?, etag = ?, lastModified = ?,
          contentHash = ?, lastResponseCode = ?, lastRefreshAt = ?,
          alwaysShowReaderView = ?, notifyNewArticles = ?
         WHERE id = ?`
      )
      .run(
        patch.folderId !== undefined ? patch.folderId : cur.folderId ?? null,
        patch.title ?? cur.title,
        patch.editedName !== undefined ? patch.editedName : cur.editedName ?? null,
        patch.homePageUrl !== undefined ? patch.homePageUrl : cur.homePageUrl ?? null,
        patch.iconUrl !== undefined ? patch.iconUrl : cur.iconUrl ?? null,
        patch.faviconUrl !== undefined ? patch.faviconUrl : cur.faviconUrl ?? null,
        patch.etag !== undefined ? patch.etag : cur.etag ?? null,
        patch.lastModified !== undefined ? patch.lastModified : cur.lastModified ?? null,
        patch.contentHash !== undefined ? patch.contentHash : cur.contentHash ?? null,
        patch.lastResponseCode !== undefined ? patch.lastResponseCode : cur.lastResponseCode ?? null,
        patch.lastRefreshAt !== undefined ? patch.lastRefreshAt : cur.lastRefreshAt ?? null,
        (patch.alwaysShowReaderView ?? cur.alwaysShowReaderView) ? 1 : 0,
        (patch.notifyNewArticles ?? cur.notifyNewArticles) ? 1 : 0,
        feedId
      )
    return this.getFeed(feedId)
  }

  private deleteFeedInternal(feedId: string): void {
    if (this.engine.supportsFts5) {
      this.engine
        .prepare('DELETE FROM articles_fts WHERE articleId IN (SELECT articleId FROM articles WHERE feedId = ?)')
        .run(feedId)
    }
    this.engine.prepare('DELETE FROM feeds WHERE id = ?').run(feedId)
  }

  deleteFeed(feedId: string): void {
    this.engine.transaction(() => {
      this.deleteFeedInternal(feedId)
    })
  }

  moveFeed(feedId: string, targetAccountId: string, targetFolderId: string | null): void {
    const feed = this.getFeed(feedId)
    if (!feed) return
    this.engine.transaction(() => {
      this.engine
        .prepare('UPDATE feeds SET accountId = ?, folderId = ? WHERE id = ?')
        .run(targetAccountId, targetFolderId, feedId)
      if (feed.accountId !== targetAccountId) {
        this.engine.prepare('UPDATE articles SET accountId = ? WHERE feedId = ?').run(targetAccountId, feedId)
        this.engine
          .prepare(
            'UPDATE statuses SET accountId = ? WHERE articleId IN (SELECT articleId FROM articles WHERE feedId = ?)'
          )
          .run(targetAccountId, feedId)
      }
    })
  }

  // ==================== Articles & Statuses ====================

  upsertArticles(
    accountId: string,
    feedId: string,
    items: Array<{ article: ParsedArticle; read?: boolean; starred?: boolean }>
  ): { newCount: number; updatedCount: number; newArticleIds: string[] } {
    let newCount = 0
    let updatedCount = 0
    const newArticleIds: string[] = []
    const now = Date.now()

    this.engine.transaction(() => {
      const checkArt = this.engine.prepare('SELECT articleId FROM articles WHERE articleId = ?')
      const insertArt = this.engine.prepare(`
        INSERT INTO articles (
          articleId, accountId, feedId, uniqueId, title, contentHtml, contentText, markdown,
          url, externalUrl, summary, imageUrl, bannerImageUrl, thumbnailUrl,
          datePublished, dateModified, authorsJson, attachmentsJson, searchBody
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      const updateArt = this.engine.prepare(`
        UPDATE articles SET
          title = ?, contentHtml = ?, contentText = ?, markdown = ?,
          url = ?, externalUrl = ?, summary = ?, imageUrl = ?, bannerImageUrl = ?, thumbnailUrl = ?,
          datePublished = COALESCE(?, datePublished), dateModified = ?, authorsJson = ?, attachmentsJson = ?, searchBody = ?
        WHERE articleId = ?
      `)
      const checkStatus = this.engine.prepare('SELECT articleId FROM statuses WHERE articleId = ?')
      const insertStatus = this.engine.prepare(`
        INSERT INTO statuses (articleId, accountId, read, starred, dateArrived, readUpdatedAt, starredUpdatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      const updateStatus = this.engine.prepare(`
        UPDATE statuses SET read = ?, starred = ?, readUpdatedAt = ?, starredUpdatedAt = ? WHERE articleId = ?
      `)

      const deleteFts = this.engine.supportsFts5
        ? this.engine.prepare('DELETE FROM articles_fts WHERE articleId = ?')
        : null
      const insertFts = this.engine.supportsFts5
        ? this.engine.prepare('INSERT INTO articles_fts (articleId, title, body) VALUES (?, ?, ?)')
        : null

      for (const entry of items) {
        const a = entry.article
        const articleId = calculateArticleId(feedId, a.uniqueId)
        const searchBody = stripHtmlToText(a.contentHtml ?? a.contentText ?? a.summary ?? '')
        const authorsJson = JSON.stringify(a.authors || [])
        const attachmentsJson = JSON.stringify(a.attachments || [])

        const exists = checkArt.get(articleId)
        if (!exists) {
          insertArt.run(
            articleId,
            accountId,
            feedId,
            a.uniqueId,
            a.title,
            a.contentHtml,
            a.contentText,
            a.markdown,
            a.url,
            a.externalUrl,
            a.summary,
            a.imageUrl,
            a.bannerImageUrl,
            a.thumbnailUrl,
            a.datePublished,
            a.dateModified,
            authorsJson,
            attachmentsJson,
            searchBody
          )
          newCount++
          newArticleIds.push(articleId)
        } else {
          updateArt.run(
            a.title,
            a.contentHtml,
            a.contentText,
            a.markdown,
            a.url,
            a.externalUrl,
            a.summary,
            a.imageUrl,
            a.bannerImageUrl,
            a.thumbnailUrl,
            a.datePublished,
            a.dateModified,
            authorsJson,
            attachmentsJson,
            searchBody,
            articleId
          )
          updatedCount++
        }

        if (deleteFts && insertFts) {
          deleteFts.run(articleId)
          insertFts.run(articleId, a.title ?? '', searchBody)
        }

        const existingStatus = checkStatus.get(articleId)
        if (!existingStatus) {
          const isRead = entry.read === true ? 1 : 0
          const isStarred = entry.starred === true ? 1 : 0
          insertStatus.run(articleId, accountId, isRead, isStarred, now, isRead ? now : 0, isStarred ? now : 0)
        } else if (typeof entry.read === 'boolean' || typeof entry.starred === 'boolean') {
          const cur = this.engine
            .prepare('SELECT read, starred, readUpdatedAt, starredUpdatedAt FROM statuses WHERE articleId = ?')
            .get<{ read: number; starred: number; readUpdatedAt: number; starredUpdatedAt: number }>(articleId)
          if (cur) {
            const nextRead = typeof entry.read === 'boolean' ? (entry.read ? 1 : 0) : cur.read
            const nextStar = typeof entry.starred === 'boolean' ? (entry.starred ? 1 : 0) : cur.starred
            updateStatus.run(
              nextRead,
              nextStar,
              typeof entry.read === 'boolean' ? now : cur.readUpdatedAt,
              typeof entry.starred === 'boolean' ? now : cur.starredUpdatedAt,
              articleId
            )
          }
        }
      }
    })

    return { newCount, updatedCount, newArticleIds }
  }

  private mapArticleRow(r: Record<string, unknown>): ArticleRecord {
    return {
      articleId: String(r.articleId),
      accountId: String(r.accountId),
      feedId: String(r.feedId),
      uniqueId: String(r.uniqueId),
      title: r.title != null ? String(r.title) : null,
      contentHtml: r.contentHtml != null ? String(r.contentHtml) : null,
      contentText: r.contentText != null ? String(r.contentText) : null,
      markdown: r.markdown != null ? String(r.markdown) : null,
      url: r.url != null ? String(r.url) : null,
      externalUrl: r.externalUrl != null ? String(r.externalUrl) : null,
      summary: r.summary != null ? String(r.summary) : null,
      imageUrl: r.imageUrl != null ? String(r.imageUrl) : null,
      bannerImageUrl: r.bannerImageUrl != null ? String(r.bannerImageUrl) : null,
      thumbnailUrl: r.thumbnailUrl != null ? String(r.thumbnailUrl) : null,
      datePublished: r.datePublished != null ? Number(r.datePublished) : null,
      dateModified: r.dateModified != null ? Number(r.dateModified) : null,
      dateArrived: Number(r.dateArrived ?? 0),
      read: Boolean(r.read),
      starred: Boolean(r.starred),
      authors: safeJsonParse<AuthorRecord[]>(r.authorsJson, []),
      attachments: safeJsonParse<AttachmentRecord[]>(r.attachmentsJson, []),
      feedName: r.feedName != null ? String(r.feedName) : undefined,
      feedUrl: r.feedUrl != null ? String(r.feedUrl) : undefined,
      feedHomePageUrl: r.feedHomePageUrl != null ? String(r.feedHomePageUrl) : null,
      feedIconUrl: r.feedIconUrl != null ? String(r.feedIconUrl) : null,
      feedAlwaysShowReaderView: Boolean(r.feedAlwaysShowReaderView)
    }
  }

  getArticle(articleId: string): ArticleRecord | undefined {
    const row = this.engine
      .prepare(`
        SELECT a.*, s.read, s.starred, s.dateArrived,
               COALESCE(f.editedName, f.title) as feedName,
               f.url as feedUrl, f.homePageUrl as feedHomePageUrl,
               COALESCE(f.iconUrl, f.faviconUrl) as feedIconUrl,
               f.alwaysShowReaderView as feedAlwaysShowReaderView
        FROM articles a
        JOIN statuses s ON s.articleId = a.articleId
        JOIN feeds f ON f.id = a.feedId
        WHERE a.articleId = ?
      `)
      .get<Record<string, unknown>>(articleId)
    return row ? this.mapArticleRow(row) : undefined
  }

  fetchArticles(params: {
    selection: SidebarSelection
    searchQuery?: string
    hideRead?: boolean
    sortKey: ArticleSortKey
    sortDirection: ArticleSortDirection
    groupByFeed: boolean
    limit?: number
  }): ArticleRecord[] {
    const where: string[] = ['acc.isActive = 1']
    const args: Array<string | number> = []

    const sel = params.selection
    if (sel.kind === 'smart') {
      if (sel.smartId === 'today') {
        const cutoff = Date.now() - TWENTY_FOUR_HOURS_MS
        where.push('(COALESCE(a.datePublished, s.dateArrived) >= ? OR s.dateArrived >= ?)')
        args.push(cutoff, cutoff)
      } else if (sel.smartId === 'unread') {
        where.push('s.read = 0')
      } else if (sel.smartId === 'starred') {
        where.push('s.starred = 1')
      }
    } else if (sel.kind === 'account') {
      where.push('a.accountId = ?')
      args.push(sel.accountId)
    } else if (sel.kind === 'folder') {
      where.push('f.folderId = ? AND a.accountId = ?')
      args.push(sel.folderId, sel.accountId)
    } else if (sel.kind === 'feed') {
      where.push('a.feedId = ?')
      args.push(sel.feedId)
    }

    if (params.hideRead && !(sel.kind === 'smart' && sel.smartId === 'starred')) {
      where.push('s.read = 0')
    }

    const q = params.searchQuery?.trim()
    if (q) {
      if (this.engine.supportsFts5 && !/["*():^-]/.test(q)) {
        const ftsTerms = q
          .split(/\s+/)
          .filter(Boolean)
          .map((tok) => `"${tok.replace(/"/g, '')}"*`)
          .join(' ')
        if (ftsTerms) {
          where.push(
            '(a.articleId IN (SELECT articleId FROM articles_fts WHERE articles_fts MATCH ?) OR lower(COALESCE(f.editedName, f.title)) LIKE ?)'
          )
          args.push(ftsTerms, `%${q.toLowerCase()}%`)
        }
      } else {
        const like = `%${q.toLowerCase()}%`
        where.push(
          '(lower(COALESCE(a.title, "")) LIKE ? OR lower(COALESCE(a.searchBody, "")) LIKE ? OR lower(COALESCE(f.editedName, f.title)) LIKE ?)'
        )
        args.push(like, like, like)
      }
    }

    const dir = params.sortDirection === 'ascending' ? 'ASC' : 'DESC'
    const logicalDateExpr = 'COALESCE(a.datePublished, s.dateArrived)'
    let primaryOrder: string
    switch (params.sortKey) {
      case 'feed':
        primaryOrder = `COALESCE(f.editedName, f.title) COLLATE NOCASE ${dir}, ${logicalDateExpr} DESC`
        break
      case 'title':
        primaryOrder = `COALESCE(a.title, a.summary, '') COLLATE NOCASE ${dir}, ${logicalDateExpr} DESC`
        break
      case 'unread':
        primaryOrder = `s.read ${dir === 'DESC' ? 'ASC' : 'DESC'}, ${logicalDateExpr} DESC`
        break
      case 'starred':
        primaryOrder = `s.starred ${dir}, ${logicalDateExpr} DESC`
        break
      case 'date':
      default:
        primaryOrder = `${logicalDateExpr} ${dir}, s.dateArrived ${dir}`
        break
    }

    const orderBy = params.groupByFeed
      ? `COALESCE(f.editedName, f.title) COLLATE NOCASE ASC, ${primaryOrder}`
      : primaryOrder

    const limit = params.limit ?? 1500
    const sql = `
      SELECT a.*, s.read, s.starred, s.dateArrived,
             COALESCE(f.editedName, f.title) as feedName,
             f.url as feedUrl, f.homePageUrl as feedHomePageUrl,
             COALESCE(f.iconUrl, f.faviconUrl) as feedIconUrl,
             f.alwaysShowReaderView as feedAlwaysShowReaderView
      FROM articles a
      JOIN statuses s ON s.articleId = a.articleId
      JOIN feeds f ON f.id = a.feedId
      JOIN accounts acc ON acc.id = a.accountId
      WHERE ${where.join(' AND ')}
      ORDER BY ${orderBy}
      LIMIT ?
    `

    const rows = this.engine.prepare(sql).all<Record<string, unknown>>(...args, limit)
    return rows.map((r) => this.mapArticleRow(r))
  }

  markArticlesStatus(
    articleIds: string[],
    statusKey: 'read' | 'starred',
    flag: boolean,
    queueForSync = true
  ): Array<{ articleId: string; previous: boolean }> {
    if (articleIds.length === 0) return []
    const now = Date.now()
    const col = statusKey === 'read' ? 'read' : 'starred'
    const tsCol = statusKey === 'read' ? 'readUpdatedAt' : 'starredUpdatedAt'
    const previousList: Array<{ articleId: string; previous: boolean }> = []

    this.engine.transaction(() => {
      const selectStmt = this.engine.prepare(`SELECT accountId, ${col} as val FROM statuses WHERE articleId = ?`)
      const updateStmt = this.engine.prepare(`UPDATE statuses SET ${col} = ?, ${tsCol} = ? WHERE articleId = ?`)
      const queueStmt = this.engine.prepare(`
        INSERT OR REPLACE INTO sync_queue (accountId, articleId, statusKey, flag, updatedAt)
        VALUES (?, ?, ?, ?, ?)
      `)

      for (const id of articleIds) {
        const cur = selectStmt.get<{ accountId: string; val: number }>(id)
        if (!cur) continue
        const prev = Boolean(cur.val)
        if (prev === flag) continue
        previousList.push({ articleId: id, previous: prev })
        updateStmt.run(flag ? 1 : 0, now, id)
        if (queueForSync) {
          queueStmt.run(cur.accountId, id, statusKey, flag ? 1 : 0, now)
        }
      }
    })

    return previousList
  }

  applyRemoteStatusUpdates(
    accountId: string,
    updates: Array<{
      articleId: string
      read?: boolean
      starred?: boolean
      readUpdatedAt?: number
      starredUpdatedAt?: number
    }>
  ): void {
    if (updates.length === 0) return
    this.engine.transaction(() => {
      const sel = this.engine.prepare(
        'SELECT read, starred, readUpdatedAt, starredUpdatedAt FROM statuses WHERE articleId = ?'
      )
      const upd = this.engine.prepare(
        'UPDATE statuses SET read = ?, starred = ?, readUpdatedAt = ?, starredUpdatedAt = ? WHERE articleId = ?'
      )
      const ins = this.engine.prepare(
        'INSERT OR IGNORE INTO statuses (articleId, accountId, read, starred, dateArrived, readUpdatedAt, starredUpdatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      for (const u of updates) {
        const cur = sel.get<{
          read: number
          starred: number
          readUpdatedAt: number
          starredUpdatedAt: number
        }>(u.articleId)
        if (!cur) {
          ins.run(
            u.articleId,
            accountId,
            u.read ? 1 : 0,
            u.starred ? 1 : 0,
            Date.now(),
            u.readUpdatedAt ?? 0,
            u.starredUpdatedAt ?? 0
          )
        } else {
          let nextRead = cur.read
          let nextReadAt = cur.readUpdatedAt
          if (typeof u.read === 'boolean' && (u.readUpdatedAt ?? 0) >= cur.readUpdatedAt) {
            nextRead = u.read ? 1 : 0
            nextReadAt = u.readUpdatedAt ?? cur.readUpdatedAt
          }
          let nextStar = cur.starred
          let nextStarAt = cur.starredUpdatedAt
          if (typeof u.starred === 'boolean' && (u.starredUpdatedAt ?? 0) >= cur.starredUpdatedAt) {
            nextStar = u.starred ? 1 : 0
            nextStarAt = u.starredUpdatedAt ?? cur.starredUpdatedAt
          }
          upd.run(nextRead, nextStar, nextReadAt, nextStarAt, u.articleId)
        }
      }
    })
  }

  getPendingSyncChanges(accountId: string): SyncStatusChange[] {
    const rows = this.engine
      .prepare('SELECT articleId, statusKey, flag, updatedAt FROM sync_queue WHERE accountId = ?')
      .all<{ articleId: string; statusKey: string; flag: number; updatedAt: number }>(accountId)

    const map = new Map<string, SyncStatusChange>()
    for (const r of rows) {
      const entry = map.get(r.articleId) ?? { articleId: r.articleId }
      if (r.statusKey === 'read') {
        entry.read = Boolean(r.flag)
        entry.readUpdatedAt = r.updatedAt
      } else if (r.statusKey === 'starred') {
        entry.starred = Boolean(r.flag)
        entry.starredUpdatedAt = r.updatedAt
      }
      map.set(r.articleId, entry)
    }
    return Array.from(map.values())
  }

  clearPendingSyncChanges(accountId: string): void {
    this.engine.prepare('DELETE FROM sync_queue WHERE accountId = ?').run(accountId)
  }

  getAccountStatuses(accountId: string): Array<{
    articleId: string
    read: boolean
    starred: boolean
    readUpdatedAt: number
    starredUpdatedAt: number
  }> {
    return this.engine
      .prepare('SELECT articleId, read, starred, readUpdatedAt, starredUpdatedAt FROM statuses WHERE accountId = ?')
      .all<{ articleId: string; read: number; starred: number; readUpdatedAt: number; starredUpdatedAt: number }>(
        accountId
      )
      .map((r) => ({
        articleId: r.articleId,
        read: Boolean(r.read),
        starred: Boolean(r.starred),
        readUpdatedAt: r.readUpdatedAt,
        starredUpdatedAt: r.starredUpdatedAt
      }))
  }

  getKnownArticleIds(accountId: string): Set<string> {
    const rows = this.engine
      .prepare('SELECT articleId FROM articles WHERE accountId = ?')
      .all<{ articleId: string }>(accountId)
    return new Set(rows.map((r) => r.articleId))
  }

  // ==================== Sidebar Tree & Smart Counts ====================

  getSidebarTree(): SidebarTreeData {
    const accounts = this.listAccounts()
    const cutoff = Date.now() - TWENTY_FOUR_HOURS_MS

    const todayRow = this.engine
      .prepare(`
        SELECT COUNT(*) as cnt
        FROM articles a
        JOIN statuses s ON s.articleId = a.articleId
        JOIN accounts acc ON acc.id = a.accountId
        WHERE acc.isActive = 1 AND s.read = 0
          AND (COALESCE(a.datePublished, s.dateArrived) >= ? OR s.dateArrived >= ?)
      `)
      .get<{ cnt: number }>(cutoff, cutoff)

    const unreadRow = this.engine
      .prepare(`
        SELECT COUNT(*) as cnt
        FROM articles a
        JOIN statuses s ON s.articleId = a.articleId
        JOIN accounts acc ON acc.id = a.accountId
        WHERE acc.isActive = 1 AND s.read = 0
      `)
      .get<{ cnt: number }>()

    const starredRow = this.engine
      .prepare(`
        SELECT COUNT(*) as cnt
        FROM articles a
        JOIN statuses s ON s.articleId = a.articleId
        JOIN accounts acc ON acc.id = a.accountId
        WHERE acc.isActive = 1 AND s.starred = 1 AND s.read = 0
      `)
      .get<{ cnt: number }>()

    const feedUnreadRows = this.engine
      .prepare(`
        SELECT a.feedId, COUNT(*) as cnt
        FROM articles a
        JOIN statuses s ON s.articleId = a.articleId
        WHERE s.read = 0
        GROUP BY a.feedId
      `)
      .all<{ feedId: string; cnt: number }>()

    const unreadByFeed = new Map<string, number>()
    for (const r of feedUnreadRows) {
      unreadByFeed.set(r.feedId, Number(r.cnt))
    }

    const accountNodes = accounts
      .filter((a) => a.isActive)
      .map((account) => {
        const folders = this.listFolders(account.id)
        const feeds = this.listFeeds(account.id).map((f) => ({
          ...f,
          unreadCount: unreadByFeed.get(f.id) ?? 0
        }))

        const folderGroups = folders.map((folder) => {
          const folderFeeds = feeds.filter((f) => f.folderId === folder.id)
          const folderUnread = folderFeeds.reduce((sum, f) => sum + (f.unreadCount ?? 0), 0)
          return { folder, unreadCount: folderUnread, feeds: folderFeeds }
        })

        const topLevelFeeds = feeds.filter((f) => !f.folderId)
        const accountUnread = feeds.reduce((sum, f) => sum + (f.unreadCount ?? 0), 0)

        return {
          account,
          unreadCount: accountUnread,
          folders: folderGroups,
          topLevelFeeds
        }
      })

    return {
      smartCounts: {
        today: Number(todayRow?.cnt ?? 0),
        unread: Number(unreadRow?.cnt ?? 0),
        starred: Number(starredRow?.cnt ?? 0)
      },
      accounts: accountNodes
    }
  }

  // ==================== Diagnostics: Dinosaurs, AccountStats, ErrorLog ====================

  getDinosaurs(monthThreshold: number): DinosaurRow[] {
    const cutoffDate = new Date()
    cutoffDate.setMonth(cutoffDate.getMonth() - monthThreshold)
    const cutoffMs = cutoffDate.getTime()

    const rows = this.engine
      .prepare(`
        SELECT f.id as feedId, f.accountId, acc.name as accountName,
               COALESCE(f.editedName, f.title) as feedName,
               f.url as feedUrl, f.lastResponseCode,
               MAX(COALESCE(a.datePublished, s.dateArrived)) as lastArticleDate
        FROM feeds f
        JOIN accounts acc ON acc.id = f.accountId
        LEFT JOIN articles a ON a.feedId = f.id
        LEFT JOIN statuses s ON s.articleId = a.articleId
        WHERE acc.isActive = 1
        GROUP BY f.id
        HAVING lastArticleDate IS NOT NULL AND lastArticleDate < ?
        ORDER BY feedName COLLATE NOCASE ASC
      `)
      .all<Record<string, unknown>>(cutoffMs)

    return rows.map((r) => ({
      id: `${r.feedUrl}_${r.accountId}`,
      accountId: String(r.accountId),
      accountName: String(r.accountName),
      feedId: String(r.feedId),
      feedName: String(r.feedName),
      feedUrl: String(r.feedUrl),
      lastArticleDate: r.lastArticleDate != null ? Number(r.lastArticleDate) : null,
      lastResponseCode: r.lastResponseCode != null ? Number(r.lastResponseCode) : null
    }))
  }

  getAccountStats(): AccountStatsRow[] {
    const accounts = this.listAccounts()
    const totalBytes = this.getDatabaseSizeBytes()
    const totalArticlesRow = this.engine.prepare('SELECT COUNT(*) as cnt FROM articles').get<{ cnt: number }>()
    const totalArticles = Math.max(1, Number(totalArticlesRow?.cnt ?? 1))

    return accounts.map((acc) => {
      const feedCount = Number(
        this.engine.prepare('SELECT COUNT(*) as cnt FROM feeds WHERE accountId = ?').get<{ cnt: number }>(acc.id)?.cnt ??
          0
      )
      const folderCount = Number(
        this.engine.prepare('SELECT COUNT(*) as cnt FROM folders WHERE accountId = ?').get<{ cnt: number }>(acc.id)
          ?.cnt ?? 0
      )
      const articleCount = Number(
        this.engine.prepare('SELECT COUNT(*) as cnt FROM articles WHERE accountId = ?').get<{ cnt: number }>(acc.id)
          ?.cnt ?? 0
      )
      const statusesCount = Number(
        this.engine.prepare('SELECT COUNT(*) as cnt FROM statuses WHERE accountId = ?').get<{ cnt: number }>(acc.id)
          ?.cnt ?? 0
      )
      const unreadCount = Number(
        this.engine
          .prepare('SELECT COUNT(*) as cnt FROM statuses WHERE accountId = ? AND read = 0')
          .get<{ cnt: number }>(acc.id)?.cnt ?? 0
      )
      const starredCount = Number(
        this.engine
          .prepare('SELECT COUNT(*) as cnt FROM statuses WHERE accountId = ? AND starred = 1')
          .get<{ cnt: number }>(acc.id)?.cnt ?? 0
      )
      const estimatedBytes =
        accounts.length === 1 ? totalBytes : Math.round((totalBytes * Math.max(1, articleCount)) / totalArticles)

      return {
        accountId: acc.id,
        name: acc.name,
        type: acc.type,
        isActive: acc.isActive,
        feedCount,
        folderCount,
        articleCount,
        statusesCount,
        unreadCount,
        starredCount,
        databaseSizeBytes: estimatedBytes
      }
    })
  }

  appendError(sourceName: string, sourceType: AccountType | 'app', operation: string, message: string): void {
    this.engine
      .prepare('INSERT INTO error_log (date, sourceName, sourceType, operation, message) VALUES (?, ?, ?, ?, ?)')
      .run(Date.now(), sourceName, sourceType, operation, message)
    // Keep most recent 500 errors
    this.engine
      .prepare('DELETE FROM error_log WHERE id NOT IN (SELECT id FROM error_log ORDER BY id DESC LIMIT 500)')
      .run()
  }

  listErrors(): ErrorLogEntry[] {
    return this.engine
      .prepare('SELECT * FROM error_log ORDER BY date DESC, id DESC LIMIT 500')
      .all<Record<string, unknown>>()
      .map((r) => ({
        id: Number(r.id),
        date: Number(r.date),
        sourceName: String(r.sourceName),
        sourceType: String(r.sourceType) as AccountType | 'app',
        operation: String(r.operation ?? ''),
        message: String(r.message)
      }))
  }

  clearErrors(): void {
    this.engine.prepare('DELETE FROM error_log').run()
  }
}
