import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { fetchWithTimeout } from '../parser/feed-finder'

export class FaviconService {
  private cacheDir: string
  private inFlight = new Map<string, Promise<string | null>>()
  private negativeCache = new Map<string, number>()

  constructor(cacheDir: string) {
    this.cacheDir = cacheDir
    fs.mkdirSync(cacheDir, { recursive: true })
  }

  private hashKey(url: string): string {
    return crypto.createHash('sha256').update(url).digest('hex').slice(0, 24)
  }

  getCachedPath(url: string): string | null {
    const key = this.hashKey(url)
    for (const ext of ['.png', '.ico', '.svg', '.jpg', '.webp', '.gif']) {
      const p = path.join(this.cacheDir, key + ext)
      if (fs.existsSync(p)) return p
    }
    return null
  }

  getCachedDataUrl(url: string | null | undefined): string | null {
    if (!url) return null
    const cached = this.getCachedPath(url)
    if (!cached) return null
    const ext = path.extname(cached).toLowerCase()
    const mime =
      ext === '.svg'
        ? 'image/svg+xml'
        : ext === '.ico'
          ? 'image/x-icon'
          : ext === '.jpg'
            ? 'image/jpeg'
            : ext === '.webp'
              ? 'image/webp'
              : ext === '.gif'
                ? 'image/gif'
                : 'image/png'
    try {
      const b64 = fs.readFileSync(cached).toString('base64')
      return `data:${mime};base64,${b64}`
    } catch {
      return null
    }
  }

  async resolveFeedIconUrl(feedIconUrl: string | null | undefined, homePageUrl: string | null | undefined): Promise<string | null> {
    if (feedIconUrl) {
      const ok = await this.downloadToCache(feedIconUrl)
      if (ok) return feedIconUrl
    }
    if (!homePageUrl) return null
    try {
      const origin = new URL(homePageUrl).origin
      const fallbackIco = `${origin}/favicon.ico`
      const ok = await this.downloadToCache(fallbackIco)
      if (ok) return fallbackIco
    } catch {
      // ignore
    }
    return null
  }

  async downloadToCache(url: string): Promise<string | null> {
    const existing = this.getCachedPath(url)
    if (existing) return existing

    const failedAt = this.negativeCache.get(url)
    if (failedAt && Date.now() - failedAt < 30 * 60_000) {
      return null
    }

    const running = this.inFlight.get(url)
    if (running) return running

    const promise = (async () => {
      try {
        const resp = await fetchWithTimeout(url, { headers: { Accept: 'image/*,*/*;q=0.5' } }, 8000)
        if (!resp.ok) {
          this.negativeCache.set(url, Date.now())
          return null
        }
        const ct = (resp.headers.get('content-type') || '').toLowerCase()
        if (ct.includes('text/html')) {
          this.negativeCache.set(url, Date.now())
          return null
        }
        const arrBuf = await resp.arrayBuffer()
        const buf = Buffer.from(arrBuf)
        if (buf.length < 20 || buf.length > 2 * 1024 * 1024) {
          this.negativeCache.set(url, Date.now())
          return null
        }
        let ext = '.png'
        if (ct.includes('svg')) ext = '.svg'
        else if (ct.includes('icon') || url.toLowerCase().endsWith('.ico')) ext = '.ico'
        else if (ct.includes('jpeg') || ct.includes('jpg')) ext = '.jpg'
        else if (ct.includes('webp')) ext = '.webp'
        else if (ct.includes('gif')) ext = '.gif'

        const dest = path.join(this.cacheDir, this.hashKey(url) + ext)
        fs.writeFileSync(dest, buf)
        return dest
      } catch {
        this.negativeCache.set(url, Date.now())
        return null
      } finally {
        this.inFlight.delete(url)
      }
    })()

    this.inFlight.set(url, promise)
    return promise
  }
}
