import type { RemoteCredentials } from '@shared/types'
import { fetchWithTimeout } from '../parser/feed-finder'
import { extractFirstImageUrl, stripHtmlToText } from '../parser/feed-parser'
import type { LocalSyncContext, RemoteSubscriptionSyncResult } from './types'

const FEEDLY_BASE = 'https://cloud.feedly.com/v3'

export async function verifyFeedlyCredentials(creds: RemoteCredentials): Promise<string> {
  const token = creds.apiKey?.trim() || creds.accessToken?.trim()
  if (!token) throw new Error('Feedly Access Token is required')
  const resp = await fetchWithTimeout(`${FEEDLY_BASE}/profile`, {
    headers: { Authorization: `Bearer ${token}` }
  })
  if (!resp.ok) throw new Error(`Feedly authentication failed (HTTP ${resp.status})`)
  const profile = (await resp.json()) as { id: string }
  return profile.id
}

export async function syncFeedlyAccount(ctx: LocalSyncContext): Promise<RemoteSubscriptionSyncResult> {
  const creds = ctx.account.credentials
  const token = creds?.apiKey?.trim() || creds?.accessToken?.trim()
  if (!token) throw new Error('Feedly Access Token is required')

  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json'
  }

  const userId = await verifyFeedlyCredentials(creds!)

  // Push pending read/starred markers
  const readIds = ctx.pendingChanges.filter((c) => c.read === true).map((c) => c.articleId)
  const unreadIds = ctx.pendingChanges.filter((c) => c.read === false).map((c) => c.articleId)
  if (readIds.length > 0) {
    await fetchWithTimeout(`${FEEDLY_BASE}/markers`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'markAsRead', type: 'entries', entryIds: readIds })
    }).catch(() => {})
  }
  if (unreadIds.length > 0) {
    await fetchWithTimeout(`${FEEDLY_BASE}/markers`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'keepUnread', type: 'entries', entryIds: unreadIds })
    }).catch(() => {})
  }

  const allStreamId = encodeURIComponent(`user/${userId}/category/global.all`)
  const [subsResp, streamResp] = await Promise.all([
    fetchWithTimeout(`${FEEDLY_BASE}/subscriptions`, { headers }),
    fetchWithTimeout(`${FEEDLY_BASE}/streams/contents?streamId=${allStreamId}&count=100`, { headers })
  ])

  if (!subsResp.ok) throw new Error(`Feedly subscriptions failed (${subsResp.status})`)

  const subs = (await subsResp.json()) as Array<{
    id: string
    title: string
    website?: string
    categories?: Array<{ id: string; label: string }>
  }>

  const folderNames = new Set<string>()
  const feedUrlById = new Map<string, string>()

  const feeds = subs.map((s) => {
    const feedUrl = s.id.replace(/^feed\//, '')
    feedUrlById.set(s.id, feedUrl)
    const folder = s.categories?.[0]?.label ?? null
    if (folder) folderNames.add(folder)
    return {
      url: feedUrl,
      title: s.title,
      homePageUrl: s.website ?? null,
      folderName: folder,
      externalId: s.id
    }
  })

  const streamJson = streamResp.ok
    ? ((await streamResp.json()) as {
        items?: Array<{
          id: string
          title?: string
          published?: number
          author?: string
          unread?: boolean
          alternate?: Array<{ href: string }>
          content?: { content?: string }
          summary?: { content?: string }
          origin?: { streamId?: string }
        }>
      })
    : { items: [] }

  const articles = (streamJson.items ?? [])
    .map((item) => {
      const sid = item.origin?.streamId || ''
      const feedUrl = feedUrlById.get(sid) || sid.replace(/^feed\//, '')
      if (!feedUrl) return null
      const html = item.content?.content || item.summary?.content || null
      const url = item.alternate?.[0]?.href ?? null
      return {
        feedUrl,
        read: item.unread === false,
        starred: false,
        article: {
          uniqueId: item.id,
          title: item.title ?? null,
          contentHtml: html,
          contentText: null,
          markdown: null,
          url,
          externalUrl: null,
          summary: stripHtmlToText(html).slice(0, 400) || null,
          imageUrl: null,
          bannerImageUrl: null,
          thumbnailUrl: extractFirstImageUrl(html, url),
          datePublished: item.published ?? null,
          dateModified: null,
          authors: item.author ? [{ name: item.author }] : [],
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
