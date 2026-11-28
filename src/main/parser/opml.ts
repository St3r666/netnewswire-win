import { XMLParser } from 'fast-xml-parser'

export interface OpmlFeedItem {
  title: string
  xmlUrl: string
  htmlUrl?: string
  folderName?: string
}

export interface OpmlFolderGroup {
  name: string
  feeds: OpmlFeedItem[]
}

export interface ParsedOpml {
  title: string
  topLevelFeeds: OpmlFeedItem[]
  folders: OpmlFolderGroup[]
}

const opmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  processEntities: true,
  htmlEntities: true,
  isArray: (name) => name === 'outline'
})

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export function parseOpml(xmlContent: string): ParsedOpml {
  const doc = opmlParser.parse(xmlContent) as Record<string, unknown>
  const opml = (doc.opml ?? doc.OPML) as Record<string, unknown> | undefined
  if (!opml) {
    throw new Error('Invalid OPML document')
  }
  const head = (opml.head ?? {}) as Record<string, unknown>
  const body = (opml.body ?? {}) as Record<string, unknown>
  const title = typeof head.title === 'string' && head.title.trim() ? head.title.trim() : 'Subscriptions'

  const topLevelFeeds: OpmlFeedItem[] = []
  const folderMap = new Map<string, OpmlFeedItem[]>()

  const walk = (outlines: unknown, currentFolder?: string) => {
    const list = Array.isArray(outlines) ? outlines : outlines ? [outlines] : []
    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue
      const node = raw as Record<string, unknown>
      const xmlUrl = typeof node['@_xmlUrl'] === 'string' ? node['@_xmlUrl'].trim() : ''
      const htmlUrl = typeof node['@_htmlUrl'] === 'string' ? node['@_htmlUrl'].trim() : undefined
      const label =
        (typeof node['@_title'] === 'string' && node['@_title'].trim()) ||
        (typeof node['@_text'] === 'string' && node['@_text'].trim()) ||
        xmlUrl

      if (xmlUrl) {
        const item: OpmlFeedItem = {
          title: label,
          xmlUrl,
          htmlUrl: htmlUrl || undefined,
          folderName: currentFolder
        }
        if (currentFolder) {
          const arr = folderMap.get(currentFolder) ?? []
          arr.push(item)
          folderMap.set(currentFolder, arr)
        } else {
          topLevelFeeds.push(item)
        }
      } else if (node.outline) {
        const folderName = label || currentFolder || 'Folder'
        if (!folderMap.has(folderName)) {
          folderMap.set(folderName, [])
        }
        walk(node.outline, folderName)
      }
    }
  }

  walk(body.outline)

  const folders: OpmlFolderGroup[] = Array.from(folderMap.entries()).map(([name, feeds]) => ({
    name,
    feeds
  }))

  return { title, topLevelFeeds, folders }
}

export function generateOpml(input: {
  title: string
  topLevelFeeds: Array<{ title: string; xmlUrl: string; htmlUrl?: string | null }>
  folders: Array<{ name: string; feeds: Array<{ title: string; xmlUrl: string; htmlUrl?: string | null }> }>
}): string {
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    '  <head>',
    `    <title>${escapeXml(input.title)}</title>`,
    `    <dateCreated>${new Date().toUTCString()}</dateCreated>`,
    '  </head>',
    '  <body>'
  ]

  const formatFeed = (feed: { title: string; xmlUrl: string; htmlUrl?: string | null }, indent: string) => {
    const attrs = [
      `text="${escapeXml(feed.title)}"`,
      `title="${escapeXml(feed.title)}"`,
      'type="rss"',
      `xmlUrl="${escapeXml(feed.xmlUrl)}"`
    ]
    if (feed.htmlUrl) {
      attrs.push(`htmlUrl="${escapeXml(feed.htmlUrl)}"`)
    }
    return `${indent}<outline ${attrs.join(' ')}/>`
  }

  for (const feed of input.topLevelFeeds) {
    lines.push(formatFeed(feed, '    '))
  }

  for (const folder of input.folders) {
    lines.push(`    <outline text="${escapeXml(folder.name)}" title="${escapeXml(folder.name)}">`)
    for (const feed of folder.feeds) {
      lines.push(formatFeed(feed, '      '))
    }
    lines.push('    </outline>')
  }

  lines.push('  </body>')
  lines.push('</opml>')
  return lines.join('\n')
}
