import crypto from 'crypto'
import { XMLParser } from 'fast-xml-parser'
import type { AttachmentRecord, AuthorRecord } from '@shared/types'

export interface ParsedArticle {
  uniqueId: string
  title: string | null
  contentHtml: string | null
  contentText: string | null
  markdown: string | null
  url: string | null
  externalUrl: string | null
  summary: string | null
  imageUrl: string | null
  bannerImageUrl: string | null
  thumbnailUrl: string | null
  datePublished: number | null
  dateModified: number | null
  authors: AuthorRecord[]
  attachments: AttachmentRecord[]
}

export interface ParsedFeed {
  type: 'rss' | 'atom' | 'jsonFeed' | 'rssInJson'
  title: string
  homePageUrl: string | null
  feedUrl: string
  iconUrl: string | null
  faviconUrl: string | null
  authors: AuthorRecord[]
  items: ParsedArticle[]
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  cdataPropName: '__cdata',
  parseTagValue: false,
  trimValues: false,
  processEntities: true,
  htmlEntities: true,
  isArray: (name) =>
    [
      'item',
      'entry',
      'link',
      'author',
      'enclosure',
      'category',
      'media:content',
      'media:thumbnail',
      'media:group'
    ].includes(name)
})

function extractText(node: unknown): string | null {
  if (node == null) return null
  if (typeof node === 'string') return node
  if (typeof node === 'number' || typeof node === 'boolean') return String(node)
  if (Array.isArray(node)) {
    for (const item of node) {
      const t = extractText(item)
      if (t) return t
    }
    return null
  }
  if (typeof node === 'object') {
    const obj = node as Record<string, unknown>
    if (typeof obj.__cdata === 'string') return obj.__cdata
    if (typeof obj['#text'] === 'string') return obj['#text']
    if (typeof obj['#text'] === 'number') return String(obj['#text'])
  }
  return null
}

function cleanString(s: string | null | undefined): string | null {
  if (!s) return null
  const trimmed = s.trim()
  return trimmed.length > 0 ? trimmed : null
}

export function stripHtmlToText(html: string | null | undefined): string {
  if (!html) return ''
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/\s+/g, ' ')
    .trim()
}

