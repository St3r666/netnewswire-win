import fs from 'fs'
import path from 'path'
import type { ThemeInfo } from '@shared/types'

export interface LoadedTheme {
  info: ThemeInfo
  template: string
  css: string
}

function parseSimplePlist(xml: string): Record<string, string | number> {
  const result: Record<string, string | number> = {}
  const pairRegex = /<key>([^<]+)<\/key>\s*<(string|integer)>([^<]*)<\/\2>/gi
  let match: RegExpExecArray | null
  while ((match = pairRegex.exec(xml)) !== null) {
    const key = match[1].trim()
    const type = match[2].toLowerCase()
    const val = match[3].trim()
    result[key] = type === 'integer' ? parseInt(val, 10) || 1 : val
  }
  return result
}

function copyDirRecursive(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true })
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name)
    const d = path.join(dest, entry.name)
    if (entry.isDirectory()) {
      copyDirRecursive(s, d)
    } else {
      fs.copyFileSync(s, d)
    }
  }
}

export class ThemeManager {
  private builtinResourcesDir: string
  private userThemesDir: string
  private cache = new Map<string, LoadedTheme>()

  constructor(builtinResourcesDir: string, userThemesDir: string) {
    this.builtinResourcesDir = builtinResourcesDir
    this.userThemesDir = userThemesDir
    fs.mkdirSync(this.userThemesDir, { recursive: true })
  }

  getUserThemesDir(): string {
    return this.userThemesDir
  }

  getArticleRenderingAsset(fileName: string): string {
    const full = path.join(this.builtinResourcesDir, 'article-rendering', fileName)
    return fs.readFileSync(full, 'utf-8')
  }

  private getDefaultTheme(): LoadedTheme {
    const template = this.getArticleRenderingAsset('template.html')
    const css = this.getArticleRenderingAsset('stylesheet.css')
    return {
      info: {
        name: 'Default',
        identifier: 'com.ranchero.netnewswire.default',
        creatorName: 'Ranchero Software',
        creatorHomePage: 'https://netnewswire.com/',
        version: 1,
        isBuiltin: true
      },
      template,
      css
    }
  }

  private loadThemeFromDir(dirPath: string, isBuiltin: boolean): LoadedTheme | null {
    const plistPath = path.join(dirPath, 'Info.plist')
    if (!fs.existsSync(plistPath)) return null

    const plist = parseSimplePlist(fs.readFileSync(plistPath, 'utf-8'))
    const folderBase = path.basename(dirPath, '.nnwtheme')
    const name = typeof plist.Name === 'string' && plist.Name ? plist.Name : folderBase

    // NetNewsWire 7.3 prefers template7.3.html when available, falling back to template.html or Default template
    const template73Path = path.join(dirPath, 'template7.3.html')
    const templatePath = path.join(dirPath, 'template.html')
    const cssPath = path.join(dirPath, 'stylesheet.css')

    const template = fs.existsSync(template73Path)
      ? fs.readFileSync(template73Path, 'utf-8')
      : fs.existsSync(templatePath)
        ? fs.readFileSync(templatePath, 'utf-8')
        : this.getArticleRenderingAsset('template.html')

    const css = fs.existsSync(cssPath)
      ? fs.readFileSync(cssPath, 'utf-8')
      : this.getArticleRenderingAsset('stylesheet.css')

    return {
      info: {
        name,
        identifier: typeof plist.ThemeIdentifier === 'string' ? plist.ThemeIdentifier : `user.${name}`,
        creatorName: typeof plist.CreatorName === 'string' ? plist.CreatorName : 'Unknown',
        creatorHomePage: typeof plist.CreatorHomePage === 'string' ? plist.CreatorHomePage : '',
        version: typeof plist.Version === 'number' ? plist.Version : 1,
        isBuiltin,
        dirPath
      },
      template,
      css
    }
  }

  listThemes(): ThemeInfo[] {
    this.cache.clear()
    const def = this.getDefaultTheme()
    this.cache.set('Default', def)

    const builtinThemesDir = path.join(this.builtinResourcesDir, 'themes')
    const scanDir = (root: string, isBuiltin: boolean) => {
      if (!fs.existsSync(root)) return
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (!entry.isDirectory() || !entry.name.endsWith('.nnwtheme')) continue
        const loaded = this.loadThemeFromDir(path.join(root, entry.name), isBuiltin)
        if (loaded) {
          this.cache.set(loaded.info.name, loaded)
        }
      }
    }

    scanDir(builtinThemesDir, true)
    scanDir(this.userThemesDir, false)

    const others = Array.from(this.cache.values())
      .filter((t) => t.info.name !== 'Default')
      .map((t) => t.info)
      .sort((a, b) => a.name.localeCompare(b.name))

    return [def.info, ...others]
  }

  getTheme(name: string): LoadedTheme {
    if (this.cache.size === 0) {
      this.listThemes()
    }
    return this.cache.get(name) ?? this.cache.get('Default') ?? this.getDefaultTheme()
  }

  installThemeFromFolder(sourceFolder: string): ThemeInfo {
    const base = path.basename(sourceFolder)
    const destName = base.endsWith('.nnwtheme') ? base : `${base}.nnwtheme`
    const destPath = path.join(this.userThemesDir, destName)
    copyDirRecursive(sourceFolder, destPath)
    const loaded = this.loadThemeFromDir(destPath, false)
    if (!loaded) {
      throw new Error('Selected folder is not a valid .nnwtheme bundle (missing Info.plist).')
    }
    this.listThemes()
    return loaded.info
  }
}
