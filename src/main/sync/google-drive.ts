import crypto from 'crypto'
import fs from 'fs'
import http from 'http'
import os from 'os'
import path from 'path'
import type { GoogleDriveSyncConfig, GoogleDriveSyncStats } from '@shared/types'
import type { LocalSyncContext, RemoteSubscriptionSyncResult, SyncStatusChange } from './types'

const GDRIVE_API_BASE = 'https://www.googleapis.com/drive/v3'
const GDRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3'
const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth'
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'
const GOOGLE_USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v2/userinfo'
const SYNC_FOLDER_NAME = 'NetNewsWireSync'

export interface GDriveSubscriptionEntry {
  url: string
  title: string
  editedName?: string | null
  homePageUrl?: string | null
  folderName?: string | null
  alwaysShowReaderView?: boolean
  notifyNewArticles?: boolean
  deleted?: boolean
  updatedAt: number
}

export interface GDriveFolderEntry {
  name: string
  deleted?: boolean
  updatedAt: number
}

export interface GDriveSubscriptionsFile {
  schemaVersion: number
  updatedAt: number
  deviceId: string
  folders: Record<string, GDriveFolderEntry>
  feeds: Record<string, GDriveSubscriptionEntry>
}

export interface GDriveStatusEntry {
  read: boolean
  starred: boolean
  readUpdatedAt: number
  starredUpdatedAt: number
  starredSnapshot?: SyncStatusChange['starredSnapshot']
}

export interface GDriveStatusesFile {
  schemaVersion: number
  updatedAt: number
  statuses: Record<string, GDriveStatusEntry>
}

export interface GDriveChangeLogFile {
  schemaVersion: number
  createdAt: number
  deviceId: string
  changes: SyncStatusChange[]
}

function getDeviceId(): string {
  return crypto
    .createHash('sha256')
    .update(`${os.hostname()}-${os.userInfo().username}`)
    .digest('hex')
    .slice(0, 12)
}

