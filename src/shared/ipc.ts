export const IPC = {
  // Settings & System
  GET_SETTINGS: 'settings:get',
  UPDATE_SETTINGS: 'settings:update',
  GET_THEMES: 'themes:list',
  INSTALL_THEME: 'themes:install',
  OPEN_THEMES_FOLDER: 'themes:openFolder',
  OPEN_DATA_FOLDER: 'app:openDataFolder',
  OPEN_EXTERNAL: 'app:openExternal',
  GET_SYSTEM_LOCALE: 'app:getSystemLocale',
  GET_SYSTEM_THEME: 'app:getSystemTheme',
  WINDOW_CONTROL: 'window:control',
  OPEN_AUX_WINDOW: 'window:openAux',
  NEW_MAIN_WINDOW: 'window:newMain',
  OPEN_DEVTOOLS: 'window:openDevTools',
  PICK_DIRECTORY: 'dialog:pickDirectory',
  PICK_JSON_FILE: 'dialog:pickJsonFile',

  // Accounts, Folders, Feeds
  GET_SIDEBAR_TREE: 'sidebar:getTree',
  LIST_ACCOUNTS: 'accounts:list',
  CREATE_ACCOUNT: 'accounts:create',
  UPDATE_ACCOUNT: 'accounts:update',
  DELETE_ACCOUNT: 'accounts:delete',
  SYNC_ACCOUNT: 'accounts:sync',
  REFRESH_ALL: 'accounts:refreshAll',
  REFRESH_FEED: 'feeds:refresh',

  DISCOVER_FEEDS: 'feeds:discover',
  ADD_FEED: 'feeds:add',
  UPDATE_FEED: 'feeds:update',
  DELETE_FEED: 'feeds:delete',
  MOVE_FEED: 'feeds:move',
  ADD_FOLDER: 'folders:add',
  RENAME_FOLDER: 'folders:rename',
  DELETE_FOLDER: 'folders:delete',
  IMPORT_OPML: 'opml:import',
  EXPORT_OPML: 'opml:export',
  ADD_APP_NEWS_FEED: 'feeds:addAppNews',

  // Articles & Rendering
  FETCH_ARTICLES: 'articles:fetch',
  GET_ARTICLE: 'articles:get',
  MARK_ARTICLES_READ: 'articles:markRead',
  MARK_ARTICLES_STARRED: 'articles:markStarred',
  MARK_ALL_READ: 'articles:markAllRead',
  RENDER_ARTICLE: 'articles:render',
  EXTRACT_READER: 'articles:extractReader',
  GET_ARTICLE_ICON: 'articles:getIcon',
  UNDO_LAST: 'history:undo',
  REDO_LAST: 'history:redo',

  // Google Drive Sync
  GDRIVE_IMPORT_CREDENTIALS: 'gdrive:importCredentials',
  GDRIVE_AUTHORIZE: 'gdrive:authorize',
  GDRIVE_DISCONNECT: 'gdrive:disconnect',
  GDRIVE_SCAN_STATS: 'gdrive:scanStats',
  GDRIVE_CLEAN_UP: 'gdrive:cleanUp',

  // Diagnostics & Tools
  GET_DINOSAURS: 'tools:getDinosaurs',
  DELETE_DINOSAUR_FEEDS: 'tools:deleteDinosaurs',
  GET_ACCOUNT_STATS: 'tools:getAccountStats',
  GET_ACTIVITY_LOG: 'tools:getActivityLog',
  CLEAR_ACTIVITY_LOG: 'tools:clearActivityLog',
  GET_CURRENT_ACTIVITY: 'tools:getCurrentActivity',
  GET_ERROR_LOG: 'tools:getErrorLog',
  CLEAR_ERROR_LOG: 'tools:clearErrorLog',

  // Push events (Main -> Renderer)
  EVT_SETTINGS_CHANGED: 'evt:settingsChanged',
  EVT_DATA_CHANGED: 'evt:dataChanged',
  EVT_ACTIVITY_CHANGED: 'evt:activityChanged',
  EVT_MENU_COMMAND: 'evt:menuCommand',
  EVT_SYSTEM_THEME_CHANGED: 'evt:systemThemeChanged',
  EVT_INSPECTOR_TARGET: 'evt:inspectorTarget'
} as const
