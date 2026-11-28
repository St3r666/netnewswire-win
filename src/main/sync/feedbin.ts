import type { RemoteCredentials } from '@shared/types'
import { fetchWithTimeout } from '../parser/feed-finder'
import { extractFirstImageUrl, stripHtmlToText } from '../parser/feed-parser'
import type { LocalSyncContext, RemoteSubscriptionSyncResult } from './types'

const FEEDBIN_BASE = 'https://api.feedbin.com/v2'

function authHeader(creds: RemoteCredentials): string {
  const token = Buffer.from(`${creds.username || ''}:${creds.password || ''}`).toString('base64')
  return `Basic ${token}`
}

export async function verifyFeedbinCredentials(creds: RemoteCredentials): Promise<void> {
  const resp = await fetchWithTimeout(`${FEEDBIN_BASE}/authentication.json`, {
    headers: { Authorization: authHeader(creds) }
  })
  if (!resp.ok) {
    throw new Error(`Feedbin authentication failed (HTTP ${resp.status})`)
  }
}

export async function syncFeedbinAccount(ctx: LocalSyncContext): Promise<RemoteSubscriptionSyncResult> {
  const creds = ctx.account.credentials
  if (!creds?.username || !creds?.password) {
    throw new Error('Feedbin username and password are required.')
  }
  const headers = {
    Authorization: authHeader(creds),
    'Content-Type': 'application/json; charset=utf-8'
  }

  // Push pending status changes first
  const toMarkRead: number[] = []
  const toMarkUnread: number[] = []
  const toStar: number[] = []
  const toUnstar: number[] = []
  for (const ch of ctx.pendingChanges) {
    const numId = parseInt(ch.articleId.replace(/^fb_/, ''), 10)
    if (Number.isNaN(numId)) continue
    if (ch.read === true) toMarkRead.push(numId)
    if (ch.read === false) toMarkUnread.push(numId)
    if (ch.starred === true) toStar.push(numId)
    if (ch.starred === false) toUnstar.push(numId)
  }
  if (toMarkRead.length > 0) {
    await fetchWithTimeout(`${FEEDBIN_BASE}/unread_entries.json`, {
      method: 'DELETE',
      headers,
      body: JSON.stringify({ unread_entries: toMarkRead })
    })
  }
  if (toMarkUnread.length > 0) {
    await fetchWithTimeout(`${FEEDBIN_BASE}/unread_entries.json`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ unread_entries: toMarkUnread })
    })
  }
  if (toStar.length > 0) {
    await fetchWithTimeout(`${FEEDBIN_BASE}/starred_entries.json`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ starred_entries: toStar })
    })
  }
  if (toUnstar.length > 0) {
    await fetchWithTimeout(`${FEEDBIN_BASE}/starred_entries.json`, {
      method: 'DELETE',
      headers,
      body: JSON.stringify({ starred_entries: toUnstar })
    })
  }

  const [subsResp, taggingsResp, unreadResp, starredResp, entriesResp] = await Promise.all([
    fetchWithTimeout(`${FEEDBIN_BASE}/subscriptions.json`, { headers }),
    fetchWithTimeout(`${FEEDBIN_BASE}/taggings.json`, { headers }),
    fetchWithTimeout(`${FEEDBIN_BASE}/unread_entries.json`, { headers }),
    fetchWithTimeout(`${FEEDBIN_BASE}/starred_entries.json`, { headers }),
    fetchWithTimeout(`${FEEDBIN_BASE}/entries.json?per_page=100`, { headers })
  ])

  if (!subsResp.ok) throw new Error(`Feedbin subscriptions fetch failed (${subsResp.status})`)

  const subs = (await subsResp.json()) as Array<{
    feed_id: number
    title: string
    feed_url: string
    site_url?: string
  }>
  const taggings = taggingsResp.ok
    ? ((await taggingsResp.json()) as Array<{ feed_id: number; name: string }>)
    : []
  const unreadIds = new Set<number>(unreadResp.ok ? ((await unreadResp.json()) as number[]) : [])
  const starredIds = new Set<number>(starredResp.ok ? ((await starredResp.json()) as number[]) : [])
  const entries = entriesResp.ok
    ? ((await entriesResp.json()) as Array<{
        id: number
        feed_id: number
        title?: string
        url?: string
        author?: string
        content?: string
        summary?: string
        published?: string
      }>)
    : []

  const folderByFeedId = new Map<number, string>()
  const folderNames = new Set<string>()
  for (const tag of taggings) {
    folderNames.add(tag.name)
    if (!folderByFeedId.has(tag.feed_id)) {
      folderByFeedId.set(tag.feed_id, tag.name)
    }
  }

  const feedUrlById = new Map<number, string>()
  const feeds = subs.map((s) => {
    feedUrlById.set(s.feed_id, s.feed_url)
    return {
      url: s.feed_url,
      title: s.title,
      homePageUrl: s.site_url ?? null,
      folderName: folderByFeedId.get(s.feed_id) ?? null,
      externalId: String(s.feed_id)
    }
  })

  const articles = entries
    .map((e) => {
      const feedUrl = feedUrlById.get(e.feed_id)
      if (!feedUrl) return null
      const html = e.content || e.summary || null
      return {
        feedUrl,
        read: !unreadIds.has(e.id),
        starred: starredIds.has(e.id),
        article: {
          uniqueId: `fb_${e.id}`,
          title: e.title ?? null,
          contentHtml: html,
          contentText: null,
          markdown: null,
          url: e.url ?? null,
          externalUrl: null,
          summary: e.summary ? stripHtmlToText(e.summary).slice(0, 400) : stripHtmlToText(html).slice(0, 400) || null,
          imageUrl: null,
          bannerImageUrl: null,
          thumbnailUrl: extractFirstImageUrl(html, e.url),
          datePublished: e.published ? Date.parse(e.published) || null : null,
          dateModified: null,
          authors: e.author ? [{ name: e.author }] : [],
          attachments: []
        }
      }
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)

  return {
    folders: Array.from(folderNames).map((name) => ({ name })),
    feeds,
    articles
  }
}
