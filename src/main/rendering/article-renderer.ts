import type {
  ArticleRecord,
  ArticleTextSize,
  AttachmentRecord,
  AuthorRecord,
  ColorPalette,
  ExtractedReaderArticle,
  RenderedArticlePayload
} from '@shared/types'
import { ARTICLE_TEXT_SIZE_CLASS } from '@shared/defaults'
import type { ResolvedLocale } from '@shared/i18n'
import { t } from '@shared/i18n'
import type { ThemeManager } from './theme-manager'

const DOMAINS_JS_DISABLED = ['slashdot.org', 'blog.rust-lang.org']
const DOMAINS_PARAGRAPH_RETURNS = ['slashdot.org']
const DOMAINS_STRAY_BR = ['macrumors.com']
const DOMAINS_FLICKR = ['flickr.com']
const DOMAINS_ENGADGET = ['engadget.com']
const DOMAINS_BRETT_TERPSTRA = ['brettterpstra.com']
const DOMAINS_BLOGGER = ['blogger.googleusercontent.com', 'bp.blogspot.com']
const DOMAINS_SUBSTACK = ['substackcdn.com', 'substack-post-media.s3.amazonaws.com']

function urlMatchesAnyDomain(urlString: string | null | undefined, domains: string[]): boolean {
  if (!urlString) return false
  try {
    const host = new URL(urlString).hostname.toLowerCase()
    return domains.some((d) => host === d || host.endsWith('.' + d))
  } catch {
    return false
  }
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function stripHttpScheme(url: string): string {
  return url.replace(/^https?:\/\//i, '').replace(/\/$/, '')
}

function plainTextToHtml(text: string): string {
  const escaped = escapeHtml(text)
  const paragraphs = escaped.split(/\r?\n\s*\r?\n/)
  return paragraphs.map((p) => `<p>${p.replace(/\r?\n/g, '<br>')}</p>`).join('\n')
}

export function shouldDisableJavascript(article: ArticleRecord): boolean {
  return [article.url, article.externalUrl, article.feedUrl, article.feedHomePageUrl].some((u) =>
    urlMatchesAnyDomain(u, DOMAINS_JS_DISABLED)
  )
}

export function extractBodyFragmentIfNeeded(html: string): string {
  if (!/<(body|html)|<!doctype/i.test(html)) {
    return html
  }
  const bodyMatch = /<body\b[^>]*>([\s\S]*?)(?:<\/body>|$)/i.exec(html)
  if (bodyMatch) {
    return bodyMatch[1]
  }
  return html
    .replace(/<!doctype[^>]*>/gi, '')
    .replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, '')
    .replace(/<\/?html\b[^>]*>/gi, '')
}

export function applySpecialCasesBeforeRender(
  html: string,
  article: ArticleRecord,
  accountType?: string
): string {
  let out = extractBodyFragmentIfNeeded(html)

  // Slashdot paragraph breaks
  if (
    urlMatchesAnyDomain(article.feedUrl, DOMAINS_PARAGRAPH_RETURNS) ||
    urlMatchesAnyDomain(article.feedHomePageUrl, DOMAINS_PARAGRAPH_RETURNS)
  ) {
    out = out.replace(/(?:\r?\n[ \t]*){2,}/g, '<p>')
  }

  // MacRumors stray <br> between list items / table cells
  if (
    urlMatchesAnyDomain(article.feedUrl, DOMAINS_STRAY_BR) ||
    urlMatchesAnyDomain(article.feedHomePageUrl, DOMAINS_STRAY_BR)
  ) {
    out = out.replace(
      /(<(?:ul|ol|table|thead|tbody|tfoot|tr)\b[^>]*>|<\/(?:li|tr|td|th|thead|tbody|tfoot)>)(?:\s*<br\s*\/?>)+/gi,
      '$1'
    )
  }

  // Flickr enlarge small embedded image from large enclosure
  if (urlMatchesAnyDomain(article.feedUrl, DOMAINS_FLICKR) && article.attachments.length > 0) {
    const attUrls = article.attachments.map((a) => a.url)
    out = out.replace(
      /<img src="(https:\/\/live\.staticflickr\.com\/[^"]+_)[a-z]\.jpg" width="\d+" height="\d+"/gi,
      (full, prefix: string) => {
        const large = attUrls.find((u) => u.startsWith(prefix))
        return large ? `<img src="${escapeHtml(large)}"` : full
      }
    )
  }

  // FreshRSS desanitize class/id so footnotes work
  if (accountType === 'freshRSS') {
    out = out
      .replace(/(<[^>]*?)data-sanitized-class([^<]*?>)/gi, '$1class$2')
      .replace(/(<[^>]*?)data-sanitized-id([^<]*?>)/gi, '$1id$2')
  }

  return out
}

