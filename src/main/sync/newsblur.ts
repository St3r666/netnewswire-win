import type { RemoteCredentials } from '@shared/types'
import { fetchWithTimeout } from '../parser/feed-finder'
import { extractFirstImageUrl, stripHtmlToText } from '../parser/feed-parser'
import type { LocalSyncContext, RemoteSubscriptionSyncResult } from './types'

const NEWSBLUR_BASE = 'https://newsblur.com'

async function loginNewsBlur(creds: RemoteCredentials): Promise<string> {
  const body = new URLSearchParams({
    username: creds.username || '',
    password: creds.password || ''
  })
  const resp = await fetchWithTimeout(`${NEWSBLUR_BASE}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  })
  if (!resp.ok) throw new Error(`NewsBlur login failed (HTTP ${resp.status})`)
  const data = (await resp.json()) as { authenticated?: boolean; errors?: Record<string, string[]> }
  if (!data.authenticated) {
    throw new Error('NewsBlur authentication failed: invalid username or password')
  }
  return resp.headers.get('set-cookie') || ''
}

export async function verifyNewsBlurCredentials(creds: RemoteCredentials): Promise<void> {
  await loginNewsBlur(creds)
}

export async function syncNewsBlurAccount(ctx: LocalSyncContext): Promise<RemoteSubscriptionSyncResult> {
  const creds = ctx.account.credentials
  if (!creds?.username) throw new Error('NewsBlur username is required')
  const cookie = await loginNewsBlur(creds)
  const headers: Record<string, string> = cookie ? { Cookie: cookie } : {}

  // Push status changes
  const readHashes = ctx.pendingChanges.filter((c) => c.read === true).map((c) => c.articleId)
  if (readHashes.length > 0) {
    const body = new URLSearchParams()
    readHashes.forEach((h) => body.append('story_hash', h))
    await fetchWithTimeout(`${NEWSBLUR_BASE}/reader/mark_story_hashes_as_read`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    }).catch(() => {})
  }

  const feedsResp = await fetchWithTimeout(`${NEWSBLUR_BASE}/reader/feeds`, { headers })
  if (!feedsResp.ok) throw new Error(`NewsBlur feeds failed (HTTP ${feedsResp.status})`)
  const feedsData = (await feedsResp.json()) as {
    feeds?: Record<string, { id: number; feed_title: string; feed_address: string; feed_link?: string }>
    folders?: Array<unknown>
  }

  const folderByFeedId = new Map<number, string>()
  const folderNames = new Set<string>()
  const walkFolders = (items: unknown[], currentFolder?: string) => {
    for (const item of items) {
      if (typeof item === 'number' && currentFolder) {
        folderByFeedId.set(item, currentFolder)
      } else if (item && typeof item === 'object' && !Array.isArray(item)) {
        for (const [k, v] of Object.entries(item as Record<string, unknown>)) {
          folderNames.add(k)
          if (Array.isArray(v)) walkFolders(v, k)
        }
      }
    }
  }
  walkFolders(feedsData.folders ?? [])

  const feedUrlById = new Map<number, string>()
  const feeds = Object.values(feedsData.feeds ?? {}).map((f) => {
    feedUrlById.set(f.id, f.feed_address)
    return {
      url: f.feed_address,
      title: f.feed_title,
      homePageUrl: f.feed_link ?? null,
      folderName: folderByFeedId.get(f.id) ?? null,
      externalId: String(f.id)
    }
  })

  // Fetch river stories for up to 25 feeds per batch
  const feedIds = Array.from(feedUrlById.keys()).slice(0, 25)
  const articles: NonNullable<RemoteSubscriptionSyncResult['articles']> = []
  if (feedIds.length > 0) {
    const qs = feedIds.map((id) => `feeds=${id}`).join('&')
    const riverResp = await fetchWithTimeout(`${NEWSBLUR_BASE}/reader/river_stories?${qs}&page=1`, { headers })
    if (riverResp.ok) {
      const river = (await riverResp.json()) as {
        stories?: Array<{
          story_hash: string
          story_feed_id: number
          story_title?: string
          story_permalink?: string
          story_authors?: string
          story_content?: string
          story_timestamp?: string
          read_status?: number
          starred?: boolean
        }>
      }
      for (const s of river.stories ?? []) {
        const feedUrl = feedUrlById.get(s.story_feed_id)
        if (!feedUrl) continue
        articles.push({
          feedUrl,
          read: s.read_status === 1,
          starred: Boolean(s.starred),
          article: {
            uniqueId: s.story_hash,
            title: s.story_title ?? null,
            contentHtml: s.story_content ?? null,
            contentText: null,
            markdown: null,
            url: s.story_permalink ?? null,
            externalUrl: null,
            summary: stripHtmlToText(s.story_content).slice(0, 400) || null,
            imageUrl: null,
            bannerImageUrl: null,
            thumbnailUrl: extractFirstImageUrl(s.story_content, s.story_permalink),
            datePublished: s.story_timestamp ? parseInt(s.story_timestamp, 10) * 1000 : null,
            dateModified: null,
            authors: s.story_authors ? [{ name: s.story_authors }] : [],
            attachments: []
          }
        })
      }
    }
  }

  return {
    folders: Array.from(folderNames).map((name) => ({ name })),
    feeds,
    articles
  }
}
