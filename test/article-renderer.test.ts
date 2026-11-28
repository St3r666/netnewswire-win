import os from 'os'
import path from 'path'
import { describe, expect, it } from 'vitest'
import { ArticleRenderer } from '../src/main/rendering/article-renderer'
import { ThemeManager } from '../src/main/rendering/theme-manager'
import type { ArticleRecord } from '../src/shared/types'

const resourcesDir = path.resolve(__dirname, '../resources')

describe('ThemeManager & ArticleRenderer', () => {
  it('loads Default plus all 10 official NetNewsWire 7.3 .nnwtheme bundles', () => {
    const tm = new ThemeManager(resourcesDir, path.join(os.tmpdir(), 'nnw-test-themes'))
    const themes = tm.listThemes()
    expect(themes.length).toBe(11)
    expect(themes[0].name).toBe('Default')
    for (const expected of [
      'Appanoose',
      'Biblioteca',
      'Gray',
      'Hyperlegible',
      'NewsFax',
      'Plum',
      'Promenade',
      'Sepia',
      'Tiqoe Dark',
      'Verdana Revival'
    ]) {
      expect(themes.some((t) => t.name === expected)).toBe(true)
    }
  })

  it('renders article macros, primary media, enclosures, and upstream special cases', () => {
    const tm = new ThemeManager(resourcesDir, path.join(os.tmpdir(), 'nnw-test-themes'))
    const renderer = new ArticleRenderer(tm)

    const article: ArticleRecord = {
      articleId: 'art_1',
      accountId: 'acc_1',
      feedId: 'feed_1',
      uniqueId: 'u_1',
      title: 'The Verge â€™ Test',
      contentHtml:
        '<p>Hello â€œWorldâ€</p><script>location.href="https://evil.test"</script><p data-sanitized-class="footnote">Note</p>',
      contentText: null,
      markdown: null,
      url: 'https://www.theverge.com/2026/11/test',
      externalUrl: 'https://example.org/ext',
      summary: 'Summary',
      imageUrl: 'https://cdn.example.org/lead.jpg',
      bannerImageUrl: null,
      thumbnailUrl: null,
      datePublished: Date.UTC(2026, 10, 28, 8, 0, 0),
      dateModified: null,
      dateArrived: Date.UTC(2026, 10, 28, 8, 5, 0),
      read: false,
      starred: true,
      authors: [{ name: 'Jane Doe', url: 'https://example.org/jane' }],
      attachments: [
        {
          url: 'https://cdn.example.org/podcast.mp3',
          mimeType: 'audio/mpeg',
          title: 'Episode 1',
          durationInSeconds: 185,
          sizeInBytes: 2_500_000,
          medium: 'audio'
        }
      ],
      feedName: 'The Verge',
      feedUrl: 'https://www.theverge.com/rss/index.xml',
      feedHomePageUrl: 'https://www.theverge.com/'
    }

    const out = renderer.renderArticle(article, {
      themeName: 'Sepia',
      articleTextSize: 'large',
      palette: 'light',
      systemIsDark: false,
      locale: 'en',
      javascriptEnabled: true,
      avatarSrc: '',
      accountType: 'freshRSS'
    })

    // Redirect script stripped
    expect(out.html).not.toContain('location.href="https://evil.test"')
    // Verge mojibake cleaned
    expect(out.html).toContain('“World')
    // FreshRSS class restored
    expect(out.html).toContain('class="footnote"')
    // Primary media (lead image + audio player) rendered
    expect(out.html).toContain('nnw-primary-media')
    expect(out.html).toContain('<audio controls')
    expect(out.html).toContain('Episode 1 · 3:05')
    // Author byline & external link rendered
    expect(out.html).toContain('Jane Doe')
    expect(out.html).toContain('example.org/ext')
  })
})
