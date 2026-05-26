import { ElectronAPI } from '@electron-toolkit/preload'
import type { TimelineApi } from '../shared/timeline'

declare global {
  interface Window {
    electron: ElectronAPI
    api: TimelineApi
  }
}
