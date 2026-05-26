import { app, shell, BrowserWindow, ipcMain, dialog } from 'electron'
import { extname, join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import Store from 'electron-store'
import icon from '../../resources/icon.png?asset'
import {
  DEFAULT_TIMELINE_PROJECT,
  normalizeTimelineProject,
  sortTimelineEvents,
  type TimelineProject
} from '../shared/timeline'
import type { OpenDialogOptions } from 'electron'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { access } from 'node:fs/promises'

function getMimeTypeFromPath(filePath: string): string {
  const normalized = filePath.toLowerCase()
  if (normalized.endsWith('.png')) return 'image/png'
  if (normalized.endsWith('.jpg') || normalized.endsWith('.jpeg')) return 'image/jpeg'
  if (normalized.endsWith('.webp')) return 'image/webp'
  if (normalized.endsWith('.gif')) return 'image/gif'
  return 'application/octet-stream'
}

function normalizeImageExt(filePath: string): string {
  const ext = extname(filePath).toLowerCase()
  if (['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)) return ext
  return '.bin'
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function buildExportHtml(project: TimelineProject): string {
  const sortedEvents = sortTimelineEvents(project.events)
  const sections = sortedEvents
    .map((event) => {
      const tags = event.tags.length > 0 ? event.tags.map((tag) => `#${escapeHtml(tag)}`).join(' ') : ''
      return `
      <article class="event-card">
        <header>
          <h2>${escapeHtml(event.title)}</h2>
          <div class="meta">${escapeHtml(event.date.displayLabel)} ${tags ? `· ${tags}` : ''}</div>
          <p>${escapeHtml(event.summary)}</p>
        </header>
        <section class="content">${event.content}</section>
      </article>`
    })
    .join('\n')

  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(project.name)} - 导出时间线</title>
    <style>
      body { font-family: "Segoe UI", "PingFang SC", sans-serif; margin: 24px; color: #111827; }
      h1 { margin-bottom: 8px; }
      .sub { color: #6b7280; margin-bottom: 20px; }
      .event-card { border: 1px solid #e5e7eb; border-radius: 10px; padding: 16px; margin-bottom: 14px; }
      .event-card h2 { margin: 0 0 6px; }
      .meta { font-size: 13px; color: #6b7280; margin-bottom: 8px; }
      .content p { line-height: 1.7; }
    </style>
  </head>
  <body>
    <h1>${escapeHtml(project.name)}</h1>
    <div class="sub">模式：${project.isFictional ? '架空纪元' : '公历模式'} · 事件数：${project.events.length}</div>
    ${sections}
  </body>
</html>`
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .trim()
}

function buildExportMarkdown(project: TimelineProject): string {
  const sortedEvents = sortTimelineEvents(project.events)
  const header = `# ${project.name}\n\n- 模式：${project.isFictional ? '架空纪元' : '公历模式'}\n- 事件数：${project.events.length}\n\n---\n`

  const body = sortedEvents
    .map((event) => {
      const tags = event.tags.length > 0 ? `\n标签：${event.tags.map((tag) => `#${tag}`).join(' ')}` : ''
      const content = stripHtmlTags(event.content)
      return `\n## ${event.title}\n\n时间：${event.date.displayLabel}${tags}\n\n${event.summary}\n\n${content}\n`
    })
    .join('\n---\n')

  return `${header}${body}`
}

const PROJECT_STORE_KEY = 'timelineProject'
const PROJECT_UPDATED_CHANNEL = 'timeline:project-updated'

let companionWindow: BrowserWindow | null = null

type TimelineStore = {
  [PROJECT_STORE_KEY]: TimelineProject
}

const StoreCtor = (Store as unknown as { default?: typeof Store }).default ?? Store

const store = new StoreCtor<TimelineStore>({
  defaults: {
    [PROJECT_STORE_KEY]: normalizeTimelineProject(DEFAULT_TIMELINE_PROJECT)
  }
})

function getProjectFromStore(): TimelineProject {
  const raw = store.get(PROJECT_STORE_KEY, DEFAULT_TIMELINE_PROJECT)
  const normalized = normalizeTimelineProject(raw)
  store.set(PROJECT_STORE_KEY, normalized)
  return normalized
}

function saveProjectToStore(project: TimelineProject): TimelineProject {
  const normalized = normalizeTimelineProject(project)
  store.set(PROJECT_STORE_KEY, normalized)
  return normalized
}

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

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.electron')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // IPC test
  ipcMain.on('ping', () => console.log('pong'))

  ipcMain.handle('timeline:get-project', async () => {
    return getProjectFromStore()
  })

  ipcMain.handle('timeline:save-project', async (_, project: TimelineProject) => {
    const saved = saveProjectToStore(project)
    broadcastProjectUpdated(saved)
    return saved
  })

  ipcMain.handle('timeline:export-project', async (_, project: TimelineProject) => {
    const exportDir = join(process.cwd(), 'runtime-data', 'exports')
    await mkdir(exportDir, { recursive: true })

    const timestamp = Date.now()
    const jsonPath = join(exportDir, `timeline-${timestamp}.json`)
    const htmlPath = join(exportDir, `timeline-${timestamp}.html`)
    const mdPath = join(exportDir, `timeline-${timestamp}.md`)

    const normalized = normalizeTimelineProject(project)

    await writeFile(jsonPath, JSON.stringify(normalized, null, 2), 'utf-8')
    await writeFile(htmlPath, buildExportHtml(normalized), 'utf-8')
    await writeFile(mdPath, buildExportMarkdown(normalized), 'utf-8')

    return { jsonPath, htmlPath, mdPath }
  })

  ipcMain.handle('timeline:open-export-directory', async () => {
    const exportDir = join(process.cwd(), 'runtime-data', 'exports')
    await mkdir(exportDir, { recursive: true })
    const error = await shell.openPath(exportDir)
    return !error
  })

  ipcMain.handle('timeline:open-companion-window', async () => {
    if (companionWindow && !companionWindow.isDestroyed()) {
      companionWindow.focus()
      return true
    }

    companionWindow = createCompanionWindow()
    return true
  })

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
    if (!sourcePath) return null

    try {
      const coverDir = join(process.cwd(), 'runtime-data', 'cover-images')
      await mkdir(coverDir, { recursive: true })

      const fileName = `cover-${Date.now()}${normalizeImageExt(sourcePath)}`
      const targetPath = join(coverDir, fileName)
      await copyFile(sourcePath, targetPath)
      return targetPath
    } catch {
      return null
    }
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

  createMainWindow()

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow()
    }
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
