import React from 'react'
import ReactDOM from 'react-dom/client'
import './styles/tokens.css'
import './styles/app.css'
import { MainApp } from './MainApp'
import { AccountStatsWindow } from './components/windows/AccountStatsWindow'
import {
  AboutWindow,
  ActivityLogWindow,
  CurrentActivityWindow,
  ErrorLogWindow,
  KeyboardShortcutsWindow
} from './components/windows/ActivityAndLogWindows'
import { DinosaursWindow } from './components/windows/DinosaursWindow'
import { GoogleDriveStatsWindow } from './components/windows/GoogleDriveStatsWindow'
import { InspectorWindow } from './components/windows/InspectorWindow'
import { PreferencesWindow } from './components/windows/PreferencesWindow'

function resolveAuxKind(): string | null {
  const hash = window.location.hash.replace(/^#/, '')
  const params = new URLSearchParams(hash)
  return params.get('window')
}

function RootRouter(): React.ReactElement {
  const kind = resolveAuxKind()
  switch (kind) {
    case 'preferences':
      return <PreferencesWindow />
    case 'inspector':
      return <InspectorWindow />
    case 'dinosaurs':
      return <DinosaursWindow />
    case 'accountStats':
      return <AccountStatsWindow />
    case 'googleDriveStats':
      return <GoogleDriveStatsWindow />
    case 'activityLog':
      return <ActivityLogWindow />
    case 'currentActivity':
      return <CurrentActivityWindow />
    case 'errorLog':
      return <ErrorLogWindow />
    case 'keyboardShortcuts':
      return <KeyboardShortcutsWindow />
    case 'about':
      return <AboutWindow />
    default:
      return <MainApp />
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RootRouter />
  </React.StrictMode>
)
