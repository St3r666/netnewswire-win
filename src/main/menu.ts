import { app, Menu, shell, type BrowserWindow, type MenuItemConstructorOptions } from 'electron'
import { resolveLocale, t } from '@shared/i18n'
import type { AppSettings, AuxWindowKind } from '@shared/types'

export interface MenuDeps {
  getSettings: () => AppSettings
  updateSettings: (patch: Partial<AppSettings>) => void
  sendCommand: (cmd: string, payload?: unknown) => void
  openAuxWindow: (kind: AuxWindowKind) => void
  newMainWindow: () => void
  refreshAll: () => void
  openDataFolder: () => void
  addAppNewsFeed: () => void
  getFocusedWindow: () => BrowserWindow | null
}

export function buildAppMenu(deps: MenuDeps): Menu {
  const s = deps.getSettings()
  const loc = resolveLocale(s.language, app.getLocale())
  const L = (k: Parameters<typeof t>[1]) => t(loc, k)

  const template: MenuItemConstructorOptions[] = [
    {
      label: L('menuFile'),
      submenu: [
        { label: L('newFeed'), accelerator: 'CmdOrCtrl+N', click: () => deps.sendCommand('newFeed') },
        { label: L('newFolder'), accelerator: 'CmdOrCtrl+Shift+N', click: () => deps.sendCommand('newFolder') },
        { label: L('newWindow'), accelerator: 'CmdOrCtrl+Alt+N', click: () => deps.newMainWindow() },
        { type: 'separator' },
        { label: L('refresh'), accelerator: 'CmdOrCtrl+R', click: () => deps.refreshAll() },
        { type: 'separator' },
        { label: L('importOPML'), click: () => deps.sendCommand('importOpml') },
        { label: L('exportOPML'), accelerator: 'CmdOrCtrl+E', click: () => deps.sendCommand('exportOpml') },
        { type: 'separator' },
        { label: L('preferences'), accelerator: 'CmdOrCtrl+,', click: () => deps.openAuxWindow('preferences') },
        { type: 'separator' },
        { label: L('closeWindow'), accelerator: 'CmdOrCtrl+W', role: 'close' },
        { label: L('quit'), accelerator: 'CmdOrCtrl+Q', role: 'quit' }
      ]
    },
    {
      label: L('menuEdit'),
      submenu: [
        { label: L('undo'), accelerator: 'CmdOrCtrl+Z', click: () => deps.sendCommand('undo') },
        { label: L('redo'), accelerator: 'CmdOrCtrl+Shift+Z', click: () => deps.sendCommand('redo') },
        { type: 'separator' },
        { label: L('cut'), role: 'cut' },
        { label: L('copy'), role: 'copy' },
        { label: L('copyArticleUrl'), accelerator: 'CmdOrCtrl+Shift+C', click: () => deps.sendCommand('copyArticleUrl') },
        { label: L('copyExternalUrl'), accelerator: 'CmdOrCtrl+Alt+C', click: () => deps.sendCommand('copyExternalUrl') },
        { label: L('paste'), role: 'paste' },
        { label: L('delete'), click: () => deps.sendCommand('deleteSelected') },
        { label: L('selectAll'), role: 'selectAll' },
        { type: 'separator' },
        { label: L('articleSearch'), accelerator: 'CmdOrCtrl+Alt+F', click: () => deps.sendCommand('focusSearch') },
        { label: L('findInArticle'), accelerator: 'CmdOrCtrl+F', click: () => deps.sendCommand('findInArticle') }
      ]
    },
    {
      label: L('menuView'),
      submenu: [
        {
          label: s.showSidebar ? L('hideSidebar') : L('showSidebar'),
          accelerator: 'CmdOrCtrl+Shift+S',
          click: () => deps.updateSettings({ showSidebar: !s.showSidebar })
        },
        {
          label: s.hideReadFeeds ? L('showReadFeeds') : L('hideReadFeeds'),
          accelerator: 'CmdOrCtrl+Shift+F',
          type: 'checkbox',
          checked: s.hideReadFeeds,
          click: () => deps.updateSettings({ hideReadFeeds: !s.hideReadFeeds })
        },
        { type: 'separator' },
        {
          label: L('sortArticlesBy'),
          submenu: [
            {
              label: L('sortDate'),
              type: 'radio',
              checked: s.timelineSortKey === 'date',
              click: () => deps.updateSettings({ timelineSortKey: 'date' })
            },
            {
              label: L('sortFeed'),
              type: 'radio',
              checked: s.timelineSortKey === 'feed',
              click: () => deps.updateSettings({ timelineSortKey: 'feed' })
            },
            {
              label: L('sortTitle'),
              type: 'radio',
              checked: s.timelineSortKey === 'title',
              click: () => deps.updateSettings({ timelineSortKey: 'title' })
            },
            {
              label: L('sortUnread'),
              type: 'radio',
              checked: s.timelineSortKey === 'unread',
              click: () => deps.updateSettings({ timelineSortKey: 'unread' })
            },
            {
              label: L('sortStarred'),
              type: 'radio',
              checked: s.timelineSortKey === 'starred',
              click: () => deps.updateSettings({ timelineSortKey: 'starred' })
            },
            { type: 'separator' },
            {
              label: L('sortAscending'),
              type: 'radio',
              checked: s.timelineSortDirection === 'ascending',
              click: () => deps.updateSettings({ timelineSortDirection: 'ascending' })
            },
            {
              label: L('sortDescending'),
              type: 'radio',
              checked: s.timelineSortDirection === 'descending',
              click: () => deps.updateSettings({ timelineSortDirection: 'descending' })
            },
            { type: 'separator' },
            {
              label: L('groupByFeed'),
              type: 'checkbox',
              checked: s.timelineGroupByFeed,
              click: () => deps.updateSettings({ timelineGroupByFeed: !s.timelineGroupByFeed })
            }
          ]
        },
        { label: L('cleanUpArticles'), accelerator: "CmdOrCtrl+'", click: () => deps.sendCommand('cleanUp') },
        {
          label: s.hideReadArticles ? L('showReadArticles') : L('hideReadArticles'),
          accelerator: 'CmdOrCtrl+Shift+H',
          type: 'checkbox',
          checked: s.hideReadArticles,
          click: () => deps.updateSettings({ hideReadArticles: !s.hideReadArticles })
        },
        { type: 'separator' },
        {
          label: L('useColumnLayout'),
          type: 'checkbox',
          checked: s.useColumnLayout,
          click: () => deps.updateSettings({ useColumnLayout: !s.useColumnLayout })
        },
        {
          label: L('showStatusBar'),
          type: 'checkbox',
          checked: s.showStatusBar,
          click: () => deps.updateSettings({ showStatusBar: !s.showStatusBar })
        },
        {
          label: L('showThemeMenuInStatusBar'),
          type: 'checkbox',
          checked: s.showStatusBarThemeMenu,
          click: () => deps.updateSettings({ showStatusBarThemeMenu: !s.showStatusBarThemeMenu })
        },
        {
          label: L('showToolbar'),
          type: 'checkbox',
          checked: s.showToolbar,
          click: () => deps.updateSettings({ showToolbar: !s.showToolbar })
        },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: L('menuGo'),
      submenu: [
        { label: L('nextUnread'), accelerator: 'CmdOrCtrl+/', click: () => deps.sendCommand('nextUnread') },
        { type: 'separator' },
        { label: L('today'), accelerator: 'CmdOrCtrl+1', click: () => deps.sendCommand('gotoSmart', 'today') },
        { label: L('allUnread'), accelerator: 'CmdOrCtrl+2', click: () => deps.sendCommand('gotoSmart', 'unread') },
        { label: L('starred'), accelerator: 'CmdOrCtrl+3', click: () => deps.sendCommand('gotoSmart', 'starred') }
      ]
    },
    {
      label: L('menuArticle'),
      submenu: [
        { label: L('markAsRead'), accelerator: 'CmdOrCtrl+Shift+U', click: () => deps.sendCommand('toggleRead') },
        { label: L('markAllAsRead'), accelerator: 'CmdOrCtrl+K', click: () => deps.sendCommand('markAllAsRead') },
        { label: L('markAboveAsRead'), accelerator: 'CmdOrCtrl+Alt+K', click: () => deps.sendCommand('markAboveAsRead') },
        { label: L('markBelowAsRead'), accelerator: 'CmdOrCtrl+Shift+K', click: () => deps.sendCommand('markBelowAsRead') },
        { type: 'separator' },
        { label: L('markAsStarred'), accelerator: 'CmdOrCtrl+Shift+L', click: () => deps.sendCommand('toggleStarred') },
        { type: 'separator' },
        { label: L('showReaderView'), accelerator: 'CmdOrCtrl+Shift+R', click: () => deps.sendCommand('toggleReaderView') },
        { label: L('openInBrowser'), accelerator: 'CmdOrCtrl+Right', click: () => deps.sendCommand('openInBrowser') }
      ]
    },
    {
      label: L('menuWindow'),
      submenu: [
        { role: 'minimize' },
        { type: 'separator' },
        { label: L('infoInspector'), accelerator: 'CmdOrCtrl+I', click: () => deps.openAuxWindow('inspector') },
        { type: 'separator' },
        { label: L('dinosaurs'), accelerator: 'CmdOrCtrl+6', click: () => deps.openAuxWindow('dinosaurs') },
        { label: L('currentActivity'), accelerator: 'CmdOrCtrl+7', click: () => deps.openAuxWindow('currentActivity') },
        { label: L('activityLog'), accelerator: 'CmdOrCtrl+8', click: () => deps.openAuxWindow('activityLog') },
        { label: L('errorLog'), accelerator: 'CmdOrCtrl+9', click: () => deps.openAuxWindow('errorLog') },
        { label: L('googleDriveStats'), click: () => deps.openAuxWindow('googleDriveStats') },
        { label: L('accountStats'), click: () => deps.openAuxWindow('accountStats') }
      ]
    },
    {
      label: L('menuHelp'),
      submenu: [
        { label: L('keyboardShortcuts'), click: () => deps.openAuxWindow('keyboardShortcuts') },
        { type: 'separator' },
        { label: L('addAppNewsFeed'), click: () => deps.addAppNewsFeed() },
        { label: L('openDataFolder'), click: () => deps.openDataFolder() },
        { type: 'separator' },
        { label: 'NetNewsWire Website', click: () => void shell.openExternal('https://netnewswire.com/') },
        { label: 'NetNewsWire Forum', click: () => void shell.openExternal('https://discourse.netnewswire.com/') },
        { label: 'Themes Gallery', click: () => void shell.openExternal('https://netnewswire.com/themes/') },
        { label: 'GitHub Repository', click: () => void shell.openExternal('https://github.com/Ranchero-Software/NetNewsWire') },
        { type: 'separator' },
        { label: L('aboutNetNewsWire'), click: () => deps.openAuxWindow('about') }
      ]
    }
  ]

  if (s.showDebugMenu || s.webInspectorEnabled) {
    template.splice(template.length - 2, 0, {
      label: L('menuDebug'),
      submenu: [
        {
          label: 'Toggle Developer Tools',
          accelerator: 'F12',
          click: () => deps.getFocusedWindow()?.webContents.toggleDevTools()
        },
        { label: 'Open Data Folder', click: () => deps.openDataFolder() }
      ]
    })
  }

  return Menu.buildFromTemplate(template)
}
