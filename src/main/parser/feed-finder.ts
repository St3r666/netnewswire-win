import type { DiscoveredFeed } from '@shared/types'
import { parseFeed } from './feed-parser'

const FEED_MIME_TYPES = new Set([
  'application/rss+xml',
  'application/atom+xml',
  'application/feed+json',
  'application/json',
  'text/xml',
  'application/xml'
])

const COMMON_FEED_PATHS = [
  '/feed',
  '/feed/',
  '/rss.xml',
  '/atom.xml',
  '/feed.xml',
  '/feed.json',
  '/rss',
  '/index.xml'
]

export const DEFAULT_USER_AGENT = 'NetNewsWire/7.3.1 (Windows; +https://netnewswire.com/)'

export function normalizeInputUrl(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) throw new Error('Empty URL')
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  if (trimmed.startsWith('feed://')) return 'https://' + trimmed.slice('feed://'.length)
  return 'https://' + trimmed
}

export async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 15000
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const headers = new Headers(options.headers || {})
    if (!headers.has('User-Agent')) {
      headers.set('User-Agent', DEFAULT_USER_AGENT)
    }
    return await fetch(url, {
      ...options,
      headers,
      redirect: 'follow',
      signal: controller.signal
    })
  } finally {
    clearTimeout(timer)
  }
}

export async function discoverFeeds(rawUrl: string): Promise<DiscoveredFeed[]> {
  const normalized = normalizeInputUrl(rawUrl)
  const response = await fetchWithTimeout(normalized, {
    headers: {
      Accept:
        'application/feed+json, application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.8'
    }
  })

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText}`)
  }

  const finalUrl = response.url || normalized
  const body = await response.text()

  // 1. Check if the URL itself is already a valid feed
  try {
    const parsed = parseFeed(body, finalUrl)
    return [
      {
        url: finalUrl,
        title: parsed.title || finalUrl,
        type: parsed.type
      }
    ]
  } catch {
    // Not directly a feed — parse HTML <link rel="alternate">
  }

  const found: DiscoveredFeed[] = []
  const seen = new Set<string>()
  const linkRegex = /<link\b([^>]+)>/gi
  let match: RegExpExecArray | null

  while ((match = linkRegex.exec(body)) !== null) {
    const attrs = match[1]
    const rel = /\brel=["']([^"']+)["']/i.exec(attrs)?.[1]?.toLowerCase() ?? ''
    if (!rel.split(/\s+/).includes('alternate')) continue

    const type = /\btype=["']([^"';]+)/i.exec(attrs)?.[1]?.toLowerCase()?.trim() ?? ''
    if (!FEED_MIME_TYPES.has(type)) continue

    const href = /\bhref=["']([^"']+)["']/i.exec(attrs)?.[1]?.trim()
    if (!href) continue

    let resolved: string
    try {
      resolved = new URL(href, finalUrl).href
    } catch {
      continue
    }
    if (seen.has(resolved)) continue
    seen.add(resolved)

    const title = /\btitle=["']([^"']+)["']/i.exec(attrs)?.[1]?.trim() || resolved
    found.push({ url: resolved, title, type })
  }

  if (found.length > 0) {
    return found
  }

  // 2. Probe common feed paths on origin
  const origin = new URL(finalUrl).origin
  for (const suffix of COMMON_FEED_PATHS) {
    const candidate = origin + suffix
    try {
      const res = await fetchWithTimeout(candidate, {}, 6000)
      if (!res.ok) continue
      const text = await res.text()
      const parsed = parseFeed(text, res.url || candidate)
      return [
        {
          url: res.url || candidate,
          title: parsed.title || candidate,
          type: parsed.type
        }
      ]
    } catch {
      // keep probing
    }
  }

  throw new Error('No RSS, Atom, or JSON Feed found at that address.')
}
