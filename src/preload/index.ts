import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import type { TimelineApi, TimelineProject } from '../shared/timeline'

// Custom APIs for renderer
const api: TimelineApi = {
  getProject: async () => ipcRenderer.invoke('timeline:get-project'),
  saveProject: async (project: TimelineProject) => ipcRenderer.invoke('timeline:save-project', project),
  listProjects: async () => ipcRenderer.invoke('timeline:list-projects'),
  createProject: async (input) => ipcRenderer.invoke('timeline:create-project', input),
  duplicateProject: async (input) => ipcRenderer.invoke('timeline:duplicate-project', input),
  importProjectFromFile: async () => ipcRenderer.invoke('timeline:import-project-from-file'),
  exportWorkspaceBackup: async () => ipcRenderer.invoke('timeline:export-workspace-backup'),
  importWorkspaceBackupFromFile: async () => ipcRenderer.invoke('timeline:import-workspace-backup-from-file'),
  restoreWorkspaceFromLatestAutoSnapshot: async () => ipcRenderer.invoke('timeline:restore-workspace-from-latest-auto-snapshot'),
  getStorageStats: async () => ipcRenderer.invoke('timeline:get-storage-stats'),
  getResourceIndex: async () => ipcRenderer.invoke('timeline:get-resource-index'),
  previewStorageCleanup: async (input) => ipcRenderer.invoke('timeline:preview-storage-cleanup', input),
  runStorageCleanup: async (input) => ipcRenderer.invoke('timeline:run-storage-cleanup', input),
  switchProject: async (projectId: string) => ipcRenderer.invoke('timeline:switch-project', projectId),
  createTrack: async (input) => ipcRenderer.invoke('timeline:create-track', input),
  renameTrack: async (input) => ipcRenderer.invoke('timeline:rename-track', input),
  reorderTracks: async (input) => ipcRenderer.invoke('timeline:reorder-tracks', input),
  toggleTrackVisibility: async (input) => ipcRenderer.invoke('timeline:toggle-track-visibility', input),
  renameProject: async (input) => ipcRenderer.invoke('timeline:rename-project', input),
  deleteProject: async (projectId: string) => ipcRenderer.invoke('timeline:delete-project', projectId),
  exportProject: async (project: TimelineProject) => ipcRenderer.invoke('timeline:export-project', project),
  cleanupUnusedInlineImages: async (project: TimelineProject) =>
    ipcRenderer.invoke('timeline:cleanup-unused-inline-images', project),
  openExportDirectory: async () => ipcRenderer.invoke('timeline:open-export-directory'),
  openCompanionWindow: async () => ipcRenderer.invoke('timeline:open-companion-window'),
  selectCoverImage: async () => ipcRenderer.invoke('timeline:select-cover-image'),
  importCoverImage: async (sourcePath: string) => ipcRenderer.invoke('timeline:import-cover-image', sourcePath),
  importInlineImage: async (sourcePath: string) => ipcRenderer.invoke('timeline:import-inline-image', sourcePath),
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
  },
  notifyEventSelected: async (projectId: string, eventId: string) =>
    ipcRenderer.invoke('timeline:notify-event-selected', projectId, eventId),
  notifyEventClickedInCompanion: async (projectId: string, eventId: string) =>
    ipcRenderer.invoke('timeline:notify-event-clicked-in-companion', projectId, eventId),
  onEventSelected: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, projectId: string, eventId: string): void => {
      listener(projectId, eventId)
    }
    ipcRenderer.on('timeline:event-selected', handler)
    return () => {
      ipcRenderer.removeListener('timeline:event-selected', handler)
    }
  },
  onEventClickedInCompanion: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, projectId: string, eventId: string): void => {
      listener(projectId, eventId)
    }
    ipcRenderer.on('timeline:event-clicked-in-companion', handler)
    return () => {
      ipcRenderer.removeListener('timeline:event-clicked-in-companion', handler)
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
