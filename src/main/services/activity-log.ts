import crypto from 'crypto'
import type { AccountType, ActivityLogEntry, CurrentActivityEntry } from '@shared/types'

export class ActivityService {
  private log: ActivityLogEntry[] = []
  private active = new Map<string, CurrentActivityEntry>()
  private listeners = new Set<() => void>()

  onChange(cb: () => void): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  private notify(): void {
    for (const cb of this.listeners) cb()
  }

  startActivity(accountId: string, accountName: string, accountType: AccountType, title: string, total = 0): string {
    const id = crypto.randomBytes(6).toString('hex')
    this.active.set(id, {
      id,
      accountId,
      accountName,
      accountType,
      title,
      completed: 0,
      total,
      startedAt: Date.now()
    })
    this.notify()
    return id
  }

  updateActivity(id: string, completed: number, total?: number, title?: string): void {
    const cur = this.active.get(id)
    if (!cur) return
    cur.completed = completed
    if (total !== undefined) cur.total = total
    if (title !== undefined) cur.title = title
    this.notify()
  }

  finishActivity(id: string, summaryMessage?: string): void {
    const cur = this.active.get(id)
    if (!cur) return
    this.active.delete(id)
    this.addLog(cur.accountId, cur.accountName, cur.accountType, cur.title, summaryMessage || cur.title)
  }

  addLog(accountId: string, accountName: string, accountType: AccountType, kind: string, message: string): void {
    this.log.unshift({
      id: crypto.randomBytes(6).toString('hex'),
      timestamp: Date.now(),
      accountId,
      accountName,
      accountType,
      kind,
      message
    })
    if (this.log.length > 500) {
      this.log.length = 500
    }
    this.notify()
  }

  getLog(): ActivityLogEntry[] {
    return [...this.log]
  }

  clearLog(): void {
    this.log = []
    this.notify()
  }

  getCurrent(): CurrentActivityEntry[] {
    return Array.from(this.active.values())
  }
}
