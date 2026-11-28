import { Readability } from '@mozilla/readability'
import { parseHTML } from 'linkedom'
import type { ExtractedReaderArticle } from '@shared/types'
import { fetchWithTimeout } from './feed-finder'

export async function extractReaderArticle(articleUrl: string): Promise<ExtractedReaderArticle> {
  const response = await fetchWithTimeout(articleUrl, {
    headers: {
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
    }
  })

  if (!response.ok) {
    throw new Error(`Failed to fetch article page (HTTP ${response.status})`)
  }

  const finalUrl = response.url || articleUrl
  const html = await response.text()
  const { document } = parseHTML(html)

  // Fix relative URLs before Readability extracts
  try {
    document.querySelectorAll('a[href]').forEach((el) => {
      const href = el.getAttribute('href')
      if (href && !href.startsWith('#') && !/^[a-z]+:/i.test(href)) {
        try {
          el.setAttribute('href', new URL(href, finalUrl).href)
        } catch {
          // ignore invalid
        }
      }
    })
    document.querySelectorAll('img[src]').forEach((el) => {
      const src = el.getAttribute('src')
      if (src && !src.startsWith('data:') && !/^[a-z]+:/i.test(src)) {
        try {
          el.setAttribute('src', new URL(src, finalUrl).href)
        } catch {
          // ignore invalid
        }
      }
    })
  } catch {
    // non-fatal
  }

  const reader = new Readability(document as unknown as Document)
  const parsed = reader.parse()
  if (!parsed || !parsed.content) {
    throw new Error('Could not extract readable article content from this page.')
  }

  return {
    title: parsed.title || '',
    byline: parsed.byline ?? null,
    content: parsed.content,
    textContent: parsed.textContent ?? null,
    siteName: parsed.siteName ?? null,
    url: finalUrl
  }
}