export function extractFirstImageUrl(html: string | null | undefined, baseUrl?: string | null): string | null {
  if (!html) return null
  const regex = /<img[^>]+src=["']([^"']+)["'][^>]*>/gi
  let match: RegExpExecArray | null
  while ((match = regex.exec(html)) !== null) {
    const raw = match[1]?.trim()
    if (!raw || raw.startsWith('data:')) continue
    const lower = raw.toLowerCase()
    // Skip common 1x1 tracking pixels / feedburner / emoji
    if (
      lower.includes('feedburner.com/~') ||
      lower.includes('feeds.feedburner.com') ||
      lower.includes('doubleclick.net') ||
      lower.includes('pixel.') ||
      lower.includes('wp-smiley') ||
      lower.includes('emoji')
    ) {
      continue
    }
    const tag = match[0]
    const wMatch = /\bwidth=["']?(\d+)/i.exec(tag)
    const hMatch = /\bheight=["']?(\d+)/i.exec(tag)
    if ((wMatch && parseInt(wMatch[1], 10) <= 2) || (hMatch && parseInt(hMatch[1], 10) <= 2)) {
      continue
    }
    return resolveUrl(raw, baseUrl)
  }
  return null
}

export function resolveUrl(raw: string | null | undefined, baseUrl?: string | null): string | null {
  const cleaned = cleanString(raw)
  if (!cleaned) return null
  try {
    if (/^[a-z][a-z0-9+.-]*:/i.test(cleaned)) {
      return new URL(cleaned).href
    }
    if (baseUrl) {
      return new URL(cleaned, baseUrl).href
    }
    return cleaned
  } catch {
    return cleaned
  }
}

export function parseDateToMs(raw: unknown): number | null {
  const str = cleanString(extractText(raw))
  if (!str) return null
  const parsed = Date.parse(str)
  if (!Number.isNaN(parsed)) {
    return parsed
  }
  // Try RFC822 timezone variations (e.g. UT, EST, PDT)
  const normalized = str
    .replace(/\bUT\b/, 'UTC')
    .replace(/\bGMT([+-]\d{4})\b/, '$1')
  const retry = Date.parse(normalized)
  return Number.isNaN(retry) ? null : retry
}

function parseDurationSeconds(raw: unknown): number | undefined {
  const str = cleanString(extractText(raw))
  if (!str) return undefined
  if (/^\d+$/.test(str)) {
    return parseInt(str, 10)
  }
  const parts = str.split(':').map((p) => parseInt(p, 10))
  if (parts.some((n) => Number.isNaN(n))) return undefined
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2]
  if (parts.length === 2) return parts[0] * 60 + parts[1]
  return undefined
}

export function inferAttachmentMedium(mimeType?: string, url?: string): AttachmentRecord['medium'] {
  const mime = (mimeType || '').toLowerCase()
  if (mime.startsWith('audio/')) return 'audio'
  if (mime.startsWith('video/')) return 'video'
  if (mime.startsWith('image/')) return 'image'
  if (mime === 'application/pdf') return 'document'

  const lowerUrl = (url || '').toLowerCase().split('?')[0]
  if (/\.(mp3|m4a|aac|ogg|opus|wav|flac)$/.test(lowerUrl)) return 'audio'
  if (/\.(mp4|m4v|webm|mov|ogv)$/.test(lowerUrl)) return 'video'
  if (/\.(jpe?g|png|gif|webp|avif|svg)$/.test(lowerUrl)) return 'image'
  return undefined
}

function fallbackUniqueId(parts: Array<string | number | null | undefined>): string {
  const joined = parts.filter((p) => p != null && String(p).length > 0).join('|')
  return crypto.createHash('sha256').update(joined || Math.random().toString()).digest('hex').slice(0, 32)
}

export function calculateArticleId(feedId: string, uniqueId: string): string {
  return crypto.createHash('sha256').update(`${feedId}::${uniqueId}`).digest('hex').slice(0, 32)
}

function parseAuthorString(raw: string): AuthorRecord {
  const trimmed = raw.trim()
  const emailInAngle = /^(.+?)\s*<([^>]+@[^>]+)>$/.exec(trimmed)
  if (emailInAngle) {
    return { name: emailInAngle[1].trim().replace(/^["']|["']$/g, ''), emailAddress: emailInAngle[2].trim() }
  }
  const emailInParens = /^([^\s@]+@[^\s@]+)\s*\(([^)]+)\)$/.exec(trimmed)
  if (emailInParens) {
    return { name: emailInParens[2].trim(), emailAddress: emailInParens[1].trim() }
  }
  if (trimmed.includes('@') && !trimmed.includes(' ')) {
    return { emailAddress: trimmed }
  }
  return { name: trimmed }
}

function parseJsonFeed(obj: Record<string, unknown>, feedUrl: string): ParsedFeed {
  const homePageUrl = resolveUrl(cleanString(String(obj.home_page_url ?? '')), feedUrl)
  const feedAuthors: AuthorRecord[] = []
  if (Array.isArray(obj.authors)) {
    for (const a of obj.authors) {
      if (a && typeof a === 'object') {
        const ao = a as Record<string, unknown>
        feedAuthors.push({
          name: cleanString(String(ao.name ?? '')) ?? undefined,
          url: resolveUrl(cleanString(String(ao.url ?? '')), homePageUrl) ?? undefined,
          avatarUrl: resolveUrl(cleanString(String(ao.avatar ?? '')), homePageUrl) ?? undefined
        })
      }
    }
  } else if (obj.author && typeof obj.author === 'object') {
    const ao = obj.author as Record<string, unknown>
    feedAuthors.push({
      name: cleanString(String(ao.name ?? '')) ?? undefined,
      url: resolveUrl(cleanString(String(ao.url ?? '')), homePageUrl) ?? undefined,
      avatarUrl: resolveUrl(cleanString(String(ao.avatar ?? '')), homePageUrl) ?? undefined
    })
  }

  const rawItems = Array.isArray(obj.items) ? obj.items : []
  const items: ParsedArticle[] = rawItems.map((raw) => {
    const item = (raw || {}) as Record<string, unknown>
    const url = resolveUrl(cleanString(String(item.url ?? '')), homePageUrl)
    const externalUrl = resolveUrl(cleanString(String(item.external_url ?? '')), homePageUrl)
    const contentHtml = cleanString(typeof item.content_html === 'string' ? item.content_html : null)
    const contentText = cleanString(typeof item.content_text === 'string' ? item.content_text : null)
    const summary = cleanString(typeof item.summary === 'string' ? item.summary : null)
    const imageUrl = resolveUrl(cleanString(typeof item.image === 'string' ? item.image : null), homePageUrl)
    const bannerImageUrl = resolveUrl(cleanString(typeof item.banner_image === 'string' ? item.banner_image : null), homePageUrl)
    const datePublished = parseDateToMs(item.date_published)
    const dateModified = parseDateToMs(item.date_modified)

    const authors: AuthorRecord[] = []
    if (Array.isArray(item.authors)) {
      for (const a of item.authors) {
        if (a && typeof a === 'object') {
          const ao = a as Record<string, unknown>
          authors.push({
            name: cleanString(String(ao.name ?? '')) ?? undefined,
            url: resolveUrl(cleanString(String(ao.url ?? '')), homePageUrl) ?? undefined,
            avatarUrl: resolveUrl(cleanString(String(ao.avatar ?? '')), homePageUrl) ?? undefined
          })
        }
      }
    } else if (item.author && typeof item.author === 'object') {
      const ao = item.author as Record<string, unknown>
      authors.push({
        name: cleanString(String(ao.name ?? '')) ?? undefined,
        url: resolveUrl(cleanString(String(ao.url ?? '')), homePageUrl) ?? undefined,
        avatarUrl: resolveUrl(cleanString(String(ao.avatar ?? '')), homePageUrl) ?? undefined
      })
    }

    const attachments: AttachmentRecord[] = []
    if (Array.isArray(item.attachments)) {
      for (const att of item.attachments) {
        if (att && typeof att === 'object') {
          const ao = att as Record<string, unknown>
          const attUrl = resolveUrl(cleanString(String(ao.url ?? '')), homePageUrl)
          if (!attUrl) continue
          const mimeType = cleanString(typeof ao.mime_type === 'string' ? ao.mime_type : null) ?? undefined
          attachments.push({
            url: attUrl,
            mimeType,
            title: cleanString(typeof ao.title === 'string' ? ao.title : null) ?? undefined,
            sizeInBytes: typeof ao.size_in_bytes === 'number' ? ao.size_in_bytes : undefined,
            durationInSeconds: typeof ao.duration_in_seconds === 'number' ? ao.duration_in_seconds : undefined,
            medium: inferAttachmentMedium(mimeType, attUrl)
          })
        }
      }
    }

    const title = cleanString(typeof item.title === 'string' ? item.title : null)
    const idStr = cleanString(item.id != null ? String(item.id) : null)
    const uniqueId = idStr ?? fallbackUniqueId([url, externalUrl, title, datePublished])
    const thumbnailUrl = imageUrl ?? bannerImageUrl ?? extractFirstImageUrl(contentHtml, url ?? homePageUrl)

    return {
      uniqueId,
      title,
      contentHtml,
      contentText,
      markdown: null,
      url,
      externalUrl,
      summary: summary ?? (contentText ? contentText.slice(0, 400) : stripHtmlToText(contentHtml).slice(0, 400) || null),
      imageUrl,
      bannerImageUrl,
      thumbnailUrl,
      datePublished,
      dateModified,
      authors: authors.length > 0 ? authors : feedAuthors,
      attachments
    }
  })

  return {
    type: 'jsonFeed',
    title: cleanString(typeof obj.title === 'string' ? obj.title : null) || feedUrl,
    homePageUrl,
    feedUrl,
    iconUrl: resolveUrl(cleanString(typeof obj.icon === 'string' ? obj.icon : null), homePageUrl),
    faviconUrl: resolveUrl(cleanString(typeof obj.favicon === 'string' ? obj.favicon : null), homePageUrl),
    authors: feedAuthors,
    items
  }
}

function parseRssInJson(obj: Record<string, unknown>, feedUrl: string): ParsedFeed {
  const rss = (obj.rss ?? {}) as Record<string, unknown>
  const channel = (rss.channel ?? {}) as Record<string, unknown>
  const homePageUrl = resolveUrl(cleanString(String(channel.link ?? '')), feedUrl)
  const rawItems = Array.isArray(channel.item) ? channel.item : channel.item ? [channel.item] : []
  const items: ParsedArticle[] = rawItems.map((raw) => {
    const item = (raw || {}) as Record<string, unknown>
    const title = cleanString(extractText(item.title))
    const url = resolveUrl(extractText(item.link), homePageUrl)
    const desc = cleanString(extractText(item.description))
    const datePublished = parseDateToMs(item.pubDate)
    const guid = cleanString(extractText(item.guid))
    const uniqueId = guid ?? fallbackUniqueId([url, title, datePublished, desc?.slice(0, 120)])
    return {
      uniqueId,
      title,
      contentHtml: desc,
      contentText: desc ? stripHtmlToText(desc) : null,
      markdown: null,
      url,
      externalUrl: null,
      summary: desc ? stripHtmlToText(desc).slice(0, 400) : null,
      imageUrl: null,
      bannerImageUrl: null,
      thumbnailUrl: extractFirstImageUrl(desc, url ?? homePageUrl),
      datePublished,
      dateModified: null,
      authors: [],
      attachments: []
    }
  })

  return {
    type: 'rssInJson',
    title: cleanString(extractText(channel.title)) || feedUrl,
    homePageUrl,
    feedUrl,
    iconUrl: null,
    faviconUrl: null,
    authors: [],
    items
  }
}

function collectMediaAttachments(
  node: Record<string, unknown>,
  baseUrl: string | null
): { attachments: AttachmentRecord[]; thumbnailUrl: string | null; imageUrl: string | null } {
  const attachments: AttachmentRecord[] = []
  let thumbnailUrl: string | null = null
  let imageUrl: string | null = null
  const seen = new Set<string>()

  const pushAttachment = (att: AttachmentRecord) => {
    if (!att.url || seen.has(att.url)) return
    seen.add(att.url)
    attachments.push(att)
  }

  const processMediaContent = (mc: unknown) => {
    if (!mc || typeof mc !== 'object') return
    const obj = mc as Record<string, unknown>
    const url = resolveUrl(cleanString(String(obj['@_url'] ?? '')), baseUrl)
    if (!url) return
    const mimeType = cleanString(String(obj['@_type'] ?? '')) ?? undefined
    const mediumRaw = cleanString(String(obj['@_medium'] ?? ''))?.toLowerCase()
    const medium: AttachmentRecord['medium'] =
      mediumRaw === 'audio' || mediumRaw === 'video' || mediumRaw === 'image'
        ? mediumRaw
        : inferAttachmentMedium(mimeType, url)
    const width = obj['@_width'] ? parseInt(String(obj['@_width']), 10) || undefined : undefined
    const height = obj['@_height'] ? parseInt(String(obj['@_height']), 10) || undefined : undefined
    const sizeInBytes = obj['@_fileSize'] ? parseInt(String(obj['@_fileSize']), 10) || undefined : undefined
    const durationInSeconds = obj['@_duration'] ? parseDurationSeconds(obj['@_duration']) : undefined
    const title = cleanString(extractText(obj['media:title']) ?? extractText(obj['media:description'])) ?? undefined
    pushAttachment({ url, mimeType, title, sizeInBytes, durationInSeconds, width, height, medium })
    if (medium === 'image' && !imageUrl) {
      imageUrl = url
    }
    if (obj['media:thumbnail']) {
      processMediaThumbnails(obj['media:thumbnail'])
    }
  }

  const processMediaThumbnails = (mt: unknown) => {
    const arr = Array.isArray(mt) ? mt : [mt]
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue
      const obj = item as Record<string, unknown>
      const url = resolveUrl(cleanString(String(obj['@_url'] ?? '')), baseUrl)
      if (url && !thumbnailUrl) {
        thumbnailUrl = url
      }
    }
  }

  // Standard RSS <enclosure>
  if (node.enclosure) {
    const arr = Array.isArray(node.enclosure) ? node.enclosure : [node.enclosure]
    for (const enc of arr) {
      if (!enc || typeof enc !== 'object') continue
      const obj = enc as Record<string, unknown>
      const url = resolveUrl(cleanString(String(obj['@_url'] ?? '')), baseUrl)
      if (!url) continue
      const mimeType = cleanString(String(obj['@_type'] ?? '')) ?? undefined
      const sizeInBytes = obj['@_length'] ? parseInt(String(obj['@_length']), 10) || undefined : undefined
      const durationInSeconds = parseDurationSeconds(node['itunes:duration'])
      pushAttachment({
        url,
        mimeType,
        sizeInBytes,
        durationInSeconds,
        medium: inferAttachmentMedium(mimeType, url)
      })
    }
  }

  if (node['media:content']) {
    const arr = Array.isArray(node['media:content']) ? node['media:content'] : [node['media:content']]
    arr.forEach(processMediaContent)
  }

  if (node['media:thumbnail']) {
    processMediaThumbnails(node['media:thumbnail'])
  }

  if (node['media:group']) {
    const groups = Array.isArray(node['media:group']) ? node['media:group'] : [node['media:group']]
    for (const g of groups) {
      if (!g || typeof g !== 'object') continue
      const go = g as Record<string, unknown>
      if (go['media:content']) {
        const arr = Array.isArray(go['media:content']) ? go['media:content'] : [go['media:content']]
        arr.forEach(processMediaContent)
      }
      if (go['media:thumbnail']) {
        processMediaThumbnails(go['media:thumbnail'])
      }
    }
  }

  if (node['itunes:image']) {
    const imgObj = node['itunes:image'] as Record<string, unknown>
    const itunesUrl = resolveUrl(
      cleanString(typeof imgObj === 'string' ? imgObj : String(imgObj['@_href'] ?? extractText(imgObj) ?? '')),
      baseUrl
    )
    if (itunesUrl && !imageUrl) {
      imageUrl = itunesUrl
    }
  }

  return { attachments, thumbnailUrl, imageUrl }
}

function parseAtomFeed(feed: Record<string, unknown>, feedUrl: string): ParsedFeed {
  const links = Array.isArray(feed.link) ? feed.link : feed.link ? [feed.link] : []
  let homePageUrl: string | null = null
  for (const l of links) {
    if (!l || typeof l !== 'object') continue
    const lo = l as Record<string, unknown>
    const rel = cleanString(String(lo['@_rel'] ?? 'alternate'))?.toLowerCase()
    const href = cleanString(String(lo['@_href'] ?? ''))
    if (href && (rel === 'alternate' || !rel)) {
      homePageUrl = resolveUrl(href, feedUrl)
      break
    }
  }

  const parseAtomAuthors = (raw: unknown): AuthorRecord[] => {
    const arr = Array.isArray(raw) ? raw : raw ? [raw] : []
    const out: AuthorRecord[] = []
    for (const a of arr) {
      if (typeof a === 'string') {
        const parsed = parseAuthorString(a)
        if (parsed.name || parsed.emailAddress) out.push(parsed)
      } else if (a && typeof a === 'object') {
        const ao = a as Record<string, unknown>
        const name = cleanString(extractText(ao.name)) ?? undefined
        const uri = resolveUrl(extractText(ao.uri ?? ao.url), homePageUrl) ?? undefined
        const emailAddress = cleanString(extractText(ao.email)) ?? undefined
        if (name || uri || emailAddress) {
          out.push({ name, url: uri, emailAddress })
        }
      }
    }
    return out
  }

  const feedAuthors = parseAtomAuthors(feed.author)
  const rawEntries = Array.isArray(feed.entry) ? feed.entry : feed.entry ? [feed.entry] : []

  const items: ParsedArticle[] = rawEntries.map((raw) => {
    const entry = (raw || {}) as Record<string, unknown>
    const entryLinks = Array.isArray(entry.link) ? entry.link : entry.link ? [entry.link] : []
    let url: string | null = null
    let externalUrl: string | null = null
    const enclosureAttachments: AttachmentRecord[] = []

    for (const l of entryLinks) {
      if (!l || typeof l !== 'object') continue
      const lo = l as Record<string, unknown>
      const rel = (cleanString(String(lo['@_rel'] ?? 'alternate')) || 'alternate').toLowerCase()
      const href = resolveUrl(cleanString(String(lo['@_href'] ?? '')), homePageUrl)
      if (!href) continue
      if (rel === 'alternate' && !url) {
        url = href
      } else if (rel === 'related' && !externalUrl) {
        externalUrl = href
      } else if (rel === 'enclosure') {
        const mimeType = cleanString(String(lo['@_type'] ?? '')) ?? undefined
        const sizeInBytes = lo['@_length'] ? parseInt(String(lo['@_length']), 10) || undefined : undefined
        enclosureAttachments.push({
          url: href,
          mimeType,
          title: cleanString(String(lo['@_title'] ?? '')) ?? undefined,
          sizeInBytes,
          medium: inferAttachmentMedium(mimeType, href)
        })
      }
    }

    const title = cleanString(extractText(entry.title))
    const rawContent = entry.content as Record<string, unknown> | string | undefined
    const contentType =
      rawContent && typeof rawContent === 'object' ? String(rawContent['@_type'] ?? 'html').toLowerCase() : 'html'
    const contentVal = cleanString(extractText(rawContent))
    const summaryVal = cleanString(extractText(entry.summary))

    let contentHtml: string | null = null
    let contentText: string | null = null
    if (contentVal) {
      if (contentType === 'text' || contentType === 'text/plain') {
        contentText = contentVal
      } else {
        contentHtml = contentVal
      }
    } else if (summaryVal) {
      contentHtml = summaryVal
    }

    const media = collectMediaAttachments(entry, url ?? homePageUrl)
    const attachments = [...enclosureAttachments, ...media.attachments]

    const datePublished = parseDateToMs(entry.published ?? entry.issued ?? entry.created ?? entry.updated)
    const dateModified = parseDateToMs(entry.updated ?? entry.modified)
    const entryAuthors = parseAtomAuthors(entry.author)
    const idVal = cleanString(extractText(entry.id))
    const uniqueId = idVal ?? fallbackUniqueId([url, externalUrl, title, datePublished])
    const thumbnailUrl =
      media.imageUrl ?? media.thumbnailUrl ?? extractFirstImageUrl(contentHtml, url ?? homePageUrl)

    // YouTube Atom feeds put video description inside media:group -> media:description
    let finalHtml = contentHtml
    if (!finalHtml && entry['media:group']) {
      const grp = Array.isArray(entry['media:group']) ? entry['media:group'][0] : entry['media:group']
      if (grp && typeof grp === 'object') {
        const desc = cleanString(extractText((grp as Record<string, unknown>)['media:description']))
        if (desc) {
          contentText = desc
        }
      }
    }

    return {
      uniqueId,
      title,
      contentHtml: finalHtml,
      contentText,
      markdown: null,
      url,
      externalUrl,
      summary: summaryVal ? stripHtmlToText(summaryVal).slice(0, 400) : stripHtmlToText(finalHtml ?? contentText).slice(0, 400) || null,
      imageUrl: media.imageUrl,
      bannerImageUrl: null,
      thumbnailUrl,
      datePublished,
      dateModified,
      authors: entryAuthors.length > 0 ? entryAuthors : feedAuthors,
      attachments
    }
  })

  return {
    type: 'atom',
    title: cleanString(extractText(feed.title)) || feedUrl,
    homePageUrl,
    feedUrl,
    iconUrl: resolveUrl(extractText(feed.logo ?? feed.icon), homePageUrl),
    faviconUrl: resolveUrl(extractText(feed.icon), homePageUrl),
    authors: feedAuthors,
    items
  }
}

function parseRssFeed(channel: Record<string, unknown>, extraItems: unknown[], feedUrl: string): ParsedFeed {
  const linkNodes = Array.isArray(channel.link) ? channel.link : channel.link ? [channel.link] : []
  let homePageUrl: string | null = null
  for (const ln of linkNodes) {
    const txt = cleanString(extractText(ln))
    if (txt) {
      homePageUrl = resolveUrl(txt, feedUrl)
      break
    }
  }

  let iconUrl: string | null = null
  if (channel.image && typeof channel.image === 'object') {
    iconUrl = resolveUrl(extractText((channel.image as Record<string, unknown>).url), homePageUrl)
  }
  if (!iconUrl && channel['itunes:image']) {
    const imgObj = channel['itunes:image'] as Record<string, unknown>
    iconUrl = resolveUrl(
      cleanString(typeof imgObj === 'string' ? imgObj : String(imgObj['@_href'] ?? extractText(imgObj) ?? '')),
      homePageUrl
    )
  }

  const rawItems = extraItems.length > 0
    ? extraItems
    : Array.isArray(channel.item)
      ? channel.item
      : channel.item
        ? [channel.item]
        : []

  const items: ParsedArticle[] = rawItems.map((raw) => {
    const item = (raw || {}) as Record<string, unknown>
    const title = cleanString(extractText(item.title))
    const itemLinks = Array.isArray(item.link) ? item.link : item.link ? [item.link] : []
    const url = resolveUrl(extractText(itemLinks[0]), homePageUrl)
    const guid = cleanString(extractText(item.guid))
    const guidIsPermaLink =
      item.guid && typeof item.guid === 'object'
        ? String((item.guid as Record<string, unknown>)['@_isPermaLink'] ?? 'true').toLowerCase() !== 'false'
        : false
    const finalUrl = url ?? (guidIsPermaLink && guid && /^https?:\/\//i.test(guid) ? guid : null)

    const contentEncoded = cleanString(extractText(item['content:encoded']))
    const description = cleanString(extractText(item.description))
    const itunesSummary = cleanString(extractText(item['itunes:summary']))
    const contentHtml = contentEncoded ?? description ?? itunesSummary

    const datePublished = parseDateToMs(item.pubDate ?? item['dc:date'] ?? item.date)
    const dateModified = parseDateToMs(item['atom:updated'] ?? item['dcterms:modified'])

    const authors: AuthorRecord[] = []
    const creator = cleanString(extractText(item['dc:creator']))
    const authorField = item.author
    if (creator) {
      authors.push(parseAuthorString(creator))
    } else if (authorField) {
      const arr = Array.isArray(authorField) ? authorField : [authorField]
      for (const a of arr) {
        const s = cleanString(extractText(a))
        if (s) authors.push(parseAuthorString(s))
      }
    }

    const media = collectMediaAttachments(item, finalUrl ?? homePageUrl)
    const uniqueId = guid ?? fallbackUniqueId([finalUrl, title, datePublished, description?.slice(0, 120)])
    const thumbnailUrl =
      media.imageUrl ?? media.thumbnailUrl ?? extractFirstImageUrl(contentHtml, finalUrl ?? homePageUrl)

    const summarySource = description ?? contentEncoded ?? itunesSummary
    return {
      uniqueId,
      title,
      contentHtml,
      contentText: null,
      markdown: null,
      url: finalUrl,
      externalUrl: null,
      summary: summarySource ? stripHtmlToText(summarySource).slice(0, 400) : null,
      imageUrl: media.imageUrl,
      bannerImageUrl: null,
      thumbnailUrl,
      datePublished,
      dateModified,
      authors,
      attachments: media.attachments
    }
  })

  return {
    type: 'rss',
    title: cleanString(extractText(channel.title)) || feedUrl,
    homePageUrl,
    feedUrl,
    iconUrl,
    faviconUrl: null,
    authors: [],
    items
  }
}

export function parseFeed(rawBody: string, feedUrl: string): ParsedFeed {
  const trimmed = rawBody.trim()
  if (!trimmed) {
    throw new Error('Empty feed response')
  }

  // Try JSON Feed or RSS-in-JSON first when content starts with '{'
  if (trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>
    if (typeof parsed.version === 'string' && parsed.version.includes('jsonfeed.org')) {
      return parseJsonFeed(parsed, feedUrl)
    }
    if (parsed.rss && typeof parsed.rss === 'object') {
      return parseRssInJson(parsed, feedUrl)
    }
    if (Array.isArray(parsed.items)) {
      return parseJsonFeed(parsed, feedUrl)
    }
    throw new Error('Unsupported JSON feed format')
  }

  // XML (RSS 0.9x/1.0/2.0 or Atom 0.3/1.0)
  const doc = xmlParser.parse(trimmed) as Record<string, unknown>

  if (doc.feed && typeof doc.feed === 'object') {
    return parseAtomFeed(doc.feed as Record<string, unknown>, feedUrl)
  }

  if (doc.rss && typeof doc.rss === 'object') {
    const rss = doc.rss as Record<string, unknown>
    const channel = (rss.channel ?? {}) as Record<string, unknown>
    return parseRssFeed(channel, [], feedUrl)
  }

  // RSS 1.0 (RDF)
  const rdf = (doc['rdf:RDF'] ?? doc.RDF) as Record<string, unknown> | undefined
  if (rdf && typeof rdf === 'object') {
    const channel = (rdf.channel ?? {}) as Record<string, unknown>
    const items = Array.isArray(rdf.item) ? rdf.item : rdf.item ? [rdf.item] : []
    return parseRssFeed(channel, items, feedUrl)
  }

  throw new Error('Unrecognized feed format (expected RSS, Atom, JSON Feed, or RSS-in-JSON)')
}
