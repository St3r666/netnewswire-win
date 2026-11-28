import type { AccountType, RemoteCredentials } from '@shared/types'
import { fetchWithTimeout } from '../parser/feed-finder'
import { extractFirstImageUrl, stripHtmlToText } from '../parser/feed-parser'
import type { LocalSyncContext, RemoteSubscriptionSyncResult } from './types'

const DEFAULT_READER_URLS: Partial<Record<AccountType, string>> = {
  inoreader: 'https://www.inoreader.com',
  bazQux: 'https://bazqux.com',
  theOldReader: 'https://theoldreader.com'
}

function getBaseUrl(type: AccountType, creds: RemoteCredentials): string {
  const raw = creds.apiUrl?.trim() || DEFAULT_READER_URLS[type] || ''
  if (!raw) throw new Error(`API server URL is required for ${type}`)
  return raw.replace(/\/+$/, '')
}

async function loginReaderApi(baseUrl: string, creds: RemoteCredentials): Promise<string> {
  if (creds.accessToken) return creds.accessToken
  const params = new URLSearchParams({
    Email: creds.username || '',
    Passwd: creds.password || ''
  })
  const resp = await fetchWithTimeout(`${baseUrl}/accounts/ClientLogin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString()
  })
  if (!resp.ok) {
    throw new Error(`Reader API login failed (HTTP ${resp.status})`)
  }
  const text = await resp.text()
  const authMatch = /^Auth=(.+)$/m.exec(text)
  if (!authMatch) {
    throw new Error('Reader API login did not return an Auth token')
  }
  return authMatch[1].trim()
}

export async function verifyReaderApiCredentials(
  type: AccountType,
  creds: RemoteCredentials
): Promise<string> {
  const baseUrl = getBaseUrl(type, creds)
  return await loginReaderApi(baseUrl, creds)
}

export async function syncReaderApiAccount(
  ctx: LocalSyncContext
): Promise<RemoteSubscriptionSyncResult> {
  const creds = ctx.account.credentials
  if (!creds) throw new Error('Missing Reader API credentials')

  const baseUrl = getBaseUrl(ctx.account.type, creds)
  const authToken = await loginReaderApi(baseUrl, creds)
  const headers = { Authorization: `GoogleLogin auth=${authToken}` }

  // Push pending read/starred edits
  if (ctx.pendingChanges.length > 0) {
    const tokenResp = await fetchWithTimeout(`${baseUrl}/reader/api/0/token`, { headers })
    const writeToken = tokenResp.ok ? (await tokenResp.text()).trim() : ''
    for (const ch of ctx.pendingChanges) {
      if (typeof ch.read === 'boolean') {
        const body = new URLSearchParams({
          i: ch.articleId,
          T: writeToken
        })
        body.set(ch.read ? 'a' : 'r', 'user/-/state/com.google/read')
        await fetchWithTimeout(`${baseUrl}/reader/api/0/edit-tag`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: body.toString()
        }).catch(() => {})
      }
      if (typeof ch.starred === 'boolean') {
        const body = new URLSearchParams({
          i: ch.articleId,
          T: writeToken
        })
        body.set(ch.starred ? 'a' : 'r', 'user/-/state/com.google/starred')
        await fetchWithTimeout(`${baseUrl}/reader/api/0/edit-tag`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: body.toString()
        }).catch(() => {})
      }
    }
  }

  const [subsResp, streamResp] = await Promise.all([
    fetchWithTimeout(`${baseUrl}/reader/api/0/subscription/list?output=json`, { headers }),
    fetchWithTimeout(
      `${baseUrl}/reader/api/0/stream/contents/user/-/state/com.google/reading-list?output=json&n=100`,
      { headers }
    )
  ])

  if (!subsResp.ok) throw new Error(`Reader API subscriptions failed (HTTP ${subsResp.status})`)

  const subsJson = (await subsResp.json()) as {
    subscriptions?: Array<{
      id: string
      title: string
      url?: string
      htmlUrl?: string
      categories?: Array<{ id: string; label: string }>
    }>
  }

  const folderNames = new Set<string>()
  const feedUrlByStreamId = new Map<string, string>()

  const feeds = (subsJson.subscriptions ?? []).map((s) => {
    const feedUrl = s.url || s.id.replace(/^feed\//, '')
    feedUrlByStreamId.set(s.id, feedUrl)
    const folder = s.categories?.[0]?.label ?? null
    if (folder) folderNames.add(folder)
    return {
      url: feedUrl,
      title: s.title,
      homePageUrl: s.htmlUrl ?? null,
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
          updated?: number
          author?: string
          canonical?: Array<{ href: string }>
          alternate?: Array<{ href: string }>
          summary?: { content?: string }
          content?: { content?: string }
          categories?: string[]
          origin?: { streamId?: string }
        }>
      })
    : { items: [] }

  const articles = (streamJson.items ?? [])
    .map((item) => {
      const streamId = item.origin?.streamId || ''
      const feedUrl = feedUrlByStreamId.get(streamId) || streamId.replace(/^feed\//, '')
      if (!feedUrl) return null
      const cats = item.categories ?? []
      const read = cats.some((c) => c.endsWith('/state/com.google/read'))
      const starred = cats.some((c) => c.endsWith('/state/com.google/starred'))
      const html = item.content?.content || item.summary?.content || null
      const url = item.canonical?.[0]?.href || item.alternate?.[0]?.href || null

      return {
        feedUrl,
        read,
        starred,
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
          datePublished: item.published ? item.published * 1000 : null,
          dateModified: item.updated ? item.updated * 1000 : null,
          authors: item.author ? [{ name: item.author }] : [],
          attachments: []
        }
      }
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)

  return {
    folders: Array.from(folderNames).map((name) => ({ name })),
    feeds,
    articles,
    updatedCredentials: { ...creds, accessToken: authToken }
  }
}
