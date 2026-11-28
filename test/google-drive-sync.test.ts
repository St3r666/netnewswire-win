import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  cleanUpGoogleDriveStorage,
  mergeStatuses,
  parseGoogleCredentialsJson,
  scanGoogleDriveStats,
  syncGoogleDriveAccount
} from '../src/main/sync/google-drive'
import type { AccountRecord } from '../src/shared/types'

describe('Google Drive Sync (replaces iCloud CloudKit)', () => {
  const tempDirs: string[] = []

  afterEach(() => {
    for (const d of tempDirs) {
      fs.rmSync(d, { recursive: true, force: true })
    }
    tempDirs.length = 0
  })

  it('parses Google Cloud Desktop credentials.json', () => {
    const parsed = parseGoogleCredentialsJson(
      JSON.stringify({
        installed: {
          client_id: '12345.apps.googleusercontent.com',
          client_secret: 'secret-xyz'
        }
      })
    )
    expect(parsed.clientId).toBe('12345.apps.googleusercontent.com')
    expect(parsed.clientSecret).toBe('secret-xyz')
  })

  it('merges read & starred statuses independently with LWW timestamps', () => {
    const merged = mergeStatuses(
      {
        a1: { read: true, starred: false, readUpdatedAt: 200, starredUpdatedAt: 100 }
      },
      {
        a1: { read: false, starred: true, readUpdatedAt: 100, starredUpdatedAt: 250 }
      },
      []
    )
    expect(merged.a1.read).toBe(true)
    expect(merged.a1.starred).toBe(true)
  })

  it('syncs subscriptions, statuses, scans stats, and cleans up orphaned records in localFolder mode', async () => {
    const syncDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nnw-gdrive-'))
    tempDirs.push(syncDir)

    const account: AccountRecord = {
      id: 'acc_gd',
      name: 'Google Drive',
      type: 'googleDrive',
      isActive: true,
      createdAt: Date.now(),
      credentials: {
        googleDrive: {
          mode: 'localFolder',
          localSyncFolderPath: syncDir
        }
      }
    }

    // Device A syncs a feed + 2 article statuses
    const resA = await syncGoogleDriveAccount({
      account,
      folders: [{ id: 'f1', accountId: 'acc_gd', name: 'News', sortOrder: 0 }],
      feeds: [
        {
          id: 'feed1',
          accountId: 'acc_gd',
          folderId: 'f1',
          url: 'https://daringfireball.net/feeds/json',
          title: 'Daring Fireball',
          alwaysShowReaderView: false,
          notifyNewArticles: false,
          sortOrder: 0
        }
      ],
      statuses: [
        { articleId: 'art_live', read: true, starred: false, readUpdatedAt: 500, starredUpdatedAt: 0 },
        { articleId: 'art_orphan', read: true, starred: false, readUpdatedAt: 400, starredUpdatedAt: 0 }
      ],
      pendingChanges: [{ articleId: 'art_live', read: true, readUpdatedAt: 500 }],
      starredArticles: []
    })

    expect(resA.feeds).toHaveLength(1)
    expect(resA.folders).toHaveLength(1)

    // Device B (fresh PC with empty local DB) syncs from same Google Drive folder and receives everything
    const resB = await syncGoogleDriveAccount({
      account,
      folders: [],
      feeds: [],
      statuses: [],
      pendingChanges: [],
      starredArticles: []
    })
    expect(resB.folders[0]?.name).toBe('News')
    expect(resB.feeds[0]?.url).toBe('https://daringfireball.net/feeds/json')
    expect(resB.statusUpdates?.find((s) => s.articleId === 'art_live')?.read).toBe(true)

    // Scan stats detects orphaned status + change file
    const statsBefore = await scanGoogleDriveStats(
      account.id,
      account.name,
      account.credentials!.googleDrive!,
      new Set(['art_live'])
    )
    expect(statsBefore.connected).toBe(true)
    expect(statsBefore.orphanedStatusCount).toBe(1)
    expect(statsBefore.changeFilesCount).toBe(1)

    // Clean up prunes orphaned status and compacts change logs
    const statsAfter = await cleanUpGoogleDriveStorage(
      account.id,
      account.name,
      account.credentials!.googleDrive!,
      new Set(['art_live'])
    )
    expect(statsAfter.orphanedStatusCount).toBe(0)
    expect(statsAfter.changeFilesCount).toBe(0)
    expect(statsAfter.syncedStatusCount).toBe(1)
  })
})
