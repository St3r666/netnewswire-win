export interface ShortcutDocItem {
  scope: 'global' | 'sidebar' | 'timeline' | 'detail' | 'menu'
  keys: string
  action: string
  labelEn: string
  labelZh: string
}

/**
 * Exact NetNewsWire 7.3 keyboard shortcuts ported from:
 * - GlobalKeyboardShortcuts.plist
 * - SidebarKeyboardShortcuts.plist
 * - TimelineKeyboardShortcuts.plist
 * - DetailKeyboardShortcuts.plist
 * - MainMenu.xib
 */
export const KEYBOARD_SHORTCUTS_DOC: ShortcutDocItem[] = [
  // Global
  { scope: 'global', keys: 'Space', action: 'scrollOrGoToNextUnread', labelEn: 'Scroll Down or Go to Next Unread', labelZh: '向下滚动或跳至下一篇未读' },
  { scope: 'global', keys: 'Shift + Space', action: 'scrollUp', labelEn: 'Scroll Up', labelZh: '向上滚动文章' },
  { scope: 'global', keys: 'N / + / Ctrl + /', action: 'nextUnread', labelEn: 'Go to Next Unread', labelZh: '跳至下一篇未读' },
  { scope: 'global', keys: '-', action: 'previousUnread', labelEn: 'Go to Previous Unread', labelZh: '跳至上一篇未读' },
  { scope: 'global', keys: 'R / U / Ctrl + Shift + U', action: 'toggleRead', labelEn: 'Mark Read / Unread', labelZh: '切换已读 / 未读' },
  { scope: 'global', keys: 'K / Ctrl + K', action: 'markAllAsRead', labelEn: 'Mark All as Read', labelZh: '全部标为已读' },
  { scope: 'global', keys: 'M', action: 'markUnreadAndNextUnread', labelEn: 'Mark Unread and Go to Next Unread', labelZh: '标为未读并跳至下一篇未读' },
  { scope: 'global', keys: 'L', action: 'markAllReadAndNextUnread', labelEn: 'Mark All as Read and Go to Next Unread', labelZh: '全部标为已读并跳至下一篇未读' },
  { scope: 'global', keys: 'O', action: 'markOlderAsRead', labelEn: 'Mark Older as Read', labelZh: '将更早文章标为已读' },
  { scope: 'global', keys: 'Ctrl + Alt + K', action: 'markAboveAsRead', labelEn: 'Mark Above as Read', labelZh: '将上方文章标为已读' },
  { scope: 'global', keys: 'Ctrl + Shift + K', action: 'markBelowAsRead', labelEn: 'Mark Below as Read', labelZh: '将下方文章标为已读' },
  { scope: 'global', keys: 'S / Ctrl + Shift + L', action: 'toggleStarred', labelEn: 'Star / Unstar Article', labelZh: '加星 / 取消加星' },
  { scope: 'global', keys: 'B / Enter', action: 'openInBrowser', labelEn: 'Open Article in Browser', labelZh: '在浏览器中打开文章' },
  { scope: 'global', keys: 'Shift + B / Shift + Enter', action: 'openInBrowserInverted', labelEn: 'Open in Browser (Opposite Setting)', labelZh: '在浏览器中打开（反向前后台设置）' },
  { scope: 'global', keys: 'A', action: 'previousFeed', labelEn: 'Go to Previous Feed', labelZh: '切换到上一个订阅源' },
  { scope: 'global', keys: 'Z', action: 'nextFeed', labelEn: 'Go to Next Feed', labelZh: '切换到下一个订阅源' },
  { scope: 'global', keys: "Ctrl + '", action: 'cleanUp', labelEn: 'Clean Up Articles', labelZh: '清理已读文章列表' },

  // Menu & Navigation
  { scope: 'menu', keys: 'Ctrl + N', action: 'newFeed', labelEn: 'New Feed…', labelZh: '新建订阅源…' },
  { scope: 'menu', keys: 'Ctrl + Shift + N', action: 'newFolder', labelEn: 'New Folder…', labelZh: '新建文件夹…' },
  { scope: 'menu', keys: 'Ctrl + R', action: 'refresh', labelEn: 'Refresh All Feeds', labelZh: '刷新全部订阅源' },
  { scope: 'menu', keys: 'Ctrl + Alt + F', action: 'articleSearch', labelEn: 'Article Search…', labelZh: '全文搜索文章…' },
  { scope: 'menu', keys: 'Ctrl + F', action: 'findInArticle', labelEn: 'Find in Article…', labelZh: '在文章内查找…' },
  { scope: 'menu', keys: 'Ctrl + Shift + R', action: 'toggleReaderView', labelEn: 'Show / Hide Reader View', labelZh: '切换阅读器视图（全文提取）' },
  { scope: 'menu', keys: 'Ctrl + Shift + S', action: 'toggleSidebar', labelEn: 'Show / Hide Sidebar', labelZh: '显示 / 隐藏侧边栏' },
  { scope: 'menu', keys: 'Ctrl + Shift + F', action: 'toggleHideReadFeeds', labelEn: 'Hide Read Feeds', labelZh: '隐藏已读订阅源' },
  { scope: 'menu', keys: 'Ctrl + Shift + H', action: 'toggleHideReadArticles', labelEn: 'Hide Read Articles', labelZh: '隐藏已读文章' },
  { scope: 'menu', keys: 'Ctrl + 1 / 2 / 3', action: 'gotoSmartFeed', labelEn: 'Go to Today / All Unread / Starred', labelZh: '跳转至 今天 / 全部未读 / 已加星' },
  { scope: 'menu', keys: 'Ctrl + I', action: 'toggleInspector', labelEn: 'Show Info (Inspector)', labelZh: '显示信息检查器' },
  { scope: 'menu', keys: 'Ctrl + ,', action: 'openPreferences', labelEn: 'Preferences…', labelZh: '偏好设置…' },
  { scope: 'menu', keys: 'Ctrl + 6 / 7 / 8 / 9', action: 'auxWindows', labelEn: 'Dinosaurs / Current Activity / Activity Log / Error Log', labelZh: '恐龙源 / 当前活动 / 活动日志 / 错误日志' },
  { scope: 'menu', keys: 'Ctrl + Shift + C', action: 'copyArticleUrl', labelEn: 'Copy Article URL', labelZh: '复制文章链接' },

  // Sidebar
  { scope: 'sidebar', keys: 'Tab / →', action: 'focusTimeline', labelEn: 'Navigate to Timeline', labelZh: '焦点移至文章列表' },
  { scope: 'sidebar', keys: ', / Ctrl + ←', action: 'collapseSelected', labelEn: 'Collapse Selected Folder', labelZh: '折叠选中文件夹' },
  { scope: 'sidebar', keys: '. / Ctrl + →', action: 'expandSelected', labelEn: 'Expand Selected Folder', labelZh: '展开选中文件夹' },
  { scope: 'sidebar', keys: '; / Ctrl + Alt + ←', action: 'collapseAll', labelEn: 'Collapse All Folders', labelZh: '折叠所有文件夹' },
  { scope: 'sidebar', keys: "' / Ctrl + Alt + →", action: 'expandAll', labelEn: 'Expand All Folders', labelZh: '展开所有文件夹' },
  { scope: 'sidebar', keys: 'Delete / Backspace', action: 'deleteSelected', labelEn: 'Delete Selected Feed / Folder', labelZh: '删除选中的订阅源或文件夹' },

  // Timeline
  { scope: 'timeline', keys: '↑ / ↓', action: 'selectArticle', labelEn: 'Select Previous / Next Article', labelZh: '选择上一篇 / 下一篇文章' },
  { scope: 'timeline', keys: '←', action: 'focusSidebar', labelEn: 'Navigate to Feeds Sidebar', labelZh: '焦点移至侧边栏' },
  { scope: 'timeline', keys: '→', action: 'focusDetail', labelEn: 'Navigate to Article Detail', labelZh: '焦点移至文章正文' },

  // Detail
  { scope: 'detail', keys: '←', action: 'focusTimeline', labelEn: 'Navigate Back to Timeline', labelZh: '焦点返回文章列表' }
]