function base64UrlEncode(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function parseGoogleCredentialsJson(jsonText: string): { clientId: string; clientSecret?: string } {
  const parsed = JSON.parse(jsonText) as Record<string, unknown>
  const block = (parsed.installed ?? parsed.web ?? parsed) as Record<string, unknown>
  const clientId = typeof block.client_id === 'string' ? block.client_id.trim() : ''
  const clientSecret = typeof block.client_secret === 'string' ? block.client_secret.trim() : undefined
  if (!clientId) {
    throw new Error('Invalid Google credentials.json: missing client_id')
  }
  return { clientId, clientSecret }
}

/**
 * Pure LWW merge for subscriptions & statuses — independently unit-tested!
 */
export function mergeSubscriptions(
  local: GDriveSubscriptionsFile,
  remote: GDriveSubscriptionsFile | null
): GDriveSubscriptionsFile {
  if (!remote) return local
  const mergedFolders: Record<string, GDriveFolderEntry> = { ...remote.folders }
  for (const [key, lEntry] of Object.entries(local.folders)) {
    const rEntry = mergedFolders[key]
    if (!rEntry || lEntry.updatedAt >= rEntry.updatedAt) {
      mergedFolders[key] = lEntry
    }
  }
  const mergedFeeds: Record<string, GDriveSubscriptionEntry> = { ...remote.feeds }
  for (const [url, lFeed] of Object.entries(local.feeds)) {
    const rFeed = mergedFeeds[url]
    if (!rFeed || lFeed.updatedAt >= rFeed.updatedAt) {
      mergedFeeds[url] = lFeed
    }
  }
  return {
    schemaVersion: 1,
    updatedAt: Math.max(local.updatedAt, remote.updatedAt, Date.now()),
    deviceId: local.deviceId,
    folders: mergedFolders,
    feeds: mergedFeeds
  }
}

export function mergeStatuses(
  localMap: Record<string, GDriveStatusEntry>,
  remoteMap: Record<string, GDriveStatusEntry>,
  changeLogs: GDriveChangeLogFile[]
): Record<string, GDriveStatusEntry> {
  const result: Record<string, GDriveStatusEntry> = {}

  const applyOne = (articleId: string, incoming: Partial<GDriveStatusEntry>) => {
    const cur = result[articleId] ?? {
      read: false,
      starred: false,
      readUpdatedAt: 0,
      starredUpdatedAt: 0
    }
    if (
      typeof incoming.read === 'boolean' &&
      (incoming.readUpdatedAt ?? 0) >= cur.readUpdatedAt
    ) {
      cur.read = incoming.read
      cur.readUpdatedAt = incoming.readUpdatedAt ?? cur.readUpdatedAt
    }
    if (
      typeof incoming.starred === 'boolean' &&
      (incoming.starredUpdatedAt ?? 0) >= cur.starredUpdatedAt
    ) {
      cur.starred = incoming.starred
      cur.starredUpdatedAt = incoming.starredUpdatedAt ?? cur.starredUpdatedAt
    }
    if (incoming.starredSnapshot && cur.starred) {
      cur.starredSnapshot = incoming.starredSnapshot
    } else if (!cur.starred) {
      delete cur.starredSnapshot
    }
    result[articleId] = cur
  }

  for (const [id, entry] of Object.entries(remoteMap)) {
    applyOne(id, entry)
  }
  for (const [id, entry] of Object.entries(localMap)) {
    applyOne(id, entry)
  }
  for (const log of changeLogs) {
    for (const ch of log.changes) {
      applyOne(ch.articleId, {
        read: ch.read,
        starred: ch.starred,
        readUpdatedAt: ch.readUpdatedAt ?? log.createdAt,
        starredUpdatedAt: ch.starredUpdatedAt ?? log.createdAt,
        starredSnapshot: ch.starredSnapshot
      })
    }
  }
  return result
}

/**
 * Interactive OAuth 2.0 PKCE authorization using a local loopback server on 127.0.0.1.
 */
export async function authorizeGoogleDriveOAuth(
  config: GoogleDriveSyncConfig,
  openExternalUrl: (url: string) => Promise<void>
): Promise<GoogleDriveSyncConfig> {
  const clientId = config.clientId?.trim()
  if (!clientId) {
    throw new Error('Google OAuth Client ID is required before signing in.')
  }

  const codeVerifier = base64UrlEncode(crypto.randomBytes(32))
  const codeChallenge = base64UrlEncode(crypto.createHash('sha256').update(codeVerifier).digest())
  const state = base64UrlEncode(crypto.randomBytes(16))

  const scopes = [
    'https://www.googleapis.com/auth/drive.appdata',
    'https://www.googleapis.com/auth/drive.file',
    'https://www.googleapis.com/auth/userinfo.email'
  ].join(' ')

  return await new Promise<GoogleDriveSyncConfig>((resolve, reject) => {
    const server = http.createServer()
    let settled = false

    const cleanup = () => {
      try {
        server.close()
      } catch {
        // ignore
      }
    }

    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true
        cleanup()
        reject(new Error('Google sign-in timed out after 3 minutes.'))
      }
    }, 180_000)

    server.on('request', async (req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1')
        if (reqUrl.pathname !== '/oauth2/callback') {
          res.writeHead(404)
          res.end('Not Found')
          return
        }

        const error = reqUrl.searchParams.get('error')
        const returnedState = reqUrl.searchParams.get('state')
        const code = reqUrl.searchParams.get('code')

        if (error || !code || returnedState !== state) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' })
          res.end('<h2>NetNewsWire Google Drive Authorization Failed</h2><p>You may close this window.</p>')
          if (!settled) {
            settled = true
            clearTimeout(timeout)
            cleanup()
            reject(new Error(`Google OAuth error: ${error || 'Invalid state or missing code'}`))
          }
          return
        }

        const addr = server.address()
        const port = typeof addr === 'object' && addr ? addr.port : 0
        const redirectUri = `http://127.0.0.1:${port}/oauth2/callback`

        const tokenBody = new URLSearchParams({
          client_id: clientId,
          code,
          code_verifier: codeVerifier,
          grant_type: 'authorization_code',
          redirect_uri: redirectUri
        })
        if (config.clientSecret?.trim()) {
          tokenBody.set('client_secret', config.clientSecret.trim())
        }

        const tokenResp = await fetch(GOOGLE_TOKEN_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: tokenBody.toString()
        })

        if (!tokenResp.ok) {
          const text = await tokenResp.text()
          throw new Error(`Token exchange failed (${tokenResp.status}): ${text}`)
        }

        const tokenJson = (await tokenResp.json()) as {
          access_token: string
          refresh_token?: string
          expires_in?: number
        }

        let userEmail = config.userEmail
        try {
          const userResp = await fetch(GOOGLE_USERINFO_ENDPOINT, {
            headers: { Authorization: `Bearer ${tokenJson.access_token}` }
          })
          if (userResp.ok) {
            const u = (await userResp.json()) as { email?: string }
            if (u.email) userEmail = u.email
          }
        } catch {
          // non-fatal
        }

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(
          '<!doctype html><html><body style="font-family:Segoe UI,sans-serif;text-align:center;padding:48px;"><h2>NetNewsWire Connected to Google Drive</h2><p>Authorization succeeded. You can close this browser tab and return to NetNewsWire.</p></body></html>'
        )

        if (!settled) {
          settled = true
          clearTimeout(timeout)
          cleanup()
          resolve({
            ...config,
            mode: 'oauth',
            accessToken: tokenJson.access_token,
            refreshToken: tokenJson.refresh_token || config.refreshToken,
            tokenExpiry: Date.now() + (tokenJson.expires_in ?? 3600) * 1000,
            userEmail
          })
        }
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain' })
        res.end('Authorization error')
        if (!settled) {
          settled = true
          clearTimeout(timeout)
          cleanup()
          reject(err)
        }
      }
    })

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      const redirectUri = `http://127.0.0.1:${port}/oauth2/callback`

      const authUrl = new URL(GOOGLE_AUTH_ENDPOINT)
      authUrl.searchParams.set('client_id', clientId)
      authUrl.searchParams.set('redirect_uri', redirectUri)
      authUrl.searchParams.set('response_type', 'code')
      authUrl.searchParams.set('scope', scopes)
      authUrl.searchParams.set('access_type', 'offline')
      authUrl.searchParams.set('prompt', 'consent')
      authUrl.searchParams.set('code_challenge', codeChallenge)
      authUrl.searchParams.set('code_challenge_method', 'S256')
      authUrl.searchParams.set('state', state)

      openExternalUrl(authUrl.toString()).catch((err) => {
        if (!settled) {
          settled = true
          clearTimeout(timeout)
          cleanup()
          reject(err)
        }
      })
    })
  })
}

