import { describe, expect, it } from 'vitest'
import { parseFeed } from '../src/main/parser/feed-parser'

describe('FeedParser (RSS, Atom, JSON Feed, RSS-in-JSON)', () => {
  it('parses RSS 2.0 with content:encoded, dc:creator, media:thumbnail, and audio enclosure', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:media="http://search.yahoo.com/mrss/" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
      <channel>
        <title>Test Tech Blog</title>
        <link>https://example.com/</link>
        <item>
          <guid>post-1</guid>
          <title>Hello RSS 2.0</title>
          <link>https://example.com/posts/1</link>
          <dc:creator>Brent Simmons</dc:creator>
          <pubDate>Sat, 28 Nov 2026 08:00:00 GMT</pubDate>
          <description>Short summary</description>
          <content:encoded><![CDATA[<p>Full <strong>HTML</strong> body</p>]]></content:encoded>
          <media:thumbnail url="https://example.com/thumb.jpg" />
          <enclosure url="https://example.com/ep1.mp3" length="1234567" type="audio/mpeg" />
          <itunes:duration>01:02:03</itunes:duration>
        </item>
      </channel>
    </rss>`

    const feed = parseFeed(xml, 'https://example.com/rss.xml')
    expect(feed.type).toBe('rss')
    expect(feed.title).toBe('Test Tech Blog')
    expect(feed.homePageUrl).toBe('https://example.com/')
    expect(feed.items).toHaveLength(1)
    expect(feed.items[0].uniqueId).toBe('post-1')
    expect(feed.items[0].contentHtml).toContain('<strong>HTML</strong>')
    expect(feed.items[0].authors[0]?.name).toBe('Brent Simmons')
    expect(feed.items[0].thumbnailUrl).toBe('https://example.com/thumb.jpg')
    expect(feed.items[0].attachments[0]).toMatchObject({
      url: 'https://example.com/ep1.mp3',
      medium: 'audio',
      durationInSeconds: 3723
    })
  })

  it('parses Atom 1.0 with alternate & related links', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
    <feed xmlns="http://www.w3.org/2005/Atom">
      <title>Julia Evans</title>
      <link rel="alternate" href="https://jvns.ca/" />
      <entry>
        <id>tag:jvns.ca,2026:post-42</id>
        <title>Debugging SQLite</title>
        <link rel="alternate" href="https://jvns.ca/blog/sqlite/" />
        <link rel="related" href="https://sqlite.org/" />
        <updated>2026-11-28T07:00:00Z</updated>
        <author><name>Julia Evans</name><uri>https://jvns.ca/</uri></author>
        <content type="html">&lt;p&gt;Great notes&lt;/p&gt;</content>
      </entry>
    </feed>`

    const feed = parseFeed(xml, 'https://jvns.ca/atom.xml')
    expect(feed.type).toBe('atom')
    expect(feed.items[0].url).toBe('https://jvns.ca/blog/sqlite/')
    expect(feed.items[0].externalUrl).toBe('https://sqlite.org/')
    expect(feed.items[0].authors[0]?.name).toBe('Julia Evans')
  })

  it('parses JSON Feed 1.1', () => {
    const json = JSON.stringify({
      version: 'https://jsonfeed.org/version/1.1',
      title: 'Daring Fireball',
      home_page_url: 'https://daringfireball.net/',
      icon: 'https://daringfireball.net/graphics/apple-touch-icon.png',
      items: [
        {
          id: 'df-100',
          url: 'https://daringfireball.net/linked/100',
          external_url: 'https://apple.com/',
          title: 'Linked Item',
          content_html: '<p>Commentary</p>',
          date_published: '2026-11-28T06:00:00Z',
          authors: [{ name: 'John Gruber', url: 'https://daringfireball.net/' }]
        }
      ]
    })

    const feed = parseFeed(json, 'https://daringfireball.net/feeds/json')
    expect(feed.type).toBe('jsonFeed')
    expect(feed.iconUrl).toBe('https://daringfireball.net/graphics/apple-touch-icon.png')
    expect(feed.items[0].externalUrl).toBe('https://apple.com/')
    expect(feed.items[0].authors[0]?.name).toBe('John Gruber')
  })

  it('parses RSS-in-JSON format', () => {
    const json = JSON.stringify({
      rss: {
        channel: {
          title: 'Scripting News',
          link: 'http://scripting.com/',
          item: [
            {
              title: 'Note',
              link: 'http://scripting.com/1',
              description: '<p>RSS in JSON works</p>',
              pubDate: 'Sat, 28 Nov 2026 05:00:00 GMT',
              guid: 'sn-1'
            }
          ]
        }
      }
    })
    const feed = parseFeed(json, 'http://scripting.com/rss.json')
    expect(feed.type).toBe('rssInJson')
    expect(feed.items).toHaveLength(1)
    expect(feed.items[0].uniqueId).toBe('sn-1')
  })
})
