import { app, shell, BrowserWindow, ipcMain, dialog } from 'electron'
import { join } from 'path'
import { readFile, writeFile, access, mkdir } from 'node:fs/promises'
import { normalizeTimelineProject, type TimelineProject } from '../shared/timeline'
import type { OpenDialogOptions } from 'electron'
import icon from '../../resources/icon.png?asset'
import { getRuntimeDataRootDir, getMimeTypeFromPath, sanitizeProjectIdForPath, normalizeImageExt, getBufferSha256 } from './utils'
import {
  PROJECT_UPDATED_CHANNEL,
  getProjectFromStore,
  saveProjectToStore,
  listProjectsFromStore,
  createProjectInStore,
  duplicateProjectInStore,
  importProjectInStore,
  switchProjectInStore,
  renameProjectInStore,
  deleteProjectInStore,
  createTrackInStore,
  renameTrackInStore,
  reorderTracksInStore,
  toggleTrackVisibilityInStore
} from './store'
import {
  prepareExportProjectAssets,
  buildExportManifest,
  buildExportHtml,
  buildExportMarkdown,
  createZipFromDirectory
} from './export'
import {
  buildStorageStats,
  buildResourceIndexReport,
  buildStorageCleanupPreview,
  runStorageCleanup,
  cleanupUnusedInlineImages,
  type StorageCleanupInput
} from './resource-governance'
import {
  writeAutoWorkspaceBackupSnapshot,
  restoreWorkspaceFromLatestAutoSnapshotInStore,
  buildWorkspaceBackupPayload,
  importWorkspaceBackupPayload
} from './backup'

// Replaced @electron-toolkit/utils with direct Electron API calls
const is = { dev: !app.isPackaged }

// ---------------------------------------------------------------------------
// Image import (shared by cover + inline)
// ---------------------------------------------------------------------------

async function importImageToRuntimeDir(sourcePath: string, targetDirName: 'cover-images' | 'inline-images'): Promise<string | null> {
  if (!sourcePath) return null

  try {
    const targetDir = join(getRuntimeDataRootDir(), targetDirName)
    await mkdir(targetDir, { recursive: true })

    const buffer = await readFile(sourcePath)
    const hash = getBufferSha256(buffer)
    const prefix = targetDirName === 'cover-images' ? 'cover' : 'inline'
    const fileName = `${prefix}-${hash.slice(0, 16)}${normalizeImageExt(sourcePath)}`
    const targetPath = join(targetDir, fileName)
    try {
      await access(targetPath)
      return targetPath
    } catch {
      await writeFile(targetPath, buffer)
    }
    return targetPath
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Window management
// ---------------------------------------------------------------------------

let companionWindow: BrowserWindow | null = null

function loadRenderer(window: BrowserWindow, mode?: 'companion'): void {
  const rendererUrl = process.env['ELECTRON_RENDERER_URL']
  if (is.dev && rendererUrl) {
    if (mode === 'companion') {
      const url = new URL(rendererUrl)
      url.searchParams.set('mode', 'companion')
      window.loadURL(url.toString())
      return
    }
    window.loadURL(rendererUrl)
    return
  }

  if (mode === 'companion') {
    window.loadFile(join(__dirname, '../renderer/index.html'), {
      search: 'mode=companion'
    })
    return
  }

  window.loadFile(join(__dirname, '../renderer/index.html'))
}

function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 900,
    height: 670,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  window.on('ready-to-show', () => {
    window.show()
  })

  window.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  loadRenderer(window)

  return window
}

function createCompanionWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 420,
    height: 720,
    minWidth: 320,
    minHeight: 420,
    show: false,
    autoHideMenuBar: true,
    alwaysOnTop: true,
    title: '时间线悬浮窗',
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  window.on('ready-to-show', () => {
    window.show()
  })

  window.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  loadRenderer(window, 'companion')

  window.on('closed', () => {
    companionWindow = null
  })

  return window
}

function broadcastProjectUpdated(project: TimelineProject): void {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(PROJECT_UPDATED_CHANNEL, project)
  }
}

