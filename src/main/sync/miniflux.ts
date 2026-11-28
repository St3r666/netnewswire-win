import type { RemoteCredentials } from '@shared/types'
import { fetchWithTimeout } from '../parser/feed-finder'
import { extractFirstImageUrl, stripHtmlToText } from '../parser/feed-parser'
import type { LocalSyncContext, RemoteSubscriptionSyncResult } from './types'

function minifluxHeaders(creds: RemoteCredentials): Record<string, string> {
  if (creds.apiKey?.trim()) {
    return { 'X-Auth-Token': creds.apiKey.trim(), 'Content-Type': 'application/json' }
  }
  const basic = Buffer.from(`${creds.username || ''}:${creds.password || ''}`).toString('base64')
  return { Authorization: `Basic ${basic}`, 'Content-Type': 'application/json' }
}

function baseUrl(creds: RemoteCredentials): string {
  const raw = creds.apiUrl?.trim()
  if (!raw) throw new Error('Miniflux server URL is required')
  return raw.replace(/\/+$/, '')
}

export async function verifyMinifluxCredentials(creds: RemoteCredentials): Promise<void> {
  const resp = await fetchWithTimeout(`${baseUrl(creds)}/v1/me`, {
    headers: minifluxHeaders(creds)
  })
  if (!resp.ok) {
    throw new Error(`Miniflux authentication failed (HTTP ${resp.status})`)
  }
}

export async function syncMinifluxAccount(ctx: LocalSyncContext): Promise<RemoteSubscriptionSyncResult> {
  const creds = ctx.account.credentials
  if (!creds) throw new Error('Missing Miniflux credentials')
  const base = baseUrl(creds)
  const headers = minifluxHeaders(creds)

  // Push pending status changes
  const readIds: number[] = []
  const unreadIds: number[] = []
  for (const ch of ctx.pendingChanges) {
    const id = parseInt(ch.articleId.replace(/^mf_/, ''), 10)
    if (Number.isNaN(id)) continue
    if (ch.read === true) readIds.push(id)
    if (ch.read === false) unreadIds.push(id)
    if (typeof ch.starred === 'boolean') {
      await fetchWithTimeout(`${base}/v1/entries/${id}/bookmark`, { method: 'PUT', headers }).catch(() => {})
    }
  }
  if (readIds.length > 0) {
    await fetchWithTimeout(`${base}/v1/entries`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ entry_ids: readIds, status: 'read' })
    }).catch(() => {})
  }
  if (unreadIds.length > 0) {
    await fetchWithTimeout(`${base}/v1/entries`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ entry_ids: unreadIds, status: 'unread' })
    }).catch(() => {})
  }

  const [catsResp, feedsResp, entriesResp] = await Promise.all([
    fetchWithTimeout(`${base}/v1/categories`, { headers }),
    fetchWithTimeout(`${base}/v1/feeds`, { headers }),
    fetchWithTimeout(`${base}/v1/entries?limit=100&order=published_at&direction=desc`, { headers })
  ])

  if (!feedsResp.ok) throw new Error(`Miniflux feeds fetch failed (${feedsResp.status})`)

  const categories = catsResp.ok
    ? ((await catsResp.json()) as Array<{ id: number; title: string }>)
    : []
  const feedsJson = (await feedsResp.json()) as Array<{
    id: number
    title: string
    feed_url: string
    site_url?: string
    category?: { id: number; title: string }
  }>
  const entriesJson = entriesResp.ok
    ? ((await entriesResp.json()) as {
        entries?: Array<{
          id: number
          feed_id: number
          title?: string
          url?: string
          author?: string
          content?: string
          published_at?: string
          status?: string
          starred?: boolean
        }>
      })
    : { entries: [] }

  const feedUrlById = new Map<number, string>()
  const feeds = feedsJson.map((f) => {
    feedUrlById.set(f.id, f.feed_url)
    return {
      url: f.feed_url,
      title: f.title,
      homePageUrl: f.site_url ?? null,
      folderName: f.category?.title ?? null,
      externalId: String(f.id)
    }
  })

  const articles = (entriesJson.entries ?? [])
    .map((e) => {
      const feedUrl = feedUrlById.get(e.feed_id)
      if (!feedUrl) return null
      return {
        feedUrl,
        read: e.status === 'read',
        starred: Boolean(e.starred),
        article: {
          uniqueId: `mf_${e.id}`,
          title: e.title ?? null,
          contentHtml: e.content ?? null,
          contentText: null,
          markdown: null,
          url: e.url ?? null,
          externalUrl: null,
          summary: stripHtmlToText(e.content).slice(0, 400) || null,
          imageUrl: null,
          bannerImageUrl: null,
          thumbnailUrl: extractFirstImageUrl(e.content, e.url),
          datePublished: e.published_at ? Date.parse(e.published_at) || null : null,
          dateModified: null,
          authors: e.author ? [{ name: e.author }] : [],
          attachments: []
        }
      }
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)

  return {
    folders: categories.map((c) => ({ externalId: String(c.id), name: c.title })),
    feeds,
    articles
  }
}
