import fs from 'fs'
import path from 'path'
import { DEFAULT_SETTINGS } from '@shared/defaults'
import type { AppSettings } from '@shared/types'

export class SettingsStore {
  private filePath: string
  private settings: AppSettings
  private listeners = new Set<(s: AppSettings) => void>()

  constructor(dataDir: string) {
    fs.mkdirSync(dataDir, { recursive: true })
    this.filePath = path.join(dataDir, 'settings.json')
    this.settings = this.load()
  }

  private load(): AppSettings {
    if (!fs.existsSync(this.filePath)) {
      return { ...DEFAULT_SETTINGS }
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as Partial<AppSettings>
      return { ...DEFAULT_SETTINGS, ...parsed }
    } catch {
      return { ...DEFAULT_SETTINGS }
    }
  }

  private save(): void {
    const tmp = `${this.filePath}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(this.settings, null, 2), 'utf-8')
    fs.renameSync(tmp, this.filePath)
  }

  get(): AppSettings {
    return { ...this.settings }
  }

  update(patch: Partial<AppSettings>): AppSettings {
    this.settings = { ...this.settings, ...patch }
    this.save()
    const snapshot = this.get()
    for (const cb of this.listeners) cb(snapshot)
    return snapshot
  }

  onChange(cb: (s: AppSettings) => void): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }
}