async function ensureFreshAccessToken(config: GoogleDriveSyncConfig): Promise<GoogleDriveSyncConfig> {
  if (!config.accessToken && !config.refreshToken) {
    throw new Error('Google Drive account is not signed in. Please authorize in Preferences → Accounts.')
  }
  if (config.accessToken && config.tokenExpiry && Date.now() < config.tokenExpiry - 60_000) {
    return config
  }
  if (!config.refreshToken || !config.clientId) {
    return config
  }

  const body = new URLSearchParams({
    client_id: config.clientId,
    refresh_token: config.refreshToken,
    grant_type: 'refresh_token'
  })
  if (config.clientSecret) {
    body.set('client_secret', config.clientSecret)
  }

  const resp = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  })
  if (!resp.ok) {
    throw new Error(`Google OAuth token refresh failed (${resp.status})`)
  }
  const json = (await resp.json()) as { access_token: string; expires_in?: number }
  return {
    ...config,
    accessToken: json.access_token,
    tokenExpiry: Date.now() + (json.expires_in ?? 3600) * 1000
  }
}

interface DriveFileMeta {
  id: string
  name: string
  size?: string
  modifiedTime?: string
}

class GoogleDriveApiStorage {
  private config: GoogleDriveSyncConfig

  constructor(config: GoogleDriveSyncConfig) {
    this.config = config
  }

  getConfig(): GoogleDriveSyncConfig {
    return this.config
  }

  private async headers(): Promise<Record<string, string>> {
    this.config = await ensureFreshAccessToken(this.config)
    return { Authorization: `Bearer ${this.config.accessToken}` }
  }

  private getSpace(): string {
    return this.config.useAppDataFolder !== false ? 'appDataFolder' : 'drive'
  }

