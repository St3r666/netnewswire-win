import fs from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import { generateOpml, parseOpml } from '../src/main/parser/opml'

describe('OPML Importer & Exporter', () => {
  it('parses official NetNewsWire DefaultFeeds.opml', () => {
    const opmlPath = path.resolve(__dirname, '../resources/DefaultFeeds.opml')
    const xml = fs.readFileSync(opmlPath, 'utf-8')
    const parsed = parseOpml(xml)
    expect(parsed.topLevelFeeds.length).toBeGreaterThanOrEqual(10)
    expect(parsed.topLevelFeeds.some((f) => f.title === 'Daring Fireball')).toBe(true)
    expect(parsed.topLevelFeeds.some((f) => f.title === 'NetNewsWire Blog')).toBe(true)
  })

  it('roundtrips folders and top-level feeds with XML escaping', () => {
    const exported = generateOpml({
      title: 'My Feeds & News',
      topLevelFeeds: [{ title: 'Top "1" Feed', xmlUrl: 'https://a.test/rss', htmlUrl: 'https://a.test/' }],
      folders: [
        {
          name: 'Tech & Design',
          feeds: [
            { title: 'Feed A <1>', xmlUrl: 'https://b.test/feed.json', htmlUrl: 'https://b.test/' },
            { title: 'Feed B', xmlUrl: 'https://c.test/atom.xml' }
          ]
        }
      ]
    })

    const reparsed = parseOpml(exported)
    expect(reparsed.title).toBe('My Feeds & News')
    expect(reparsed.topLevelFeeds).toHaveLength(1)
    expect(reparsed.topLevelFeeds[0].title).toBe('Top "1" Feed')
    expect(reparsed.folders).toHaveLength(1)
    expect(reparsed.folders[0].name).toBe('Tech & Design')
    expect(reparsed.folders[0].feeds).toHaveLength(2)
    expect(reparsed.folders[0].feeds[0].title).toBe('Feed A <1>')
  })
})