export function applySpecialCasesAfterRender(baseUrl: string, html: string, jsDisabled: boolean): string {
  // Strip <script>location.href=...</script> redirects
  let out = html.replace(/<script[^>]*>[^<]*location\.href\s*=(?!=)[^<]*<\/script>/gi, '')

  // Verge mojibake cleanup
  if (baseUrl.toLowerCase().includes('theverge.com')) {
    out = out
      .replace(/â€™|&acirc;&#128;&#153;/g, '’')
      .replace(/â€œ|â&#128;&#156;|&acirc;&#128;&#156;/g, '“')
      .replace(/â€\s{4}|â&#128;&#157;|&acirc;&#128;&#157;/g, '”')
      .replace(/â€”|&acirc;&#128;&#148;/g, '—')
      .replace(/&Acirc;&nbsp;|Â/g, '')
      .replace(/\s?&amp;hellip;/g, '…')
  }

  if (jsDisabled) {
    out = out.replace(/<\/?noscript\b[^>]*>/gi, '')
  }

  return out
}

function youTubeEmbedUrl(urlString: string): string | null {
  try {
    const u = new URL(urlString)
    const host = u.hostname.toLowerCase()
    if (!host.includes('youtube.com')) return null
    if (!u.pathname.startsWith('/v/')) return null
    const videoId = u.pathname.slice(3)
    if (!/^[a-zA-Z0-9_-]+$/.test(videoId)) return null
    return `https://www.youtube-nocookie.com/embed/${videoId}`
  } catch {
    return null
  }
}

function imageIdentity(urlString: string): string | null {
  try {
    const u = new URL(urlString)
    const parts = u.pathname.split('/').filter(Boolean)
    if (parts.length === 0) return null
    let fileName = parts[parts.length - 1]
    if (fileName.startsWith('l-') && urlMatchesAnyDomain(urlString, DOMAINS_ENGADGET)) {
      fileName = fileName.slice(2)
    }
    if (urlMatchesAnyDomain(urlString, DOMAINS_BRETT_TERPSTRA)) {
      fileName = fileName.replace(/(?:_fb)?(?:\.\d+)?(?=\.[A-Za-z0-9]+$)/, '')
    }
    fileName = fileName.replace(/-\d+x\d+(?=\.[A-Za-z0-9]+$)/, '')
    const folder = parts.length >= 2 ? parts[parts.length - 2] : ''
    return (folder ? `${folder}/${fileName}` : fileName).toLowerCase()
  } catch {
    return null
  }
}

function bodyImageIdentities(body: string, baseUrl: string): Set<string> {
  const set = new Set<string>()
  const imgRegex = /<img[^>]+src=["']([^"']+)["']/gi
  let match: RegExpExecArray | null
  while ((match = imgRegex.exec(body)) !== null) {
    try {
      const resolved = new URL(match[1], baseUrl || 'https://example.com').href
      const id = imageIdentity(resolved)
      if (id) set.add(id)
    } catch {
      // ignore
    }
  }
  return set
}

function bodyContainsMedia(url: string, body: string, identities: Set<string>): boolean {
  if (body.includes(url) || body.includes(escapeHtml(url))) return true
  if (urlMatchesAnyDomain(url, DOMAINS_SUBSTACK) && body.includes('&quot;topImage&quot;:true')) return true
  // YouTube still check
  try {
    const u = new URL(url)
    for (const seg of u.pathname.split('/')) {
      if (/^[a-zA-Z0-9_-]{11}$/.test(seg)) {
        if (body.includes(`youtube.com/embed/${seg}`) || body.includes(`youtube-nocookie.com/embed/${seg}`)) {
          return true
        }
      }
    }
  } catch {
    // ignore
  }
  const id = imageIdentity(url)
  return id ? identities.has(id) : false
}

function isBloggerThumbnail(url: string): boolean {
  if (!urlMatchesAnyDomain(url, DOMAINS_BLOGGER)) return false
  try {
    return new URL(url).pathname.split('/').some((seg) => seg.startsWith('s72-'))
  } catch {
    return false
  }
}

function formatDuration(sec: number): string {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function renderEnclosureHtml(att: AttachmentRecord, posterUrl: string | null): string | null {
  const yt = youTubeEmbedUrl(att.url)
  if (yt) {
    const dims = att.width && att.height ? ` width="${att.width}" height="${att.height}"` : ''
    return `<div class="nnw-enclosure nnw-enclosure-video"><iframe src="${yt}"${dims} allowfullscreen></iframe></div>`
  }

  const medium = att.medium
  if (!medium || medium === 'document' || medium === 'executable') return null

  const src = escapeHtml(att.url)
  const dims = att.width && att.height ? ` width="${att.width}" height="${att.height}"` : ''

  let mediaEl = ''
  let caption = ''
  if (medium === 'audio') {
    mediaEl = `<audio controls preload="none" src="${src}"></audio>`
    const parts: string[] = []
    if (att.title) {
      parts.push(escapeHtml(att.title))
    } else {
      try {
        const last = decodeURIComponent(new URL(att.url).pathname.split('/').pop() || '')
        if (last) parts.push(`<a href="${src}">${escapeHtml(last)}</a>`)
      } catch {
        // ignore
      }
    }
    if (att.durationInSeconds) parts.push(formatDuration(att.durationInSeconds))
    if (att.sizeInBytes) parts.push(formatBytes(att.sizeInBytes))
    caption = parts.join(' · ')
  } else if (medium === 'video') {
    const posterAttr = posterUrl ? ` poster="${escapeHtml(posterUrl)}"` : ''
    mediaEl = `<video controls preload="metadata" playsinline src="${src}"${dims}${posterAttr}></video>`
    caption = att.title ? escapeHtml(att.title) : ''
  } else if (medium === 'image') {
    mediaEl = `<img src="${src}" alt=""${dims}>`
    caption = att.title ? escapeHtml(att.title) : ''
  }

  return `<div class="nnw-enclosure nnw-enclosure-${medium}">${mediaEl}${
    caption ? `<div class="nnw-enclosure-caption">${caption}</div>` : ''
  }</div>`
}

function renderByline(authors: AuthorRecord[], feedName?: string): string {
  if (!authors || authors.length === 0) return ''
  if (authors.length === 1 && authors[0].name && feedName && authors[0].name === feedName) {
    return ''
  }
  return authors
    .map((author) => {
      const email =
        author.emailAddress &&
        !author.emailAddress.includes('noreply@') &&
        !author.emailAddress.includes('no-reply@')
          ? author.emailAddress
          : undefined

      if (email && email.includes(' ')) return escapeHtml(email)
      if (author.name && author.url) return `<a href="${escapeHtml(author.url)}">${escapeHtml(author.name)}</a>`
      if (author.name && email) return `${escapeHtml(author.name)} &lt;${escapeHtml(email)}&gt;`
      if (author.name) return escapeHtml(author.name)
      if (email) return `&lt;${escapeHtml(email)}&gt;`
      if (author.url) return `<a href="${escapeHtml(author.url)}">${escapeHtml(author.url)}</a>`
      return ''
    })
    .filter(Boolean)
    .join(', ')
}

function replaceMacros(template: string, vars: Record<string, string>): string {
  return template.replace(/\[\[([a-zA-Z0-9_-]+)\]\]/g, (_, key: string) => vars[key] ?? '')
}

function formatDateParts(timestamp: number, locale: ResolvedLocale): Record<string, string> {
  const loc = locale === 'zh-CN' ? 'zh-CN' : 'en-US'
  const d = new Date(timestamp)
  return {
    datetime_long: new Intl.DateTimeFormat(loc, { dateStyle: 'long', timeStyle: 'medium' }).format(d),
    datetime_medium: new Intl.DateTimeFormat(loc, { dateStyle: 'medium', timeStyle: 'short' }).format(d),
    datetime_short: new Intl.DateTimeFormat(loc, { dateStyle: 'short', timeStyle: 'short' }).format(d),
    date_long: new Intl.DateTimeFormat(loc, { dateStyle: 'long' }).format(d),
    date_medium: new Intl.DateTimeFormat(loc, { dateStyle: 'medium' }).format(d),
    date_short: new Intl.DateTimeFormat(loc, { dateStyle: 'short' }).format(d),
    time_long: new Intl.DateTimeFormat(loc, { timeStyle: 'long' }).format(d),
    time_medium: new Intl.DateTimeFormat(loc, { timeStyle: 'medium' }).format(d),
    time_short: new Intl.DateTimeFormat(loc, { timeStyle: 'short' }).format(d)
  }
}

const DEFAULT_FEED_ICON_DATA_URI =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="10" fill="#086AEE"/><circle cx="15" cy="33" r="4.2" fill="#FFFFFF"/><path d="M13 22.4c7 0 12.6 5.6 12.6 12.6" fill="none" stroke="#FFFFFF" stroke-width="4.2" stroke-linecap="round"/><path d="M13 13.6c11.8 0 21.4 9.6 21.4 21.4" fill="none" stroke="#FFFFFF" stroke-width="4.2" stroke-linecap="round"/></svg>'
  )

const WINDOWS_FONT_COMPAT_CSS = `
/* Windows system font parity with macOS -apple-system */
:root {
  --nnw-system-sans: 'Segoe UI Variable Text', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Microsoft YaHei UI', system-ui, sans-serif;
  --nnw-system-mono: 'Cascadia Code', 'Consolas', ui-monospace, Menlo, Courier, monospace;
}
body {
  font-family: var(--nnw-system-sans);
  -webkit-font-smoothing: antialiased;
}
code, pre, .externalLink a {
  font-family: var(--nnw-system-mono);
}
/* Sleek macOS-style scrollbars for viewport & code blocks */
::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}
::-webkit-scrollbar-track {
  background: transparent;
}
::-webkit-scrollbar-thumb {
  background: rgba(128, 128, 128, 0.34);
  border-radius: 4px;
  border: 2px solid transparent;
  background-clip: padding-box;
}
::-webkit-scrollbar-thumb:hover {
  background: rgba(128, 128, 128, 0.56);
  border: 2px solid transparent;
  background-clip: padding-box;
}
/* Ensure footnote badges never show stray link underlines or awkward line breaks */
.articleBody a.footnote,
.articleBody a.footnote:link,
.articleBody a.footnote:visited,
.articleBody a.footnote:hover {
  text-decoration: none !important;
  vertical-align: baseline;
  margin-left: 2px;
}
sup[id^='fn'],
sup:has(a.footnote) {
  white-space: nowrap;
}
.header a, .articleDateline a, .articleDatelineTitle a {
  text-decoration: none;
}
.header a:hover, .articleDateline a:hover, .articleDatelineTitle a:hover {
  text-decoration: underline;
}
#nnwImageIcon {
  object-fit: cover;
}
`

const WINDOWS_BRIDGE_JS = `
(function() {
  var fallbackIcon = ${JSON.stringify(DEFAULT_FEED_ICON_DATA_URI)};
  function syncRootBackground() {
    try {
      var bg = window.getComputedStyle(document.body).backgroundColor;
      if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
        document.documentElement.style.backgroundColor = bg;
      }
      var icon = document.getElementById('nnwImageIcon');
      if (icon) {
        if (!icon.getAttribute('src')) icon.src = fallbackIcon;
        icon.addEventListener('error', function() {
          if (icon.src !== fallbackIcon) icon.src = fallbackIcon;
        });
      }
    } catch (e) {}
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncRootBackground);
  } else {
    syncRootBackground();
  }
  function postToHost(type, payload) {
    try {
      window.parent.postMessage({ source: 'nnw-article', type: type, payload: payload }, '*');
    } catch (e) {}
  }

  window.addEventListener('mouseover', function(ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
    if (a && a.href && !a.classList.contains('footnote')) {
      postToHost('linkHover', a.href);
    }
  });
  window.addEventListener('mouseout', function(ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
    if (a) {
      postToHost('linkLeave', '');
    }
  });

  document.addEventListener('click', function(ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
    if (!a) return;
    if (a.classList.contains('footnote') || a.getAttribute('href').startsWith('#')) {
      return;
    }
    ev.preventDefault();
    postToHost('openLink', { url: a.href, shiftKey: !!ev.shiftKey, ctrlKey: !!(ev.ctrlKey || ev.metaKey) });
  });

  window.addEventListener('keydown', function(ev) {
    if (ev.target && (ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA')) return;
    var forwardKeys = [' ', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'n', 'N', 'r', 'R', 'u', 'U', 'k', 'K', 'm', 'M', 'l', 'L', 'o', 'O', 's', 'S', 'b', 'B', 'a', 'A', 'z', 'Z', 'Enter', '+', '-', 'f', 'F'];
    if (forwardKeys.includes(ev.key) || ev.ctrlKey || ev.metaKey) {
      if (ev.key === 'c' && (ev.ctrlKey || ev.metaKey) && !ev.shiftKey) return; // allow native copy
      if (ev.key === 'a' && (ev.ctrlKey || ev.metaKey)) return; // allow native select all
      if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') return; // allow scroll
      if (ev.key === ' ') {
        ev.preventDefault();
        var atBottom = (window.innerHeight + window.scrollY) >= (document.documentElement.scrollHeight - 12);
        if (ev.shiftKey) {
          window.scrollBy({ top: -Math.round(window.innerHeight * 0.85), behavior: 'smooth' });
        } else if (!atBottom) {
          window.scrollBy({ top: Math.round(window.innerHeight * 0.85), behavior: 'smooth' });
        } else {
          postToHost('keydown', { key: ' ', shiftKey: false, ctrlKey: false, altKey: false });
        }
        return;
      }
      if (ev.key === 'ArrowLeft' || (!ev.ctrlKey && !ev.metaKey && !ev.altKey)) {
        ev.preventDefault();
        postToHost('keydown', { key: ev.key, shiftKey: ev.shiftKey, ctrlKey: ev.ctrlKey, altKey: ev.altKey });
      } else if (ev.ctrlKey || ev.metaKey) {
        postToHost('keydown', { key: ev.key, shiftKey: ev.shiftKey, ctrlKey: ev.ctrlKey, altKey: ev.altKey });
      }
    }
  });

  window.addEventListener('message', function(ev) {
    var msg = ev.data;
    if (!msg || msg.source !== 'nnw-host') return;
    if (msg.type === 'scrollDownOrNext') {
      var atBottom = (window.innerHeight + window.scrollY) >= (document.documentElement.scrollHeight - 12);
      if (!atBottom) {
        window.scrollBy({ top: Math.round(window.innerHeight * 0.85), behavior: 'smooth' });
      } else {
        postToHost('reachedBottomNextUnread', {});
      }
    } else if (msg.type === 'scrollUp') {
      window.scrollBy({ top: -Math.round(window.innerHeight * 0.85), behavior: 'smooth' });
    } else if (msg.type === 'find') {
      if (msg.payload && msg.payload.query) {
        window.find(msg.payload.query, false, !!msg.payload.backwards, true, false, false, false);
      }
    } else if (msg.type === 'stopMedia') {
      if (typeof stopMediaPlayback === 'function') stopMediaPlayback();
    }
  });
})();
`

export class ArticleRenderer {
  private themeManager: ThemeManager

  constructor(themeManager: ThemeManager) {
    this.themeManager = themeManager
  }

  private resolveColorSchemeCss(palette: ColorPalette, systemIsDark: boolean): string {
    const isDark = palette === 'dark' || (palette === 'automatic' && systemIsDark)
    // Ensure prefers-color-scheme matches forced light/dark palette inside iframe
    const bg = isDark ? '#1e1e1e' : '#ffffff'
    const fg = isDark ? '#e6e6e6' : '#1d1d1f'
    return `:root { color-scheme: ${isDark ? 'dark' : 'light'}; }\nhtml, body { background-color: ${bg}; color: ${fg}; }\n`
  }

  private adaptThemeCssForForcedPalette(css: string, palette: ColorPalette, systemIsDark: boolean): string {
    // When user explicitly picks Light or Dark (different from OS), rewrite media queries cleanly
    if (palette === 'automatic') {
      return css
    }
    const wantDark = palette === 'dark'
    if (wantDark === systemIsDark) {
      return css
    }
    if (wantDark) {
      return css
        .replace(/@media\s*(?:screen\s+and\s+)?\(\s*prefers-color-scheme\s*:\s*dark\s*\)/gi, '@media all')
        .replace(/@media\s*(?:screen\s+and\s+)?\(\s*prefers-color-scheme\s*:\s*light\s*\)/gi, '@media not all')
    }
    return css
      .replace(/@media\s*(?:screen\s+and\s+)?\(\s*prefers-color-scheme\s*:\s*dark\s*\)/gi, '@media not all')
      .replace(/@media\s*(?:screen\s+and\s+)?\(\s*prefers-color-scheme\s*:\s*light\s*\)/gi, '@media all')
  }

  renderEmptyState(
    kind: 'noSelection' | 'multipleSelection' | 'loading',
    options: {
      themeName: string
      palette: ColorPalette
      systemIsDark: boolean
      locale: ResolvedLocale
    }
  ): RenderedArticlePayload {
    const theme = this.themeManager.getTheme(options.themeName)
    const coreCss = this.themeManager.getArticleRenderingAsset('core.css')
    const themeCss = this.adaptThemeCssForForcedPalette(theme.css, options.palette, options.systemIsDark)
    const colorScheme = this.resolveColorSchemeCss(options.palette, options.systemIsDark)
    const message =
      kind === 'noSelection'
        ? t(options.locale, 'noSelection')
        : kind === 'multipleSelection'
          ? t(options.locale, 'multipleSelection')
          : t(options.locale, 'loading')

    const html = `<!DOCTYPE html>
<html dir="auto">
<head>
<meta charset="utf-8" />
<style>${colorScheme}\n${coreCss}\n${themeCss}\n${WINDOWS_FONT_COMPAT_CSS}</style>
</head>
<body>
  <h3 class="systemMessage">${escapeHtml(message)}</h3>
  <script>${WINDOWS_BRIDGE_JS}</script>
</body>
</html>`

    return { html, title: '', baseUrl: '', javascriptEnabled: true }
  }

  renderArticle(
    article: ArticleRecord,
    options: {
      themeName: string
      articleTextSize: ArticleTextSize
      palette: ColorPalette
      systemIsDark: boolean
      locale: ResolvedLocale
      javascriptEnabled: boolean
      avatarSrc: string
      accountType?: string
      extractedArticle?: ExtractedReaderArticle | null
    }
  ): RenderedArticlePayload {
    const theme = this.themeManager.getTheme(options.themeName)
    const coreCss = this.themeManager.getArticleRenderingAsset('core.css')
    const mainJs = this.themeManager.getArticleRenderingAsset('main.js')
    const newsfootJs = this.themeManager.getArticleRenderingAsset('newsfoot.js')

    const jsDisabled = !options.javascriptEnabled || shouldDisableJavascript(article)
    const preferredLink = article.externalUrl || article.url || ''

    // Compute baseURL (with YouTube embed special case)
    let baseUrl = options.extractedArticle?.url || article.url || article.feedHomePageUrl || ''
    if (baseUrl.toLowerCase().includes('youtube.com')) {
      baseUrl = 'https://netnewswire.com/'
    }

    // Body HTML
    let bodyHtml: string
    if (options.extractedArticle?.content) {
      bodyHtml = extractBodyFragmentIfNeeded(options.extractedArticle.content)
    } else {
      const rawBody =
        article.contentHtml ?? (article.contentText ? plainTextToHtml(article.contentText) : '')
      bodyHtml = applySpecialCasesBeforeRender(rawBody, article, options.accountType)
    }

    // Strip inline scripts from feed content when JS is disabled
    if (jsDisabled) {
      bodyHtml = bodyHtml.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    }

    // Primary Media & Enclosures (faithful port of ArticleRenderer+PrimaryMedia & +Enclosures)
    const identities = bodyImageIdentities(bodyHtml, baseUrl)
    let remainingAttachments = [...(article.attachments || [])]
    let primaryMediaHtml = ''
    const usedUrls = new Set<string>()
    const hasPrimaryMacro = theme.template.includes('[[primary_media]]')
    const isShortUntitled = !article.title?.trim() && bodyHtml.length < 2048
    const showsPrimaryImage = hasPrimaryMacro && !isShortUntitled

    const playable = remainingAttachments.filter((a) => !bodyContainsMedia(a.url, bodyHtml, identities))
    const posterUrl = article.imageUrl || article.thumbnailUrl || null

    if (hasPrimaryMacro) {
      const firstVideo = playable.find((a) => a.medium === 'video' || youTubeEmbedUrl(a.url) !== null)
      if (firstVideo) {
        const videoHtml = renderEnclosureHtml(firstVideo, posterUrl)
        if (videoHtml) {
          primaryMediaHtml = `<div class="nnw-primary-media">${videoHtml}</div>`
          usedUrls.add(firstVideo.url)
          if (posterUrl) usedUrls.add(posterUrl)
        }
      } else {
        let imgHtml = ''
        if (showsPrimaryImage) {
          let leadImg: AttachmentRecord | null = null
          if (article.imageUrl) {
            leadImg =
              remainingAttachments.find((a) => a.url === article.imageUrl) ?? {
                url: article.imageUrl,
                medium: 'image'
              }
          } else {
            const firstImgAtt = remainingAttachments.find((a) => a.medium === 'image')
            if (firstImgAtt) {
              leadImg = firstImgAtt
            } else if (article.thumbnailUrl && !isBloggerThumbnail(article.thumbnailUrl)) {
              leadImg = { url: article.thumbnailUrl, medium: 'image' }
            }
          }
          if (leadImg && !bodyContainsMedia(leadImg.url, bodyHtml, identities)) {
            const dims = leadImg.width && leadImg.height ? ` width="${leadImg.width}" height="${leadImg.height}"` : ''
            const caption =
              leadImg.title && leadImg.title.trim().toLowerCase() !== (article.title || '').trim().toLowerCase()
                ? `<div class="nnw-primary-image-caption">${escapeHtml(leadImg.title)}</div>`
                : ''
            imgHtml = `<div class="nnw-primary-image"><img src="${escapeHtml(leadImg.url)}" alt=""${dims}>${caption}</div>`
            usedUrls.add(leadImg.url)
          }
        }
        const firstAudio = playable.find((a) => a.medium === 'audio')
        if (firstAudio) {
          const audioHtml = renderEnclosureHtml(firstAudio, null)
          if (audioHtml) {
            usedUrls.add(firstAudio.url)
            primaryMediaHtml = `<div class="nnw-primary-media">${imgHtml}${audioHtml}</div>`
          }
        } else if (imgHtml) {
          primaryMediaHtml = `<div class="nnw-primary-media">${imgHtml}</div>`
        }
      }
      remainingAttachments = remainingAttachments.filter((a) => !usedUrls.has(a.url))
    }

    const enclosureBlocks = remainingAttachments
      .filter((a) => !bodyContainsMedia(a.url, bodyHtml, identities))
      .map((a) => renderEnclosureHtml(a, posterUrl))
      .filter((s): s is string => Boolean(s))
    const enclosuresHtml =
      enclosureBlocks.length > 0 ? `<div class="nnw-enclosures">\n${enclosureBlocks.join('\n')}\n</div>` : ''

    const hasEnclosuresMacro = theme.template.includes('[[enclosures]]')
    const finalBody = hasEnclosuresMacro || !enclosuresHtml ? bodyHtml : `<div>${bodyHtml}</div>${enclosuresHtml}`

    const titleText = (article.title || '').trim()
    const hasExternalDistinct = Boolean(article.externalUrl && article.externalUrl !== preferredLink)
    const logicalDate = article.datePublished ?? article.dateArrived ?? Date.now()
    const dateVars = formatDateParts(logicalDate, options.locale)

    const substitutions: Record<string, string> = {
      title: escapeHtml(titleText),
      preferred_link: escapeHtml(preferredLink),
      external_link_label: hasExternalDistinct ? escapeHtml(t(options.locale, 'linkPrefix')) : '',
      external_link_stripped: hasExternalDistinct && article.externalUrl ? escapeHtml(stripHttpScheme(article.externalUrl)) : '',
      external_link: hasExternalDistinct && article.externalUrl ? escapeHtml(article.externalUrl) : '',
      feed_link_title: escapeHtml(article.feedName || ''),
      feed_link: escapeHtml(article.feedHomePageUrl || article.feedUrl || ''),
      byline: renderByline(article.authors, article.feedName),
      avatar_src: escapeHtml(options.avatarSrc || DEFAULT_FEED_ICON_DATA_URI),
      dateline_style: titleText ? 'articleDateline' : 'articleDatelineTitle',
      text_size_class: ARTICLE_TEXT_SIZE_CLASS[options.articleTextSize] || 'largeText',
      primary_media: primaryMediaHtml,
      body: finalBody,
      enclosures: hasEnclosuresMacro ? enclosuresHtml : '',
      ...dateVars
    }

    const renderedInner = replaceMacros(theme.template, substitutions)
    const adaptedThemeCss = this.adaptThemeCssForForcedPalette(theme.css, options.palette, options.systemIsDark)
    const colorSchemeCss = this.resolveColorSchemeCss(options.palette, options.systemIsDark)

    let pageHtml = `<!DOCTYPE html>
<html dir="auto">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(titleText)}</title>
${baseUrl ? `<base href="${escapeHtml(baseUrl)}" />` : ''}
<style>
${colorSchemeCss}
${coreCss}
${adaptedThemeCss}
${WINDOWS_FONT_COMPAT_CSS}
</style>
</head>
<body>
${renderedInner}
<script>
function postRenderProcessing() {}
${mainJs};
;${newsfootJs};
;${WINDOWS_BRIDGE_JS};
</script>
</body>
</html>`

    pageHtml = applySpecialCasesAfterRender(baseUrl, pageHtml, jsDisabled)

    return {
      html: pageHtml,
      title: titleText,
      baseUrl,
      javascriptEnabled: !jsDisabled
    }
  }
}
