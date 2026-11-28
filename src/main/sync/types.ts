import type { AccountRecord, ArticleRecord, FeedRecord, FolderRecord } from '@shared/types'
import type { ParsedArticle } from '../parser/feed-parser'

export interface SyncStatusChange {
  articleId: string
  read?: boolean
  starred?: boolean
  readUpdatedAt?: number
  starredUpdatedAt?: number
  starredSnapshot?: {
    feedUrl: string
    uniqueId: string
    title?: string | null
    url?: string | null
    externalUrl?: string | null
    contentHtml?: string | null
    contentText?: string | null
    summary?: string | null
    datePublished?: number | null
  }
}

export interface RemoteSubscriptionSyncResult {
  folders: Array<{ externalId?: string; name: string }>
  feeds: Array<{
    url: string
    title: string
    editedName?: string | null
    homePageUrl?: string | null
    folderName?: string | null
    externalId?: string
    alwaysShowReaderView?: boolean
    notifyNewArticles?: boolean
  }>
  articles?: Array<{
    feedUrl: string
    article: ParsedArticle
    read: boolean
    starred: boolean
  }>
  statusUpdates?: Array<{
    articleId: string
    read?: boolean
    starred?: boolean
    readUpdatedAt?: number
    starredUpdatedAt?: number
  }>
  updatedCredentials?: AccountRecord['credentials']
}

export interface LocalSyncContext {
  account: AccountRecord
  folders: FolderRecord[]
  feeds: FeedRecord[]
  statuses: Array<{
    articleId: string
    read: boolean
    starred: boolean
    readUpdatedAt: number
    starredUpdatedAt: number
  }>
  pendingChanges: SyncStatusChange[]
  starredArticles: ArticleRecord[]
}
