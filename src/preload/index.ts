import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import type { TimelineApi, TimelineProject } from '../shared/timeline'

// Custom APIs for renderer
const api: TimelineApi = {
  getProject: async () => ipcRenderer.invoke('timeline:get-project'),
  saveProject: async (project: TimelineProject) => ipcRenderer.invoke('timeline:save-project', project),
  exportProject: async (project: TimelineProject) => ipcRenderer.invoke('timeline:export-project', project),
  openExportDirectory: async () => ipcRenderer.invoke('timeline:open-export-directory'),
  openCompanionWindow: async () => ipcRenderer.invoke('timeline:open-companion-window'),
  selectCoverImage: async () => ipcRenderer.invoke('timeline:select-cover-image'),
  importCoverImage: async (sourcePath: string) => ipcRenderer.invoke('timeline:import-cover-image', sourcePath),
  resolveCoverImage: async (path: string) => ipcRenderer.invoke('timeline:resolve-cover-image', path),
  checkFileExists: async (path: string) => ipcRenderer.invoke('timeline:check-file-exists', path),
  onProjectUpdated: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, project: TimelineProject): void => {
      listener(project)
    }
    ipcRenderer.on('timeline:project-updated', handler)
    return () => {
      ipcRenderer.removeListener('timeline:project-updated', handler)
    }
  }
}

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}
