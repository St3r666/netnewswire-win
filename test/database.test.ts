import { afterEach, describe, expect, it } from 'vitest'
import { NNWDatabase } from '../src/main/db/database'

describe('NNWDatabase (SQLite + FTS5)', () => {
  let db: NNWDatabase | null = null

  afterEach(() => {
    db?.close()
    db = null
  })

  it('supports accounts, folders, feeds, smart feeds, FTS5 search, Dinosaurs, and AccountStats', async () => {
    db = await NNWDatabase.open(':memory:')
    expect(db.supportsFts5).toBe(true)

    const acc = db.createAccount({ name: 'On My PC', type: 'onMyPC' })
    const folder = db.createFolder(acc.id, 'Engineering')
    const activeFeed = db.upsertFeed({
      accountId: acc.id,
      folderId: folder.id,
      url: 'https://example.com/active.xml',
      title: 'Active Blog'
    })
    const oldFeed = db.upsertFeed({
      accountId: acc.id,
      url: 'https://example.com/old.xml',
      title: 'Ancient Dinosaur Blog'
    })

    const now = Date.now()
    const twoYearsAgo = now - 730 * 24 * 60 * 60 * 1000

    db.upsertArticles(acc.id, activeFeed.id, [
      {
        article: {
          uniqueId: 'a1',
          title: 'SQLite FTS5 Deep Dive',
          contentHtml: '<p>Full-text search is fast in NetNewsWire Windows</p>',
          contentText: null,
          markdown: null,
          url: 'https://example.com/a1',
          externalUrl: null,
          summary: 'FTS5 guide',
          imageUrl: null,
          bannerImageUrl: null,
          thumbnailUrl: null,
          datePublished: now - 3600_000,
          dateModified: null,
          authors: [{ name: 'Alice' }],
          attachments: []
        }
      },
      {
        article: {
          uniqueId: 'a2',
          title: 'Yesterday Article',
          contentHtml: '<p>Older than 24h</p>',
          contentText: null,
          markdown: null,
          url: 'https://example.com/a2',
          externalUrl: null,
          summary: 'Older',
          imageUrl: null,
          bannerImageUrl: null,
          thumbnailUrl: null,
          datePublished: now - 48 * 3600_000,
          dateModified: null,
          authors: [],
          attachments: []
        }
      }
    ])

    // Insert stale article for Dinosaurs test
    db.upsertArticles(acc.id, oldFeed.id, [
      {
        article: {
          uniqueId: 'old1',
          title: 'Last post from 2024',
          contentHtml: '<p>Old</p>',
          contentText: null,
          markdown: null,
          url: 'https://example.com/old1',
          externalUrl: null,
          summary: 'Old',
          imageUrl: null,
          bannerImageUrl: null,
          thumbnailUrl: null,
          datePublished: twoYearsAgo,
          dateModified: null,
          authors: [],
          attachments: []
        }
      }
    ])

    // Check sidebar tree smart counts
    const tree = db.getSidebarTree()
    expect(tree.smartCounts.unread).toBe(3)
    expect(tree.smartCounts.starred).toBe(0)

    // FTS5 search
    const hits = db.fetchArticles({
      selection: { kind: 'smart', smartId: 'search' },
      searchQuery: 'FTS5',
      sortKey: 'date',
      sortDirection: 'descending',
      groupByFeed: false
    })
    expect(hits).toHaveLength(1)
    expect(hits[0].title).toBe('SQLite FTS5 Deep Dive')

    // Mark read & star + verify sync queue
    db.markArticlesStatus([hits[0].articleId], 'read', true)
    db.markArticlesStatus([hits[0].articleId], 'starred', true)
    const pending = db.getPendingSyncChanges(acc.id)
    expect(pending).toHaveLength(1)
    expect(pending[0]).toMatchObject({ articleId: hits[0].articleId, read: true, starred: true })

    // Verify Dinosaurs catches oldFeed (using explicit dateArrived check via datePublished)
    const dinos = db.getDinosaurs(6)
    expect(dinos.some((d) => d.feedId === oldFeed.id)).toBe(true)
    expect(dinos.some((d) => d.feedId === activeFeed.id)).toBe(false)

    // Verify AccountStats
    const stats = db.getAccountStats()
    expect(stats).toHaveLength(1)
    expect(stats[0]).toMatchObject({
      feedCount: 2,
      folderCount: 1,
      articleCount: 3,
      unreadCount: 2,
      starredCount: 1
    })
  })
})