// ---------------------------------------------------------------------------
// App lifecycle & IPC registration
// ---------------------------------------------------------------------------

app.whenReady().then(() => {
  app.setAppUserModelId('com.electron')

  // DevTools shortcuts
  app.on('browser-window-created', (_, window) => {
    window.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown') {
        if (!is.dev) {
          if (input.code === 'KeyR' && (input.control || input.meta)) event.preventDefault()
          if (input.code === 'KeyI' && ((input.alt && input.meta) || (input.control && input.shift))) event.preventDefault()
        } else {
          if (input.code === 'F12') {
            if (window.webContents.isDevToolsOpened()) window.webContents.closeDevTools()
            else window.webContents.openDevTools({ mode: 'undocked' })
          }
        }
      }
    })
  })

  // IPC test
  ipcMain.on('ping', () => console.log('pong'))

  // --- Project CRUD ---

  ipcMain.handle('timeline:get-project', async () => {
    return getProjectFromStore()
  })

  ipcMain.handle('timeline:list-projects', async () => {
    return listProjectsFromStore()
  })

  ipcMain.handle('timeline:create-project', async (_, input?: { name?: string; isFictional?: boolean }) => {
    const created = createProjectInStore(input)
    broadcastProjectUpdated(created)
    return created
  })

  ipcMain.handle('timeline:duplicate-project', async (_, input: { projectId: string; name?: string }) => {
    const duplicated = duplicateProjectInStore(input)
    broadcastProjectUpdated(duplicated)
    return duplicated
  })

  ipcMain.handle('timeline:import-project-from-file', async () => {
    const openDialogOptions: OpenDialogOptions = {
      title: '导入时间线项目（JSON）',
      properties: ['openFile'],
      filters: [
        { name: 'JSON', extensions: ['json'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    }

    const focusedWindow = BrowserWindow.getFocusedWindow()
    const { canceled, filePaths } = focusedWindow
      ? await dialog.showOpenDialog(focusedWindow, openDialogOptions)
      : await dialog.showOpenDialog(openDialogOptions)

    if (canceled || filePaths.length === 0) return null

    const selectedPath = filePaths[0]
    let parsed: unknown
    try {
      const raw = await readFile(selectedPath, 'utf-8')
      parsed = JSON.parse(raw)
    } catch (error) {
      throw new Error(`读取或解析导入文件失败：${error instanceof Error ? error.message : 'unknown error'}`)
    }

    const imported = importProjectInStore(parsed)
    broadcastProjectUpdated(imported)
    return imported
  })

  ipcMain.handle('timeline:switch-project', async (_, projectId: string) => {
    const project = switchProjectInStore(projectId)
    broadcastProjectUpdated(project)
    return project
  })

  ipcMain.handle('timeline:rename-project', async (_, input: { projectId: string; name: string }) => {
    const project = renameProjectInStore(input)
    broadcastProjectUpdated(project)
    return project
  })

  ipcMain.handle('timeline:delete-project', async (_, projectId: string) => {
    const project = await deleteProjectInStore(projectId)
    broadcastProjectUpdated(project)
    return project
  })

  ipcMain.handle('timeline:save-project', async (_, project: TimelineProject) => {
    const saved = saveProjectToStore(project)
    void writeAutoWorkspaceBackupSnapshot().catch(() => {
      // noop: auto snapshot failure should not block saving
    })
    broadcastProjectUpdated(saved)
    return saved
  })

  // --- Track CRUD ---

  ipcMain.handle(
    'timeline:create-track',
    async (_, input: { projectId: string; name?: string; color?: string }) => {
      const project = createTrackInStore(input)
      broadcastProjectUpdated(project)
      return project
    }
  )

  ipcMain.handle(
    'timeline:rename-track',
    async (_, input: { projectId: string; trackId: string; name: string }) => {
      const project = renameTrackInStore(input)
      broadcastProjectUpdated(project)
      return project
    }
  )

  ipcMain.handle(
    'timeline:reorder-tracks',
    async (_, input: { projectId: string; trackIdsInOrder: string[] }) => {
      const project = reorderTracksInStore(input)
      broadcastProjectUpdated(project)
      return project
    }
  )

  ipcMain.handle(
    'timeline:toggle-track-visibility',
    async (_, input: { projectId: string; trackId: string; visible: boolean }) => {
      const project = toggleTrackVisibilityInStore(input)
      broadcastProjectUpdated(project)
      return project
    }
  )

  // --- Export ---

  ipcMain.handle('timeline:export-project', async (_, project: TimelineProject) => {
    const rootExportDir = join(getRuntimeDataRootDir(), 'exports')
    await mkdir(rootExportDir, { recursive: true })

    const projectExportDir = join(rootExportDir, sanitizeProjectIdForPath(project.id))
    await mkdir(projectExportDir, { recursive: true })

    const timestamp = Date.now()
    const exportDir = join(projectExportDir, `timeline-${timestamp}`)
    await mkdir(exportDir, { recursive: true })

    const jsonPath = join(exportDir, 'project.json')
    const htmlPath = join(exportDir, 'timeline.html')
    const mdPath = join(exportDir, 'timeline.md')
    const manifestPath = join(exportDir, 'manifest.json')
    const zipPath = join(projectExportDir, `timeline-${timestamp}.zip`)

    const normalized = normalizeTimelineProject(project)
    const prepared = await prepareExportProjectAssets(normalized, exportDir, 'linked')

    await writeFile(jsonPath, JSON.stringify(prepared.project, null, 2), 'utf-8')
    await writeFile(htmlPath, buildExportHtml(prepared.project), 'utf-8')
    await writeFile(mdPath, buildExportMarkdown(prepared.project), 'utf-8')

    const manifest = buildExportManifest(prepared.project, {
      json: jsonPath,
      html: htmlPath,
      markdown: mdPath,
      manifest: manifestPath
    })
    manifest.assetFiles = prepared.assetFiles
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8')

    await createZipFromDirectory(exportDir, zipPath)

    return { jsonPath, htmlPath, mdPath, manifestPath, exportDir, zipPath }
  })

  ipcMain.handle('timeline:open-export-directory', async () => {
    const exportDir = join(getRuntimeDataRootDir(), 'exports')
    await mkdir(exportDir, { recursive: true })

    const currentProject = getProjectFromStore()
    const currentProjectExportDir = join(exportDir, sanitizeProjectIdForPath(currentProject.id))
    await mkdir(currentProjectExportDir, { recursive: true })

    const error = await shell.openPath(currentProjectExportDir)
    return !error
  })

  // --- Backup / Restore ---

  ipcMain.handle('timeline:export-workspace-backup', async () => {
    const backupDir = join(getRuntimeDataRootDir(), 'backups')
    await mkdir(backupDir, { recursive: true })

    const defaultPath = join(backupDir, `workspace-backup-${Date.now()}.json`)
    const focusedWindow = BrowserWindow.getFocusedWindow()
    const { canceled, filePath } = focusedWindow
      ? await dialog.showSaveDialog(focusedWindow, {
          title: '导出工作区备份',
          defaultPath,
          filters: [{ name: 'JSON', extensions: ['json'] }]
        })
      : await dialog.showSaveDialog({
          title: '导出工作区备份',
          defaultPath,
          filters: [{ name: 'JSON', extensions: ['json'] }]
        })

    if (canceled || !filePath) {
      throw new Error('已取消导出备份')
    }

    const payload = buildWorkspaceBackupPayload()
    await writeFile(filePath, JSON.stringify(payload, null, 2), 'utf-8')

    return {
      backupPath: filePath,
      projectCount: payload.projects.length
    }
  })

  ipcMain.handle('timeline:import-workspace-backup-from-file', async () => {
    const openDialogOptions: OpenDialogOptions = {
      title: '导入工作区备份（JSON）',
      properties: ['openFile'],
      filters: [
        { name: 'JSON', extensions: ['json'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    }

    const focusedWindow = BrowserWindow.getFocusedWindow()
    const { canceled, filePaths } = focusedWindow
      ? await dialog.showOpenDialog(focusedWindow, openDialogOptions)
      : await dialog.showOpenDialog(openDialogOptions)

    if (canceled || filePaths.length === 0) return null

    const selectedPath = filePaths[0]
    let parsed: unknown
    try {
      const raw = await readFile(selectedPath, 'utf-8')
      parsed = JSON.parse(raw)
    } catch (error) {
      throw new Error(`读取或解析备份文件失败：${error instanceof Error ? error.message : 'unknown error'}`)
    }

    const imported = importWorkspaceBackupPayload(parsed)
    broadcastProjectUpdated(imported)
    return imported
  })

  ipcMain.handle('timeline:restore-workspace-from-latest-auto-snapshot', async () => {
    const restored = await restoreWorkspaceFromLatestAutoSnapshotInStore()
    if (!restored) return null
    broadcastProjectUpdated(restored)
    return restored
  })

  // --- Resource governance ---

  ipcMain.handle('timeline:get-storage-stats', async () => {
    return buildStorageStats()
  })

  ipcMain.handle('timeline:get-resource-index', async () => {
    return buildResourceIndexReport()
  })

  ipcMain.handle('timeline:preview-storage-cleanup', async (_, input: StorageCleanupInput) => {
    return buildStorageCleanupPreview(input)
  })

  ipcMain.handle('timeline:run-storage-cleanup', async (_, input: StorageCleanupInput) => {
    return runStorageCleanup(input)
  })

  // --- Image handling ---

  ipcMain.handle('timeline:select-cover-image', async () => {
    const openDialogOptions: OpenDialogOptions = {
      title: '选择事件封面图',
      properties: ['openFile'],
      filters: [
        { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    }

    const focusedWindow = BrowserWindow.getFocusedWindow()
    const { canceled, filePaths } = focusedWindow
      ? await dialog.showOpenDialog(focusedWindow, openDialogOptions)
      : await dialog.showOpenDialog(openDialogOptions)

    if (canceled || filePaths.length === 0) {
      return null
    }

    return filePaths[0]
  })

  ipcMain.handle('timeline:resolve-cover-image', async (_, filePath: string) => {
    if (!filePath) return null

    try {
      const imageBuffer = await readFile(filePath)
      const mime = getMimeTypeFromPath(filePath)
      return `data:${mime};base64,${imageBuffer.toString('base64')}`
    } catch {
      return null
    }
  })

  ipcMain.handle('timeline:import-cover-image', async (_, sourcePath: string) => {
    return importImageToRuntimeDir(sourcePath, 'cover-images')
  })

  ipcMain.handle('timeline:import-inline-image', async (_, sourcePath: string) => {
    return importImageToRuntimeDir(sourcePath, 'inline-images')
  })

  ipcMain.handle('timeline:cleanup-unused-inline-images', async (_, project: TimelineProject) => {
    const normalized = normalizeTimelineProject(project)
    return cleanupUnusedInlineImages(normalized)
  })

  ipcMain.handle('timeline:check-file-exists', async (_, filePath: string) => {
    if (!filePath) return false
    try {
      await access(filePath)
      return true
    } catch {
      return false
    }
  })

  // --- Companion window ---

  ipcMain.handle('timeline:open-companion-window', async () => {
    if (companionWindow && !companionWindow.isDestroyed()) {
      companionWindow.focus()
      return true
    }

    companionWindow = createCompanionWindow()
    return true
  })

  // --- Cross-window event sync ---

  ipcMain.handle('timeline:notify-event-selected', async (event, projectId: string, eventId: string) => {
    for (const win of BrowserWindow.getAllWindows()) {
      if (win.webContents.id !== event.sender.id) {
        win.webContents.send('timeline:event-selected', projectId, eventId)
      }
    }
  })

  ipcMain.handle('timeline:notify-event-clicked-in-companion', async (_event, projectId: string, eventId: string) => {
    const allWindows = BrowserWindow.getAllWindows()
    for (const win of allWindows) {
      win.webContents.send('timeline:event-clicked-in-companion', projectId, eventId)
    }
  })

  createMainWindow()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