  private async ensureParentFolderId(): Promise<string> {
    if (this.config.useAppDataFolder !== false) {
      return 'appDataFolder'
    }
    if (this.config.driveFolderId) {
      return this.config.driveFolderId
    }
    const h = await this.headers()
    const q = encodeURIComponent(
      `name='${SYNC_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
    )
    const search = await fetch(`${GDRIVE_API_BASE}/files?spaces=drive&fields=files(id,name)&q=${q}`, {
      headers: h
    })
    if (!search.ok) throw new Error(`Google Drive folder lookup failed (${search.status})`)
    const data = (await search.json()) as { files?: DriveFileMeta[] }
    if (data.files && data.files.length > 0) {
      this.config.driveFolderId = data.files[0].id
      return data.files[0].id
    }

    const create = await fetch(`${GDRIVE_API_BASE}/files?fields=id`, {
      method: 'POST',
      headers: { ...h, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: SYNC_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder'
      })
    })
    if (!create.ok) throw new Error(`Failed to create ${SYNC_FOLDER_NAME} folder (${create.status})`)
    const created = (await create.json()) as { id: string }
    this.config.driveFolderId = created.id
    return created.id
  }

  async listFiles(): Promise<DriveFileMeta[]> {
    const parentId = await this.ensureParentFolderId()
    const h = await this.headers()
    const q = encodeURIComponent(`'${parentId}' in parents and trashed=false`)
    const resp = await fetch(
      `${GDRIVE_API_BASE}/files?spaces=${this.getSpace()}&pageSize=1000&fields=files(id,name,size,modifiedTime)&q=${q}`,
      { headers: h }
    )
    if (!resp.ok) throw new Error(`Google Drive listFiles failed (${resp.status})`)
    const json = (await resp.json()) as { files?: DriveFileMeta[] }
    return json.files ?? []
  }

  async readJson<T>(fileId: string): Promise<T | null> {
    const h = await this.headers()
    const resp = await fetch(`${GDRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`, {
      headers: h
    })
    if (resp.status === 404) return null
    if (!resp.ok) throw new Error(`Google Drive readJson failed (${resp.status})`)
    return (await resp.json()) as T
  }

  async writeJson(name: string, payload: unknown, existingFileId?: string): Promise<string> {
    const parentId = await this.ensureParentFolderId()
    const h = await this.headers()
    const jsonString = JSON.stringify(payload)

    if (existingFileId) {
      const resp = await fetch(
        `${GDRIVE_UPLOAD_BASE}/files/${encodeURIComponent(existingFileId)}?uploadType=media`,
        {
          method: 'PATCH',
          headers: { ...h, 'Content-Type': 'application/json; charset=UTF-8' },
          body: jsonString
        }
      )
      if (!resp.ok) throw new Error(`Google Drive update ${name} failed (${resp.status})`)
      return existingFileId
    }

    const boundary = 'nnw_boundary_' + crypto.randomBytes(8).toString('hex')
    const metadata = JSON.stringify({
      name,
      parents: [parentId],
      mimeType: 'application/json'
    })
    const multipart =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${jsonString}\r\n` +
      `--${boundary}--`

    const resp = await fetch(`${GDRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id`, {
      method: 'POST',
      headers: { ...h, 'Content-Type': `multipart/related; boundary=${boundary}` },
      body: multipart
    })
    if (!resp.ok) throw new Error(`Google Drive create ${name} failed (${resp.status})`)
    const created = (await resp.json()) as { id: string }
    return created.id
  }

  async deleteFile(fileId: string): Promise<void> {
    const h = await this.headers()
    const resp = await fetch(`${GDRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
      headers: h
    })
    if (!resp.ok && resp.status !== 404) {
      throw new Error(`Google Drive deleteFile failed (${resp.status})`)
    }
  }
}

class LocalFolderSyncStorage {
  private dir: string
  private changesDir: string

  constructor(folderPath: string) {
    this.dir = folderPath
    this.changesDir = path.join(folderPath, 'changes')
    fs.mkdirSync(this.changesDir, { recursive: true })
  }

  private atomicWrite(filePath: string, data: unknown): void {
    const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8')
    fs.renameSync(tmp, filePath)
  }

  readJson<T>(fileName: string): T | null {
    const full = path.join(this.dir, fileName)
    if (!fs.existsSync(full)) return null
    try {
      return JSON.parse(fs.readFileSync(full, 'utf-8')) as T
    } catch {
      return null
    }
  }

  writeJson(fileName: string, payload: unknown): void {
    this.atomicWrite(path.join(this.dir, fileName), payload)
  }

  listChangeFiles(): Array<{ name: string; fullPath: string; size: number }> {
    if (!fs.existsSync(this.changesDir)) return []
    return fs
      .readdirSync(this.changesDir)
      .filter((f) => f.endsWith('.json'))
      .map((name) => {
        const fullPath = path.join(this.changesDir, name)
        const stat = fs.statSync(fullPath)
        return { name, fullPath, size: stat.size }
      })
  }

  writeChangeFile(name: string, payload: GDriveChangeLogFile): void {
    this.atomicWrite(path.join(this.changesDir, name), payload)
  }

  deleteChangeFile(name: string): void {
    const full = path.join(this.changesDir, name)
    if (fs.existsSync(full)) fs.unlinkSync(full)
  }

  fileSize(fileName: string): number {
    const full = path.join(this.dir, fileName)
    return fs.existsSync(full) ? fs.statSync(full).size : 0
  }
}

function buildLocalSyncPayloads(ctx: LocalSyncContext): {
  localSubs: GDriveSubscriptionsFile
  localStatuses: Record<string, GDriveStatusEntry>
} {
  const now = Date.now()
  const folderById = new Map(ctx.folders.map((f) => [f.id, f]))
  const folders: Record<string, GDriveFolderEntry> = {}
  for (const f of ctx.folders) {
    folders[f.name] = { name: f.name, deleted: false, updatedAt: now }
  }
  const feeds: Record<string, GDriveSubscriptionEntry> = {}
  for (const feed of ctx.feeds) {
    feeds[feed.url] = {
      url: feed.url,
      title: feed.title,
      editedName: feed.editedName ?? null,
      homePageUrl: feed.homePageUrl ?? null,
      folderName: feed.folderId ? folderById.get(feed.folderId)?.name ?? null : null,
      alwaysShowReaderView: feed.alwaysShowReaderView,
      notifyNewArticles: feed.notifyNewArticles,
      deleted: false,
      updatedAt: feed.lastRefreshAt ?? now
    }
  }

  const starredById = new Map(ctx.starredArticles.map((a) => [a.articleId, a]))
  const localStatuses: Record<string, GDriveStatusEntry> = {}
  for (const st of ctx.statuses) {
    const starredArt = st.starred ? starredById.get(st.articleId) : undefined
    localStatuses[st.articleId] = {
      read: st.read,
      starred: st.starred,
      readUpdatedAt: st.readUpdatedAt,
      starredUpdatedAt: st.starredUpdatedAt,
      starredSnapshot: starredArt
        ? {
            feedUrl: starredArt.feedUrl || '',
            uniqueId: starredArt.uniqueId,
            title: starredArt.title,
            url: starredArt.url,
            externalUrl: starredArt.externalUrl,
            contentHtml: starredArt.contentHtml,
            contentText: starredArt.contentText,
            summary: starredArt.summary,
            datePublished: starredArt.datePublished
          }
        : undefined
    }
  }

  return {
    localSubs: {
      schemaVersion: 1,
      updatedAt: now,
      deviceId: getDeviceId(),
      folders,
      feeds
    },
    localStatuses
  }
}

export async function syncGoogleDriveAccount(
  ctx: LocalSyncContext
): Promise<RemoteSubscriptionSyncResult> {
  const gdConfig = ctx.account.credentials?.googleDrive
  if (!gdConfig) {
    throw new Error('Google Drive sync is not configured for this account.')
  }

  const { localSubs, localStatuses } = buildLocalSyncPayloads(ctx)
  const deviceId = getDeviceId()

  if (gdConfig.mode === 'localFolder') {
    if (!gdConfig.localSyncFolderPath?.trim()) {
      throw new Error('Google Drive local sync folder path is empty.')
    }
    const store = new LocalFolderSyncStorage(gdConfig.localSyncFolderPath)
    const remoteSubs = store.readJson<GDriveSubscriptionsFile>('subscriptions.json')
    const remoteStatusesFile = store.readJson<GDriveStatusesFile>('statuses.json')
    const changeFiles = store.listChangeFiles()
    const changeLogs: GDriveChangeLogFile[] = []

    for (const cf of changeFiles) {
      try {
        changeLogs.push(JSON.parse(fs.readFileSync(cf.fullPath, 'utf-8')) as GDriveChangeLogFile)
      } catch {
        // skip corrupted change file
      }
    }

    if (ctx.pendingChanges.length > 0) {
      const pendingLog: GDriveChangeLogFile = {
        schemaVersion: 1,
        createdAt: Date.now(),
        deviceId,
        changes: ctx.pendingChanges
      }
      changeLogs.push(pendingLog)
      store.writeChangeFile(`change-${Date.now()}-${deviceId}.json`, pendingLog)
    }

    const mergedSubs = mergeSubscriptions(localSubs, remoteSubs)
    const mergedStatusMap = mergeStatuses(localStatuses, remoteStatusesFile?.statuses ?? {}, changeLogs)

    store.writeJson('subscriptions.json', mergedSubs)
    store.writeJson('statuses.json', {
      schemaVersion: 1,
      updatedAt: Date.now(),
      statuses: mergedStatusMap
    } satisfies GDriveStatusesFile)

    // Compact change files older than 5 minutes once folded into statuses.json
    const cutoff = Date.now() - 5 * 60_000
    for (const cf of changeFiles) {
      const tsMatch = /^change-(\d+)-/.exec(cf.name)
      if (tsMatch && parseInt(tsMatch[1], 10) < cutoff) {
        store.deleteChangeFile(cf.name)
      }
    }

    return toSyncResult(mergedSubs, mergedStatusMap, {
      ...ctx.account.credentials,
      googleDrive: { ...gdConfig, lastSyncedAt: Date.now() }
    })
  }

  // OAuth 2.0 Google Drive API v3 mode
  const api = new GoogleDriveApiStorage(gdConfig)
  const files = await api.listFiles()
  const subsMeta = files.find((f) => f.name === 'subscriptions.json')
  const statusesMeta = files.find((f) => f.name === 'statuses.json')
  const changeMetas = files.filter((f) => f.name.startsWith('change-') && f.name.endsWith('.json'))

  const remoteSubs = subsMeta ? await api.readJson<GDriveSubscriptionsFile>(subsMeta.id) : null
  const remoteStatuses = statusesMeta ? await api.readJson<GDriveStatusesFile>(statusesMeta.id) : null
  const changeLogs: GDriveChangeLogFile[] = []
  for (const cm of changeMetas) {
    const parsed = await api.readJson<GDriveChangeLogFile>(cm.id)
    if (parsed) changeLogs.push(parsed)
  }

  if (ctx.pendingChanges.length > 0) {
    const pendingLog: GDriveChangeLogFile = {
      schemaVersion: 1,
      createdAt: Date.now(),
      deviceId,
      changes: ctx.pendingChanges
    }
    changeLogs.push(pendingLog)
    await api.writeJson(`change-${Date.now()}-${deviceId}.json`, pendingLog)
  }

  const mergedSubs = mergeSubscriptions(localSubs, remoteSubs)
  const mergedStatusMap = mergeStatuses(localStatuses, remoteStatuses?.statuses ?? {}, changeLogs)

  await api.writeJson('subscriptions.json', mergedSubs, subsMeta?.id)
  await api.writeJson(
    'statuses.json',
    {
      schemaVersion: 1,
      updatedAt: Date.now(),
      statuses: mergedStatusMap
    } satisfies GDriveStatusesFile,
    statusesMeta?.id
  )

  return toSyncResult(mergedSubs, mergedStatusMap, {
    ...ctx.account.credentials,
    googleDrive: { ...api.getConfig(), lastSyncedAt: Date.now() }
  })
}

function toSyncResult(
  subs: GDriveSubscriptionsFile,
  statuses: Record<string, GDriveStatusEntry>,
  updatedCredentials: NonNullable<LocalSyncContext['account']['credentials']>
): RemoteSubscriptionSyncResult {
  const folders = Object.values(subs.folders)
    .filter((f) => !f.deleted)
    .map((f) => ({ name: f.name }))

  const feeds = Object.values(subs.feeds)
    .filter((f) => !f.deleted)
    .map((f) => ({
      url: f.url,
      title: f.title,
      editedName: f.editedName ?? null,
      homePageUrl: f.homePageUrl ?? null,
      folderName: f.folderName ?? null,
      alwaysShowReaderView: Boolean(f.alwaysShowReaderView),
      notifyNewArticles: Boolean(f.notifyNewArticles)
    }))

  const statusUpdates = Object.entries(statuses).map(([articleId, st]) => ({
    articleId,
    read: st.read,
    starred: st.starred,
    readUpdatedAt: st.readUpdatedAt,
    starredUpdatedAt: st.starredUpdatedAt
  }))

  return { folders, feeds, statusUpdates, updatedCredentials }
}

export async function scanGoogleDriveStats(
  accountId: string,
  accountName: string,
  config: GoogleDriveSyncConfig,
  knownArticleIds: Set<string>
): Promise<GoogleDriveSyncStats> {
  if (config.mode === 'localFolder') {
    const folderPath = config.localSyncFolderPath || ''
    if (!folderPath || !fs.existsSync(folderPath)) {
      return {
        accountId,
        accountName,
        mode: 'localFolder',
        connected: false,
        localFolderPath: folderPath,
        subscriptionsFileBytes: 0,
        statusesFileBytes: 0,
        changeFilesCount: 0,
        changeFilesBytes: 0,
        totalRemoteBytes: 0,
        syncedFeedCount: 0,
        syncedFolderCount: 0,
        syncedStatusCount: 0,
        orphanedStatusCount: 0,
        staleChangeFilesCount: 0,
        lastSyncedAt: config.lastSyncedAt ?? null,
        scannedAt: Date.now()
      }
    }

    const store = new LocalFolderSyncStorage(folderPath)
    const subs = store.readJson<GDriveSubscriptionsFile>('subscriptions.json')
    const statuses = store.readJson<GDriveStatusesFile>('statuses.json')
    const changes = store.listChangeFiles()
    const subsBytes = store.fileSize('subscriptions.json')
    const statusesBytes = store.fileSize('statuses.json')
    const changeBytes = changes.reduce((sum, c) => sum + c.size, 0)
    const statusEntries = Object.entries(statuses?.statuses ?? {})
    const orphaned = statusEntries.filter(([id, s]) => !s.starred && !knownArticleIds.has(id)).length

    return {
      accountId,
      accountName,
      mode: 'localFolder',
      connected: true,
      localFolderPath: folderPath,
      subscriptionsFileBytes: subsBytes,
      statusesFileBytes: statusesBytes,
      changeFilesCount: changes.length,
      changeFilesBytes: changeBytes,
      totalRemoteBytes: subsBytes + statusesBytes + changeBytes,
      syncedFeedCount: Object.values(subs?.feeds ?? {}).filter((f) => !f.deleted).length,
      syncedFolderCount: Object.values(subs?.folders ?? {}).filter((f) => !f.deleted).length,
      syncedStatusCount: statusEntries.length,
      orphanedStatusCount: orphaned,
      staleChangeFilesCount: changes.length,
      lastSyncedAt: config.lastSyncedAt ?? null,
      scannedAt: Date.now()
    }
  }

  // OAuth API scan
  if (!config.accessToken && !config.refreshToken) {
    return {
      accountId,
      accountName,
      mode: 'oauth',
      connected: false,
      userEmail: config.userEmail,
      subscriptionsFileBytes: 0,
      statusesFileBytes: 0,
      changeFilesCount: 0,
      changeFilesBytes: 0,
      totalRemoteBytes: 0,
      syncedFeedCount: 0,
      syncedFolderCount: 0,
      syncedStatusCount: 0,
      orphanedStatusCount: 0,
      staleChangeFilesCount: 0,
      lastSyncedAt: config.lastSyncedAt ?? null,
      scannedAt: Date.now()
    }
  }

  const api = new GoogleDriveApiStorage(config)
  const files = await api.listFiles()
  const subsMeta = files.find((f) => f.name === 'subscriptions.json')
  const statusesMeta = files.find((f) => f.name === 'statuses.json')
  const changeMetas = files.filter((f) => f.name.startsWith('change-') && f.name.endsWith('.json'))

  const subs = subsMeta ? await api.readJson<GDriveSubscriptionsFile>(subsMeta.id) : null
  const statuses = statusesMeta ? await api.readJson<GDriveStatusesFile>(statusesMeta.id) : null

  const subsBytes = parseInt(subsMeta?.size ?? '0', 10) || 0
  const statusesBytes = parseInt(statusesMeta?.size ?? '0', 10) || 0
  const changeBytes = changeMetas.reduce((sum, f) => sum + (parseInt(f.size ?? '0', 10) || 0), 0)
  const statusEntries = Object.entries(statuses?.statuses ?? {})
  const orphaned = statusEntries.filter(([id, s]) => !s.starred && !knownArticleIds.has(id)).length

  return {
    accountId,
    accountName,
    mode: 'oauth',
    connected: true,
    userEmail: config.userEmail,
    subscriptionsFileBytes: subsBytes,
    statusesFileBytes: statusesBytes,
    changeFilesCount: changeMetas.length,
    changeFilesBytes: changeBytes,
    totalRemoteBytes: subsBytes + statusesBytes + changeBytes,
    syncedFeedCount: Object.values(subs?.feeds ?? {}).filter((f) => !f.deleted).length,
    syncedFolderCount: Object.values(subs?.folders ?? {}).filter((f) => !f.deleted).length,
    syncedStatusCount: statusEntries.length,
    orphanedStatusCount: orphaned,
    staleChangeFilesCount: changeMetas.length,
    lastSyncedAt: config.lastSyncedAt ?? null,
    scannedAt: Date.now()
  }
}

export async function cleanUpGoogleDriveStorage(
  accountId: string,
  accountName: string,
  config: GoogleDriveSyncConfig,
  knownArticleIds: Set<string>
): Promise<GoogleDriveSyncStats> {
  if (config.mode === 'localFolder' && config.localSyncFolderPath) {
    const store = new LocalFolderSyncStorage(config.localSyncFolderPath)
    const statuses = store.readJson<GDriveStatusesFile>('statuses.json')
    const changeFiles = store.listChangeFiles()
    const logs: GDriveChangeLogFile[] = []
    for (const cf of changeFiles) {
      try {
        logs.push(JSON.parse(fs.readFileSync(cf.fullPath, 'utf-8')) as GDriveChangeLogFile)
      } catch {
        // ignore
      }
    }
    const merged = mergeStatuses({}, statuses?.statuses ?? {}, logs)
    const pruned: Record<string, GDriveStatusEntry> = {}
    for (const [id, st] of Object.entries(merged)) {
      if (st.starred || knownArticleIds.has(id)) {
        pruned[id] = st
      }
    }
    store.writeJson('statuses.json', {
      schemaVersion: 1,
      updatedAt: Date.now(),
      statuses: pruned
    } satisfies GDriveStatusesFile)
    for (const cf of changeFiles) {
      store.deleteChangeFile(cf.name)
    }
    return await scanGoogleDriveStats(accountId, accountName, config, knownArticleIds)
  }

  const api = new GoogleDriveApiStorage(config)
  const files = await api.listFiles()
  const statusesMeta = files.find((f) => f.name === 'statuses.json')
  const changeMetas = files.filter((f) => f.name.startsWith('change-') && f.name.endsWith('.json'))
  const statuses = statusesMeta ? await api.readJson<GDriveStatusesFile>(statusesMeta.id) : null
  const logs: GDriveChangeLogFile[] = []
  for (const cm of changeMetas) {
    const parsed = await api.readJson<GDriveChangeLogFile>(cm.id)
    if (parsed) logs.push(parsed)
  }
  const merged = mergeStatuses({}, statuses?.statuses ?? {}, logs)
  const pruned: Record<string, GDriveStatusEntry> = {}
  for (const [id, st] of Object.entries(merged)) {
    if (st.starred || knownArticleIds.has(id)) {
      pruned[id] = st
    }
  }
  await api.writeJson(
    'statuses.json',
    { schemaVersion: 1, updatedAt: Date.now(), statuses: pruned } satisfies GDriveStatusesFile,
    statusesMeta?.id
  )
  for (const cm of changeMetas) {
    await api.deleteFile(cm.id)
  }
  return await scanGoogleDriveStats(accountId, accountName, api.getConfig(), knownArticleIds)
}
