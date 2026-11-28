import path from 'path'
import { app, BrowserWindow } from 'electron'
import type { AuxWindowKind } from '@shared/types'

const AUX_DIMENSIONS: Record<AuxWindowKind, { width: number; height: number; title: string; resizable?: boolean }> = {
  preferences: { width: 720, height: 560, title: 'Preferences', resizable: true },
  inspector: { width: 340, height: 390, title: 'Info', resizable: true },
  dinosaurs: { width: 820, height: 520, title: 'Dinosaurs', resizable: true },
  accountStats: { width: 820, height: 420, title: 'Account Stats', resizable: true },
  googleDriveStats: { width: 640, height: 480, title: 'Google Drive Storage Stats', resizable: true },
  activityLog: { width: 760, height: 480, title: 'Activity Log', resizable: true },
  currentActivity: { width: 520, height: 340, title: 'Current Activity', resizable: true },
  errorLog: { width: 780, height: 460, title: 'Error Log', resizable: true },
  keyboardShortcuts: { width: 680, height: 580, title: 'Keyboard Shortcuts', resizable: true },
  about: { width: 460, height: 380, title: 'About NetNewsWire', resizable: false }
}

export class WindowManager {
  private mainWindows = new Set<BrowserWindow>()
  private auxWindows = new Map<AuxWindowKind, BrowserWindow>()
  private iconPath: string
  private preloadPath: string

  constructor(iconPath: string, preloadPath: string) {
    this.iconPath = iconPath
    this.preloadPath = preloadPath
  }

  private loadRenderer(win: BrowserWindow, hashQuery?: string): void {
    const devUrl = process.env['ELECTRON_RENDERER_URL']
    if (devUrl) {
      const target = hashQuery ? `${devUrl}#${hashQuery}` : devUrl
      void win.loadURL(target)
    } else {
      const indexFile = path.join(__dirname, '../renderer/index.html')
      void win.loadFile(indexFile, hashQuery ? { hash: hashQuery } : undefined)
    }
  }

  createMainWindow(): BrowserWindow {
    const win = new BrowserWindow({
      width: 1320,
      height: 860,
      minWidth: 820,
      minHeight: 540,
      title: 'NetNewsWire',
      icon: this.iconPath,
      frame: false,
      titleBarStyle: 'hidden',
      backgroundColor: '#f5f5f7',
      show: false,
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false
      }
    })

    win.once('ready-to-show', () => {
      win.show()
    })

    win.on('closed', () => {
      this.mainWindows.delete(win)
    })

    this.mainWindows.add(win)
    this.loadRenderer(win)
    return win
  }

  openAuxWindow(kind: AuxWindowKind): BrowserWindow {
    const existing = this.auxWindows.get(kind)
    if (existing && !existing.isDestroyed()) {
      existing.focus()
      return existing
    }

    const spec = AUX_DIMENSIONS[kind]
    const win = new BrowserWindow({
      width: spec.width,
      height: spec.height,
      minWidth: Math.min(spec.width, 320),
      minHeight: Math.min(spec.height, 260),
      title: spec.title,
      icon: this.iconPath,
      resizable: spec.resizable !== false,
      alwaysOnTop: kind === 'inspector',
      autoHideMenuBar: true,
      backgroundColor: '#f5f5f7',
      show: false,
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false
      }
    })

    win.once('ready-to-show', () => {
      win.show()
    })

    win.on('closed', () => {
      this.auxWindows.delete(kind)
    })

    this.auxWindows.set(kind, win)
    this.loadRenderer(win, `window=${kind}`)
    return win
  }

  getAllWindows(): BrowserWindow[] {
    const all: BrowserWindow[] = []
    for (const w of this.mainWindows) if (!w.isDestroyed()) all.push(w)
    for (const w of this.auxWindows.values()) if (!w.isDestroyed()) all.push(w)
    return all
  }

  getPrimaryMainWindow(): BrowserWindow | null {
    const focused = BrowserWindow.getFocusedWindow()
    if (focused && this.mainWindows.has(focused)) return focused
    for (const w of this.mainWindows) {
      if (!w.isDestroyed()) return w
    }
    return null
  }

  broadcast(channel: string, payload?: unknown): void {
    for (const w of this.getAllWindows()) {
      try {
        w.webContents.send(channel, payload)
      } catch {
        // ignore destroyed window
      }
    }
  }

  sendToMain(channel: string, payload?: unknown): void {
    const target = this.getPrimaryMainWindow()
    if (target && !target.isDestroyed()) {
      target.webContents.send(channel, payload)
    }
  }

  hasMainWindows(): boolean {
    return this.mainWindows.size > 0
  }

  getSystemLocale(): string {
    return app.getLocale()
  }
}
