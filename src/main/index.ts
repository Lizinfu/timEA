import { app, shell, BrowserWindow, ipcMain, dialog } from 'electron'
import { extname, join, basename } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import Store from 'electron-store'
import icon from '../../resources/icon.png?asset'
import {
  DEFAULT_TIMELINE_PROJECT,
  normalizeTimelineProject,
  sortTimelineEvents,
  type TimelineCleanupPlanItem,
  type TimelineCleanupPreview,
  type TimelineCleanupResult,
  type TimelineCleanupTarget,
  type TimelineProject,
  type TimelineProjectMeta,
  type TimelineResourceIndexEntry,
  type TimelineResourceManifest,
  type TimelineResourceIndexReport,
  type TimelineResourceKind,
  type TimelineStorageStats,
  type TimelineStorageStatsEntry,
  type TimelineWorkspaceState
} from '../shared/timeline'
import type { OpenDialogOptions } from 'electron'
import { mkdir, readdir, readFile, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { access } from 'node:fs/promises'
import TurndownService from 'turndown'
import * as turndownPluginGfm from 'turndown-plugin-gfm'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'

interface ExportManifest {
  exportedAt: string
  projectId: string
  projectName: string
  schemaVersion: number
  isFictional: boolean
  eventCount: number
  tagCount: number
  coverImageRefs: string[]
  inlineImageRefs: string[]
  artifacts: {
    json: string
    html: string
    markdown: string
    manifest: string
  }
  assetFiles?: string[]
  imageStrategy?: 'inline' | 'linked'
}

type ExportImageStrategy = 'inline' | 'linked'

const EXPORT_IMAGE_STRATEGY: ExportImageStrategy = 'linked'

function sanitizeProjectIdForPath(projectId: string): string {
  const normalized = projectId.trim().replace(/[^a-zA-Z0-9_-]+/g, '-')
  return normalized || 'unknown-project'
}

function getRuntimeDataRootDir(): string {
  if (app.isPackaged) {
    return join(app.getPath('userData'), 'runtime-data')
  }
  return join(process.cwd(), 'runtime-data')
}

function getResourceManifestPath(): string {
  return join(getRuntimeDataRootDir(), 'resources-manifest.json')
}

async function scanPathStats(targetPath: string): Promise<Omit<TimelineStorageStatsEntry, 'key' | 'label' | 'path'>> {
  try {
    const current = await stat(targetPath)
    if (current.isFile()) {
      return { exists: true, fileCount: 1, directoryCount: 0, sizeBytes: current.size }
    }

    if (!current.isDirectory()) {
      return { exists: true, fileCount: 0, directoryCount: 0, sizeBytes: 0 }
    }

    let fileCount = 0
    let directoryCount = 1
    let sizeBytes = 0
    const entries = await readdir(targetPath, { withFileTypes: true })
    for (const entry of entries) {
      const childPath = join(targetPath, entry.name)
      const child = await scanPathStats(childPath)
      fileCount += child.fileCount
      directoryCount += child.directoryCount
      sizeBytes += child.sizeBytes
    }

    return { exists: true, fileCount, directoryCount, sizeBytes }
  } catch {
    return { exists: false, fileCount: 0, directoryCount: 0, sizeBytes: 0 }
  }
}

async function buildStorageStats(): Promise<TimelineStorageStats> {
  const runtimeDataRoot = getRuntimeDataRootDir()
  const projectsMap = getProjectsMapFromStore()
  const projects = Object.values(projectsMap)
  const eventCount = projects.reduce((sum, project) => sum + project.events.length, 0)

  const targets: Array<{ key: string; label: string; path: string }> = [
    { key: 'runtime-root', label: '运行时数据根目录', path: runtimeDataRoot },
    { key: 'cover-images', label: '封面图', path: join(runtimeDataRoot, 'cover-images') },
    { key: 'inline-images', label: '正文图', path: join(runtimeDataRoot, 'inline-images') },
    { key: 'exports', label: '导出产物', path: join(runtimeDataRoot, 'exports') },
    { key: 'backups', label: '备份目录', path: join(runtimeDataRoot, 'backups') },
    { key: 'autosnapshots', label: '自动快照', path: join(runtimeDataRoot, 'backups', 'autosnapshots') }
  ]

  const storePath = (store as unknown as { path?: string }).path
  if (storePath) {
    targets.push({ key: 'electron-store', label: '项目数据文件（electron-store）', path: storePath })
  }

  const entries = await Promise.all(
    targets.map(async (target) => ({
      ...target,
      ...(await scanPathStats(target.path))
    }))
  )

  const totalRuntimeSizeBytes = entries.find((entry) => entry.key === 'runtime-root')?.sizeBytes ?? 0

  return {
    generatedAt: new Date().toISOString(),
    runtimeDataRoot,
    projectCount: projects.length,
    eventCount,
    entries,
    totalRuntimeSizeBytes
  }
}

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

function getBufferSha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex')
}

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

function collectReferencedImageNamesByProject(
  projects: TimelineProject[],
  kind: TimelineResourceKind
): Map<string, Set<string>> {
  const refs = new Map<string, Set<string>>()
  const addRef = (fileName: string, projectId: string): void => {
    if (!fileName) return
    const set = refs.get(fileName) ?? new Set<string>()
    set.add(projectId)
    refs.set(fileName, set)
  }

  for (const project of projects) {
    if (kind === 'cover-image') {
      for (const event of project.events) {
        addRef(basename(event.coverImagePath || ''), project.id)
      }
      continue
    }

    const regex = /<img\b[^>]*\bdata-local-path=["']([^"']+)["'][^>]*>/gi
    for (const event of project.events) {
      let match: RegExpExecArray | null
      while ((match = regex.exec(event.content || '')) !== null) {
        addRef(basename(match[1]), project.id)
      }
    }
  }

  return refs
}

async function scanResourceDir(
  kind: TimelineResourceKind,
  dirName: 'cover-images' | 'inline-images',
  refs: Map<string, Set<string>>
): Promise<TimelineResourceIndexEntry[]> {
  const dir = join(getRuntimeDataRootDir(), dirName)
  await mkdir(dir, { recursive: true })
  const entries = await readdir(dir, { withFileTypes: true })

  return Promise.all(
    entries
      .filter((entry) => entry.isFile())
      .map(async (entry) => {
        const path = join(dir, entry.name)
        const buffer = await readFile(path)
        const referencedByProjectIds = [...(refs.get(entry.name) ?? new Set<string>())]
        return {
          key: `${kind}:${entry.name}`,
          kind,
          fileName: entry.name,
          path,
          exists: true,
          sizeBytes: buffer.byteLength,
          sha256: getBufferSha256(buffer),
          referencedByProjectIds,
          usageCount: referencedByProjectIds.length
        }
      })
  )
}

async function buildResourceIndexReport(): Promise<TimelineResourceIndexReport> {
  const projects = Object.values(getProjectsMapFromStore()).map((project) => normalizeTimelineProject(project))
  const coverRefs = collectReferencedImageNamesByProject(projects, 'cover-image')
  const inlineRefs = collectReferencedImageNamesByProject(projects, 'inline-image')
  const entries = [
    ...(await scanResourceDir('cover-image', 'cover-images', coverRefs)),
    ...(await scanResourceDir('inline-image', 'inline-images', inlineRefs))
  ]

  const duplicateGroups = new Map<string, TimelineResourceIndexEntry[]>()
  for (const entry of entries) {
    const key = `${entry.sha256}:${entry.sizeBytes}`
    duplicateGroups.set(key, [...(duplicateGroups.get(key) ?? []), entry])
  }

  const duplicated = [...duplicateGroups.values()].filter((group) => group.length > 1)
  const duplicateFileCount = duplicated.reduce((sum, group) => sum + group.length - 1, 0)
  const duplicateSizeBytes = duplicated.reduce(
    (sum, group) => sum + group.slice(1).reduce((inner, entry) => inner + entry.sizeBytes, 0),
    0
  )

  const runtimeDataRoot = getRuntimeDataRootDir()
  const generatedAt = new Date().toISOString()
  const manifestPath = getResourceManifestPath()
  const manifest: TimelineResourceManifest = {
    generatedAt,
    runtimeDataRoot,
    manifestPath,
    entries
  }

  try {
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8')
  } catch {
    // noop: manifest write failure should not block indexing
  }

  return {
    generatedAt,
    runtimeDataRoot,
    manifestPath,
    entries,
    totalFileCount: entries.length,
    totalSizeBytes: entries.reduce((sum, entry) => sum + entry.sizeBytes, 0),
    referencedFileCount: entries.filter((entry) => entry.usageCount > 0).length,
    unreferencedFileCount: entries.filter((entry) => entry.usageCount === 0).length,
    duplicateGroupCount: duplicated.length,
    duplicateFileCount,
    duplicateSizeBytes
  }
}

function collectReferencedInlineImageNames(project: TimelineProject): Set<string> {
  const names = new Set<string>()
  const regex = /<img\b[^>]*\bdata-local-path=["']([^"']+)["'][^>]*>/gi

  for (const event of project.events) {
    const html = event.content || ''
    let match: RegExpExecArray | null
    while ((match = regex.exec(html)) !== null) {
      const rawPath = match[1]
      const fileName = basename(rawPath)
      if (fileName) names.add(fileName)
    }
  }

  return names
}

function collectInlineImageRefs(project: TimelineProject): string[] {
  const refs = new Set<string>()
  const regex = /<img\b[^>]*\bdata-local-path=["']([^"']+)["'][^>]*>/gi

  for (const event of project.events) {
    const html = event.content || ''
    let match: RegExpExecArray | null
    while ((match = regex.exec(html)) !== null) {
      const value = match[1]?.trim()
      if (value) refs.add(value)
    }
  }

  return [...refs]
}

function escapeRegExp(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function detectExtFromMime(mime: string): string {
  const lower = mime.toLowerCase()
  if (lower === 'image/png') return '.png'
  if (lower === 'image/jpeg') return '.jpg'
  if (lower === 'image/webp') return '.webp'
  if (lower === 'image/gif') return '.gif'
  return '.bin'
}

function detectExtFromDataUrl(dataUrl: string): string {
  const match = dataUrl.match(/^data:([^;]+);base64,/i)
  if (!match) return '.bin'
  return detectExtFromMime(match[1])
}

function replaceImgAttributeTag(tag: string, attrName: string, attrValue: string): string {
  const regex = new RegExp(`${attrName}=["'][^"']*["']`, 'i')
  if (regex.test(tag)) {
    return tag.replace(regex, `${attrName}="${attrValue}"`)
  }
  return tag.replace('<img', `<img ${attrName}="${attrValue}"`)
}

function isLikelyLocalFilePath(src: string): boolean {
  if (!src) return false
  if (/^data:/i.test(src)) return false
  if (/^https?:\/\//i.test(src)) return false
  if (/^file:/i.test(src)) return false
  if (/^assets\//i.test(src)) return false
  if (/^[a-zA-Z]:[\\/]/.test(src)) return true
  return src.startsWith('\\\\') || src.startsWith('/')
}

function toFileUrl(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/')
  const prefixed = normalized.startsWith('/') ? normalized : `/${normalized}`
  return `file://${prefixed}`
}

function normalizeInlineImageHtmlForStorage(html: string): string {
  const imgTagRegex = /<img\b[^>]*>/gi
  return (html || '').replace(imgTagRegex, (tag) => {
    const srcMatch = tag.match(/\bsrc=["']([^"']+)["']/i)
    const localPathMatch = tag.match(/\bdata-local-path=["']([^"']+)["']/i)
    const localPath = localPathMatch?.[1]
    const src = srcMatch?.[1]

    if (!localPath || !src || (!/^data:image\//i.test(src) && !/^file:/i.test(src) && !isLikelyLocalFilePath(src))) {
      return tag
    }

    return replaceImgAttributeTag(tag, 'src', localPath)
  })
}

function normalizeInlineImageHtmlForEditing(html: string): string {
  const imgTagRegex = /<img\b[^>]*>/gi
  return (html || '').replace(imgTagRegex, (tag) => {
    const srcMatch = tag.match(/\bsrc=["']([^"']+)["']/i)
    const localPathMatch = tag.match(/\bdata-local-path=["']([^"']+)["']/i)
    const localPath = localPathMatch?.[1]
    const src = srcMatch?.[1]

    if (!localPath || !src || !isLikelyLocalFilePath(src)) {
      return tag
    }

    return replaceImgAttributeTag(tag, 'src', toFileUrl(localPath))
  })
}

function mapProjectEventContent(
  project: TimelineProject,
  mapper: (html: string) => string
): TimelineProject {
  return {
    ...project,
    events: project.events.map((event) => ({
      ...event,
      content: mapper(event.content || '<p></p>')
    }))
  }
}

function normalizeProjectForStorage(project: TimelineProject): TimelineProject {
  return mapProjectEventContent(project, normalizeInlineImageHtmlForStorage)
}

function normalizeProjectForRenderer(project: TimelineProject): TimelineProject {
  return mapProjectEventContent(project, normalizeInlineImageHtmlForEditing)
}

async function prepareExportProjectAssets(
  project: TimelineProject,
  exportDir: string,
  strategy: ExportImageStrategy
): Promise<{ project: TimelineProject; assetFiles: string[] }> {
  if (strategy === 'inline') {
    return { project, assetFiles: [] }
  }

  const assetDir = join(exportDir, 'assets', 'images')
  await mkdir(assetDir, { recursive: true })

  const assetFiles: string[] = []
  let imageIndex = 0

  const nextEvents = await Promise.all(
    project.events.map(async (event) => {
      const html = event.content || ''
      const imgTagRegex = /<img\b[^>]*>/gi
      const tags = html.match(imgTagRegex)
      if (!tags || tags.length === 0) return event

      let nextHtml = html
      for (const tag of tags) {
        const srcMatch = tag.match(/\bsrc=["']([^"']+)["']/i)
        if (!srcMatch?.[1]) continue

        const src = srcMatch[1]
        const localPathMatch = tag.match(/\bdata-local-path=["']([^"']+)["']/i)
        const localPath = localPathMatch?.[1]

        let fileBuffer: Buffer | null = null
        let ext = '.bin'

        if (localPath) {
          try {
            fileBuffer = await readFile(localPath)
            ext = normalizeImageExt(localPath)
          } catch {
            fileBuffer = null
          }
        }

        if (!fileBuffer && /^data:image\//i.test(src)) {
          const base64 = src.replace(/^data:[^;]+;base64,/i, '')
          try {
            fileBuffer = Buffer.from(base64, 'base64')
            ext = detectExtFromDataUrl(src)
          } catch {
            fileBuffer = null
          }
        }

        if (!fileBuffer) {
          continue
        }

        const fileName = `img-${String(imageIndex++).padStart(4, '0')}${ext}`
        const targetPath = join(assetDir, fileName)
        await writeFile(targetPath, fileBuffer)
        const relativeSrc = `assets/images/${fileName}`
        assetFiles.push(relativeSrc)

        const replacedTag = replaceImgAttributeTag(tag, 'src', relativeSrc)
        nextHtml = nextHtml.replace(new RegExp(escapeRegExp(tag), 'g'), replacedTag)
      }

      return {
        ...event,
        content: nextHtml
      }
    })
  )

  return {
    project: {
      ...project,
      events: nextEvents
    },
    assetFiles
  }
}

function createZipFromDirectory(sourceDir: string, zipPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const ps = spawn(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `Compress-Archive -Path "${sourceDir}\\*" -DestinationPath "${zipPath}" -Force`
      ],
      {
        windowsHide: true
      }
    )

    let stderr = ''
    ps.stderr.on('data', (chunk) => {
      stderr += chunk.toString()
    })

    ps.on('error', (error) => {
      reject(error)
    })

    ps.on('close', (code) => {
      if (code === 0) {
        resolve()
        return
      }
      reject(new Error(stderr || `Compress-Archive failed with code ${code}`))
    })
  })
}

function collectCoverImageRefs(project: TimelineProject): string[] {
  const refs = new Set<string>()
  for (const event of project.events) {
    const path = event.coverImagePath?.trim()
    if (path) refs.add(path)
  }
  return [...refs]
}

function buildExportManifest(project: TimelineProject, artifacts: ExportManifest['artifacts']): ExportManifest {
  const tags = new Set<string>()
  for (const event of project.events) {
    for (const tag of event.tags) {
      if (tag.trim()) tags.add(tag)
    }
  }

  return {
    exportedAt: new Date().toISOString(),
    projectId: project.id,
    projectName: project.name,
    schemaVersion: project.schemaVersion,
    isFictional: project.isFictional,
    eventCount: project.events.length,
    tagCount: tags.size,
    coverImageRefs: collectCoverImageRefs(project),
    inlineImageRefs: collectInlineImageRefs(project),
    artifacts,
    imageStrategy: EXPORT_IMAGE_STRATEGY
  }
}

async function cleanupUnusedInlineImages(project: TimelineProject): Promise<{ scanned: number; referenced: number; deleted: number }> {
  const inlineDir = join(getRuntimeDataRootDir(), 'inline-images')
  await mkdir(inlineDir, { recursive: true })

  const files = await readdir(inlineDir)
  const referenced = collectReferencedInlineImageNames(project)
  let deleted = 0

  await Promise.all(
    files.map(async (name) => {
      if (referenced.has(name)) return
      const target = join(inlineDir, name)
      try {
        await unlink(target)
        deleted += 1
      } catch {
        // noop: file may be locked or already removed
      }
    })
  )

  return {
    scanned: files.length,
    referenced: referenced.size,
    deleted
  }
}

interface StorageCleanupInput {
  target: TimelineCleanupTarget
  keepLatest?: number
  project?: TimelineProject
}

function getDefaultCleanupKeepLatest(target: TimelineCleanupTarget): number {
  if (target === 'current-project-exports') return 5
  if (target === 'autosnapshots') return 10
  return 0
}

function normalizeKeepLatest(value: number | undefined, target: TimelineCleanupTarget): number {
  const fallback = getDefaultCleanupKeepLatest(target)
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.max(0, Math.floor(value))
}

async function buildCleanupPlanItem(input: {
  key: string
  label: string
  path: string
  relatedPaths?: string[]
  reason: string
}): Promise<TimelineCleanupPlanItem> {
  const paths = input.relatedPaths?.length ? input.relatedPaths : [input.path]
  const stats = await Promise.all(paths.map((targetPath) => scanPathStats(targetPath)))

  return {
    ...input,
    relatedPaths: paths,
    exists: stats.some((item) => item.exists),
    fileCount: stats.reduce((sum, item) => sum + item.fileCount, 0),
    directoryCount: stats.reduce((sum, item) => sum + item.directoryCount, 0),
    sizeBytes: stats.reduce((sum, item) => sum + item.sizeBytes, 0)
  }
}

async function buildExportCleanupItems(project: TimelineProject, keepLatest: number): Promise<TimelineCleanupPlanItem[]> {
  const projectExportDir = join(getRuntimeDataRootDir(), 'exports', sanitizeProjectIdForPath(project.id))
  await mkdir(projectExportDir, { recursive: true })

  const entries = await readdir(projectExportDir, { withFileTypes: true })
  const groups = new Map<number, { timestamp: number; dirPath?: string; zipPath?: string }>()

  for (const entry of entries) {
    const dirMatch = entry.isDirectory() ? entry.name.match(/^timeline-(\d+)$/) : null
    const zipMatch = entry.isFile() ? entry.name.match(/^timeline-(\d+)\.zip$/) : null
    const timestamp = Number(dirMatch?.[1] ?? zipMatch?.[1])
    if (!Number.isFinite(timestamp)) continue

    const group = groups.get(timestamp) ?? { timestamp }
    if (dirMatch) group.dirPath = join(projectExportDir, entry.name)
    if (zipMatch) group.zipPath = join(projectExportDir, entry.name)
    groups.set(timestamp, group)
  }

  const removable = [...groups.values()].sort((a, b) => b.timestamp - a.timestamp).slice(keepLatest)

  return Promise.all(
    removable.map((group) => {
      const paths = [group.dirPath, group.zipPath].filter((item): item is string => Boolean(item))
      return buildCleanupPlanItem({
        key: `export-${group.timestamp}`,
        label: `旧导出：${new Date(group.timestamp).toLocaleString()}`,
        path: paths[0],
        relatedPaths: paths,
        reason: `保留最近 ${keepLatest} 次导出，清理更旧的导出目录与 ZIP。`
      })
    })
  )
}

async function buildAutoSnapshotCleanupItems(keepLatest: number): Promise<TimelineCleanupPlanItem[]> {
  const snapshotDir = join(getRuntimeDataRootDir(), 'backups', 'autosnapshots')
  await mkdir(snapshotDir, { recursive: true })

  const names = (await readdir(snapshotDir)).filter((name) => name.endsWith('.json')).sort().reverse()
  const removable = names.slice(keepLatest)

  return Promise.all(
    removable.map((name) =>
      buildCleanupPlanItem({
        key: `autosnapshot-${name}`,
        label: `自动快照：${name}`,
        path: join(snapshotDir, name),
        reason: `保留最新 ${keepLatest} 份自动快照，清理更旧快照。`
      })
    )
  )
}

async function buildUnusedInlineImageCleanupItems(project: TimelineProject): Promise<TimelineCleanupPlanItem[]> {
  const inlineDir = join(getRuntimeDataRootDir(), 'inline-images')
  await mkdir(inlineDir, { recursive: true })

  const referenced = collectReferencedInlineImageNames(project)
  const entries = await readdir(inlineDir, { withFileTypes: true })
  const removable = entries.filter((entry) => entry.isFile() && !referenced.has(entry.name))

  return Promise.all(
    removable.map((entry) =>
      buildCleanupPlanItem({
        key: `unused-inline-${entry.name}`,
        label: `未引用正文图：${entry.name}`,
        path: join(inlineDir, entry.name),
        reason: '当前项目正文内容未引用该图片文件。'
      })
    )
  )
}

async function buildDuplicateUnusedResourceCleanupItems(): Promise<TimelineCleanupPlanItem[]> {
  const report = await buildResourceIndexReport()
  const groups = new Map<string, TimelineResourceIndexEntry[]>()

  for (const entry of report.entries) {
    const key = `${entry.sha256}:${entry.sizeBytes}`
    groups.set(key, [...(groups.get(key) ?? []), entry])
  }

  const removable: TimelineResourceIndexEntry[] = []
  for (const group of groups.values()) {
    if (group.length <= 1) continue
    const sorted = [...group].sort((a, b) => {
      if (a.usageCount !== b.usageCount) return b.usageCount - a.usageCount
      return a.fileName.localeCompare(b.fileName, 'zh-CN')
    })

    const keep = sorted[0]
    for (const entry of sorted.slice(1)) {
      if (entry.usageCount > 0) continue
      removable.push(entry)
    }

    // all unreferenced: keep one, clean rest
    if (keep.usageCount === 0) {
      for (const entry of sorted.slice(1)) {
        if (!removable.includes(entry)) {
          removable.push(entry)
        }
      }
    }
  }

  return Promise.all(
    removable.map((entry) =>
      buildCleanupPlanItem({
        key: `duplicate-unused-${entry.kind}-${entry.fileName}`,
        label: `重复未引用资源：${entry.fileName}`,
        path: entry.path,
        reason: '同 hash 资源中仅保留 1 份，清理未引用的重复副本。'
      })
    )
  )
}

async function buildStorageCleanupPreview(input: StorageCleanupInput): Promise<TimelineCleanupPreview> {
  const target = input.target
  const keepLatest = normalizeKeepLatest(input.keepLatest, target)
  const project = normalizeTimelineProject(input.project ?? getProjectFromStore())

  let items: TimelineCleanupPlanItem[] = []
  if (target === 'current-project-exports') {
    items = await buildExportCleanupItems(project, keepLatest)
  } else if (target === 'autosnapshots') {
    items = await buildAutoSnapshotCleanupItems(keepLatest)
  } else if (target === 'unused-inline-images') {
    items = await buildUnusedInlineImageCleanupItems(project)
  } else if (target === 'duplicate-unused-resources') {
    items = await buildDuplicateUnusedResourceCleanupItems()
  }

  return {
    generatedAt: new Date().toISOString(),
    target,
    keepLatest,
    items,
    totalFileCount: items.reduce((sum, item) => sum + item.fileCount, 0),
    totalSizeBytes: items.reduce((sum, item) => sum + item.sizeBytes, 0)
  }
}

async function runStorageCleanup(input: StorageCleanupInput): Promise<TimelineCleanupResult> {
  const preview = await buildStorageCleanupPreview(input)
  let deletedCount = 0
  let deletedSizeBytes = 0
  const failedItems: TimelineCleanupResult['failedItems'] = []

  for (const item of preview.items) {
    const paths = item.relatedPaths?.length ? item.relatedPaths : [item.path]
    try {
      await Promise.all(paths.map((targetPath) => rm(targetPath, { recursive: true, force: true })))
      deletedCount += 1
      deletedSizeBytes += item.sizeBytes
    } catch (error) {
      failedItems.push({
        path: item.path,
        message: error instanceof Error ? error.message : 'unknown error'
      })
    }
  }

  return {
    ...preview,
    deletedCount,
    deletedSizeBytes,
    failedItems
  }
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

  // Build range segment section
  const segments = project.rangeSegments ?? []
  const segmentSection = segments.length > 0
    ? `<section class="segments">
      <h2>时间区段</h2>
      ${segments
        .map((seg) => {
          const color = seg.color || '#CFE0FF'
          const trackName = project.tracks.find((t) => t.id === seg.trackId)?.name ?? '未知轨道'
          return `<div class="segment" style="border-left: 3px solid ${color}; background: ${color}18;">
        <strong>${escapeHtml(seg.name)}</strong>
        <span class="segment-meta">${escapeHtml(trackName)}</span>
        ${seg.summary ? `<p>${escapeHtml(seg.summary)}</p>` : ''}
      </div>`
        })
        .join('\n')}
    </section>`
    : ''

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
      .segments { margin-bottom: 24px; }
      .segments h2 { font-size: 16px; margin-bottom: 10px; color: #374151; }
      .segment { padding: 10px 14px; border-radius: 8px; margin-bottom: 8px; }
      .segment strong { display: block; font-size: 14px; }
      .segment-meta { font-size: 12px; color: #6b7280; }
      .segment p { margin: 4px 0 0; font-size: 13px; color: #4b5563; }
      .event-card { border: 1px solid #e5e7eb; border-radius: 10px; padding: 16px; margin-bottom: 14px; }
      .event-card h2 { margin: 0 0 6px; }
      .meta { font-size: 13px; color: #6b7280; margin-bottom: 8px; }
      .content p { line-height: 1.7; }
    </style>
  </head>
  <body>
    <h1>${escapeHtml(project.name)}</h1>
    <div class="sub">模式：${project.isFictional ? '架空纪元' : '公历模式'} · 事件数：${project.events.length}</div>
    ${segmentSection}
    ${sections}
  </body>
</html>`
}

const turndown = new TurndownService({
  headingStyle: 'atx',
  bulletListMarker: '-',
  codeBlockStyle: 'fenced',
  emDelimiter: '*',
  strongDelimiter: '**'
})

turndown.use((turndownPluginGfm as { gfm: TurndownService.Plugin }).gfm)

turndown.addRule('imagePreserve', {
  filter: 'img',
  replacement: (_content, node) => {
    const element = node as HTMLImageElement
    const src = element.getAttribute('src') || ''
    const alt = element.getAttribute('alt') || 'image'
    if (!src) return ''
    return `![${alt}](${src})`
  }
})

function buildExportMarkdown(project: TimelineProject): string {
  const sortedEvents = sortTimelineEvents(project.events)
  const header = `# ${project.name}\n\n- 模式：${project.isFictional ? '架空纪元' : '公历模式'}\n- 事件数：${project.events.length}\n`

  // Build range segment section
  const segments = project.rangeSegments ?? []
  const segmentSection = segments.length > 0
    ? `\n---\n\n## 时间区段\n\n${segments
        .map((seg) => {
          const trackName = project.tracks.find((t) => t.id === seg.trackId)?.name ?? '未知轨道'
          const summary = seg.summary ? `\n> ${seg.summary}\n` : ''
          return `### 🔹 ${seg.name}\n\n轨道：${trackName}${summary}`
        })
        .join('\n\n')}\n\n---\n`
    : '\n---\n'

  const body = sortedEvents
    .map((event) => {
      const tags = event.tags.length > 0 ? `\n标签：${event.tags.map((tag) => `#${tag}`).join(' ')}` : ''
      const content = turndown.turndown(event.content || '<p></p>')
      return `\n## ${event.title}\n\n时间：${event.date.displayLabel}${tags}\n\n${event.summary}\n\n${content}\n`
    })
    .join('\n---\n')

  return `${header}${segmentSection}${body}`
}

const PROJECT_STORE_KEY = 'timelineProject'
const PROJECTS_MAP_STORE_KEY = 'timelineProjectsMap'
const WORKSPACE_STATE_STORE_KEY = 'timelineWorkspaceState'
const PROJECT_UPDATED_CHANNEL = 'timeline:project-updated'

let companionWindow: BrowserWindow | null = null

type TimelineStore = {
  [PROJECT_STORE_KEY]: TimelineProject
  [PROJECTS_MAP_STORE_KEY]: Record<string, TimelineProject>
  [WORKSPACE_STATE_STORE_KEY]: TimelineWorkspaceState
}

const StoreCtor = (Store as unknown as { default?: typeof Store }).default ?? Store

const store = new StoreCtor<TimelineStore>({
  defaults: {
    [PROJECT_STORE_KEY]: normalizeTimelineProject(DEFAULT_TIMELINE_PROJECT),
    [PROJECTS_MAP_STORE_KEY]: {
      [DEFAULT_TIMELINE_PROJECT.id]: normalizeTimelineProject(DEFAULT_TIMELINE_PROJECT)
    },
    [WORKSPACE_STATE_STORE_KEY]: {
      currentProjectId: DEFAULT_TIMELINE_PROJECT.id,
      projects: [
        {
          id: DEFAULT_TIMELINE_PROJECT.id,
          name: DEFAULT_TIMELINE_PROJECT.name,
          updatedAt: Date.now()
        }
      ],
      recentProjectIds: [DEFAULT_TIMELINE_PROJECT.id]
    }
  }
})

function toProjectMeta(project: TimelineProject): TimelineProjectMeta {
  const updatedAt = project.events.reduce((max, event) => Math.max(max, event.updatedAt), Date.now())
  return {
    id: project.id,
    name: project.name,
    updatedAt
  }
}

function getProjectsMapFromStore(): Record<string, TimelineProject> {
  const rawMap = store.get(PROJECTS_MAP_STORE_KEY, {})
  const next: Record<string, TimelineProject> = {}

  for (const [projectId, project] of Object.entries(rawMap)) {
    next[projectId] = normalizeTimelineProject(project)
  }

  if (Object.keys(next).length === 0) {
    const fallback = normalizeTimelineProject(store.get(PROJECT_STORE_KEY, DEFAULT_TIMELINE_PROJECT))
    next[fallback.id] = fallback
  }

  store.set(PROJECTS_MAP_STORE_KEY, next)
  return next
}

function saveProjectsMapToStore(projectsMap: Record<string, TimelineProject>): void {
  store.set(PROJECTS_MAP_STORE_KEY, projectsMap)
}

function getWorkspaceStateFromStore(projectsMap: Record<string, TimelineProject>): TimelineWorkspaceState {
  const raw = store.get(WORKSPACE_STATE_STORE_KEY, {
    currentProjectId: Object.keys(projectsMap)[0],
    projects: [],
    recentProjectIds: []
  })

  const validProjectIds = new Set(Object.keys(projectsMap))
  const projects = Object.values(projectsMap).map(toProjectMeta)
  const currentProjectId = validProjectIds.has(raw.currentProjectId)
    ? raw.currentProjectId
    : (projects[0]?.id ?? DEFAULT_TIMELINE_PROJECT.id)
  const recentProjectIds = (raw.recentProjectIds || []).filter((id) => validProjectIds.has(id))

  const normalized: TimelineWorkspaceState = {
    currentProjectId,
    projects,
    recentProjectIds: recentProjectIds.includes(currentProjectId) ? recentProjectIds : [currentProjectId, ...recentProjectIds]
  }

  store.set(WORKSPACE_STATE_STORE_KEY, normalized)
  return normalized
}

function saveWorkspaceStateToStore(state: TimelineWorkspaceState): void {
  store.set(WORKSPACE_STATE_STORE_KEY, state)
}

function putRecentProjectId(state: TimelineWorkspaceState, projectId: string): TimelineWorkspaceState {
  return {
    ...state,
    recentProjectIds: [projectId, ...state.recentProjectIds.filter((id) => id !== projectId)].slice(0, 20)
  }
}

function getProjectFromStore(): TimelineProject {
  const projectsMap = getProjectsMapFromStore()
  const workspace = getWorkspaceStateFromStore(projectsMap)
  const current = projectsMap[workspace.currentProjectId] ?? normalizeTimelineProject(DEFAULT_TIMELINE_PROJECT)

  store.set(PROJECT_STORE_KEY, current)
  return normalizeProjectForRenderer(current)
}

function saveProjectToStore(project: TimelineProject): TimelineProject {
  const normalized = normalizeProjectForStorage(normalizeTimelineProject(project))

  const projectsMap = getProjectsMapFromStore()
  projectsMap[normalized.id] = normalized
  saveProjectsMapToStore(projectsMap)

  const workspace = getWorkspaceStateFromStore(projectsMap)
  const nextWorkspace = putRecentProjectId(
    {
      ...workspace,
      currentProjectId: normalized.id,
      projects: Object.values(projectsMap).map(toProjectMeta)
    },
    normalized.id
  )
  saveWorkspaceStateToStore(nextWorkspace)

  store.set(PROJECT_STORE_KEY, normalized)
  return normalizeProjectForRenderer(normalized)
}

function listProjectsFromStore(): TimelineWorkspaceState {
  const projectsMap = getProjectsMapFromStore()
  return getWorkspaceStateFromStore(projectsMap)
}

function createProjectInStore(input?: { name?: string; isFictional?: boolean }): TimelineProject {
  const now = Date.now()
  const project = normalizeTimelineProject({
    id: `project-${now}`,
    name: input?.name?.trim() || `新项目 ${new Date(now).toLocaleString()}`,
    isFictional: input?.isFictional ?? true,
    events: []
  })

  const projectsMap = getProjectsMapFromStore()
  projectsMap[project.id] = project
  saveProjectsMapToStore(projectsMap)

  const workspace = getWorkspaceStateFromStore(projectsMap)
  const nextWorkspace = putRecentProjectId(
    {
      ...workspace,
      currentProjectId: project.id,
      projects: Object.values(projectsMap).map(toProjectMeta)
    },
    project.id
  )
  saveWorkspaceStateToStore(nextWorkspace)
  store.set(PROJECT_STORE_KEY, project)

  return normalizeProjectForRenderer(project)
}

function createUniqueProjectId(projectsMap: Record<string, TimelineProject>, prefix = 'project'): string {
  let nextId = `${prefix}-${Date.now()}`
  let seed = 1
  while (projectsMap[nextId]) {
    nextId = `${prefix}-${Date.now()}-${seed++}`
  }
  return nextId
}

function duplicateProjectInStore(input: { projectId: string; name?: string }): TimelineProject {
  const sourceProjectId = input.projectId?.trim()
  if (!sourceProjectId) throw new Error('projectId 不能为空')

  const projectsMap = getProjectsMapFromStore()
  const sourceProject = projectsMap[sourceProjectId]
  if (!sourceProject) throw new Error(`项目不存在：${sourceProjectId}`)

  const duplicateId = createUniqueProjectId(projectsMap, sourceProjectId)
  const duplicateName = input.name?.trim() || `${sourceProject.name}（副本）`

  const duplicated = normalizeProjectForStorage(normalizeTimelineProject({
    ...sourceProject,
    id: duplicateId,
    name: duplicateName
  }))

  projectsMap[duplicated.id] = duplicated
  saveProjectsMapToStore(projectsMap)

  const workspace = getWorkspaceStateFromStore(projectsMap)
  const nextWorkspace = putRecentProjectId(
    {
      ...workspace,
      currentProjectId: duplicated.id,
      projects: Object.values(projectsMap).map(toProjectMeta)
    },
    duplicated.id
  )
  saveWorkspaceStateToStore(nextWorkspace)
  store.set(PROJECT_STORE_KEY, duplicated)

  return normalizeProjectForRenderer(duplicated)
}

function importProjectInStore(rawProject: unknown): TimelineProject {
  if (!rawProject || typeof rawProject !== 'object') {
    throw new Error('导入文件格式不正确：缺少项目对象')
  }

  const projectsMap = getProjectsMapFromStore()
  const normalized = normalizeTimelineProject(rawProject as Partial<TimelineProject>)
  const importedId = projectsMap[normalized.id] ? createUniqueProjectId(projectsMap, normalized.id) : normalized.id
  const importedName = projectsMap[normalized.id] ? `${normalized.name}（导入）` : normalized.name

  const imported = normalizeProjectForStorage(normalizeTimelineProject({
    ...normalized,
    id: importedId,
    name: importedName
  }))

  projectsMap[imported.id] = imported
  saveProjectsMapToStore(projectsMap)

  const workspace = getWorkspaceStateFromStore(projectsMap)
  const nextWorkspace = putRecentProjectId(
    {
      ...workspace,
      currentProjectId: imported.id,
      projects: Object.values(projectsMap).map(toProjectMeta)
    },
    imported.id
  )
  saveWorkspaceStateToStore(nextWorkspace)
  store.set(PROJECT_STORE_KEY, imported)

  return normalizeProjectForRenderer(imported)
}

interface WorkspaceBackupPayload {
  exportedAt: string
  version: number
  workspace: TimelineWorkspaceState
  projects: TimelineProject[]
}

const AUTO_BACKUP_MAX_FILES = 20

async function writeAutoWorkspaceBackupSnapshot(): Promise<void> {
  const backupDir = join(getRuntimeDataRootDir(), 'backups', 'autosnapshots')
  await mkdir(backupDir, { recursive: true })

  const payload = buildWorkspaceBackupPayload()
  const filePath = join(backupDir, `autosnapshot-${Date.now()}.json`)
  await writeFile(filePath, JSON.stringify(payload, null, 2), 'utf-8')

  const names = (await readdir(backupDir)).filter((name) => name.endsWith('.json')).sort()
  const overflow = names.slice(0, Math.max(0, names.length - AUTO_BACKUP_MAX_FILES))
  await Promise.all(overflow.map((name) => rm(join(backupDir, name), { force: true })))
}

async function restoreWorkspaceFromLatestAutoSnapshotInStore(): Promise<TimelineProject | null> {
  const backupDir = join(getRuntimeDataRootDir(), 'backups', 'autosnapshots')
  await mkdir(backupDir, { recursive: true })

  const names = (await readdir(backupDir)).filter((name) => name.endsWith('.json')).sort().reverse()
  const latest = names[0]
  if (!latest) return null

  const latestPath = join(backupDir, latest)
  let parsed: unknown
  try {
    const raw = await readFile(latestPath, 'utf-8')
    parsed = JSON.parse(raw)
  } catch (error) {
    throw new Error(`读取自动快照失败：${error instanceof Error ? error.message : 'unknown error'}`)
  }

  return importWorkspaceBackupPayload(parsed)
}

function buildWorkspaceBackupPayload(): WorkspaceBackupPayload {
  const projectsMap = getProjectsMapFromStore()
  const workspace = getWorkspaceStateFromStore(projectsMap)

  return {
    exportedAt: new Date().toISOString(),
    version: 1,
    workspace,
    projects: Object.values(projectsMap).map((project) => normalizeProjectForStorage(normalizeTimelineProject(project)))
  }
}

function importWorkspaceBackupPayload(rawPayload: unknown): TimelineProject {
  if (!rawPayload || typeof rawPayload !== 'object') {
    throw new Error('备份文件格式不正确')
  }

  const payload = rawPayload as Partial<WorkspaceBackupPayload>
  const sourceProjects = Array.isArray(payload.projects) ? payload.projects : []
  if (sourceProjects.length === 0) {
    throw new Error('备份文件中没有可导入项目')
  }

  const projectsMap = getProjectsMapFromStore()
  const importedIdMap = new Map<string, string>()
  const importedProjectIds: string[] = []

  for (const sourceProject of sourceProjects) {
    const normalized = normalizeTimelineProject(sourceProject)
    const finalId = projectsMap[normalized.id] ? createUniqueProjectId(projectsMap, normalized.id) : normalized.id
    const finalName = projectsMap[normalized.id] ? `${normalized.name}（备份导入）` : normalized.name

    const imported = normalizeTimelineProject({
      ...normalized,
      id: finalId,
      name: finalName
    })

    projectsMap[imported.id] = imported
    importedIdMap.set(normalized.id, imported.id)
    importedProjectIds.push(imported.id)
  }

  saveProjectsMapToStore(projectsMap)

  const existingWorkspace = getWorkspaceStateFromStore(projectsMap)
  const backupWorkspace = payload.workspace
  const mappedCurrentId = backupWorkspace?.currentProjectId ? importedIdMap.get(backupWorkspace.currentProjectId) : undefined
  const fallbackCurrentId = importedProjectIds[0]
  const nextCurrentProjectId =
    (mappedCurrentId && projectsMap[mappedCurrentId] ? mappedCurrentId : undefined) ?? fallbackCurrentId

  const mappedRecentFromBackup = (backupWorkspace?.recentProjectIds || [])
    .map((id) => importedIdMap.get(id))
    .filter((id): id is string => Boolean(id && projectsMap[id]))

  const nextWorkspace = putRecentProjectId(
    {
      ...existingWorkspace,
      currentProjectId: nextCurrentProjectId,
      projects: Object.values(projectsMap).map(toProjectMeta),
      recentProjectIds: [...mappedRecentFromBackup, ...existingWorkspace.recentProjectIds]
    },
    nextCurrentProjectId
  )

  saveWorkspaceStateToStore(nextWorkspace)
  const nextCurrent = projectsMap[nextCurrentProjectId]
  store.set(PROJECT_STORE_KEY, nextCurrent)

  return nextCurrent
}

function switchProjectInStore(projectId: string): TimelineProject {
  const projectsMap = getProjectsMapFromStore()
  const target = projectsMap[projectId]
  if (!target) {
    throw new Error(`项目不存在：${projectId}`)
  }

  const workspace = getWorkspaceStateFromStore(projectsMap)
  const nextWorkspace = putRecentProjectId(
    {
      ...workspace,
      currentProjectId: projectId,
      projects: Object.values(projectsMap).map(toProjectMeta)
    },
    projectId
  )
  saveWorkspaceStateToStore(nextWorkspace)
  store.set(PROJECT_STORE_KEY, target)

  return normalizeProjectForRenderer(target)
}

function createTrackInStore(input: {
  projectId: string
  name?: string
  color?: string
}): TimelineProject {
  const projectId = input.projectId?.trim()
  if (!projectId) throw new Error('projectId 不能为空')

  const projectsMap = getProjectsMapFromStore()
  const target = projectsMap[projectId]
  if (!target) throw new Error(`项目不存在：${projectId}`)

  const normalized = normalizeTimelineProject(target)
  const now = Date.now()
  const maxOrder = normalized.tracks.reduce((max, track) => Math.max(max, track.order), -1)
  const nextTrack = {
    id: `trk-${now}`,
    name: input.name?.trim() || `新轨道 ${normalized.tracks.length + 1}`,
    order: maxOrder + 1,
    color: input.color?.trim() || undefined,
    visible: true,
    createdAt: now,
    updatedAt: now
  }

  const nextProject = normalizeProjectForStorage(
    normalizeTimelineProject({
      ...normalized,
      tracks: [...normalized.tracks, nextTrack]
    })
  )

  projectsMap[projectId] = nextProject
  saveProjectsMapToStore(projectsMap)

  const workspace = getWorkspaceStateFromStore(projectsMap)
  saveWorkspaceStateToStore({
    ...workspace,
    projects: Object.values(projectsMap).map(toProjectMeta)
  })

  if (workspace.currentProjectId === projectId) {
    store.set(PROJECT_STORE_KEY, nextProject)
  }

  return normalizeProjectForRenderer(nextProject)
}

function renameTrackInStore(input: {
  projectId: string
  trackId: string
  name: string
}): TimelineProject {
  const projectId = input.projectId?.trim()
  const trackId = input.trackId?.trim()
  const name = input.name?.trim()
  if (!projectId) throw new Error('projectId 不能为空')
  if (!trackId) throw new Error('trackId 不能为空')
  if (!name) throw new Error('轨道名称不能为空')

  const projectsMap = getProjectsMapFromStore()
  const target = projectsMap[projectId]
  if (!target) throw new Error(`项目不存在：${projectId}`)

  const normalized = normalizeTimelineProject(target)
  if (!normalized.tracks.some((track) => track.id === trackId)) {
    throw new Error(`轨道不存在：${trackId}`)
  }

  const now = Date.now()
  const nextProject = normalizeProjectForStorage(
    normalizeTimelineProject({
      ...normalized,
      tracks: normalized.tracks.map((track) =>
        track.id === trackId
          ? {
              ...track,
              name,
              updatedAt: now
            }
          : track
      )
    })
  )

  projectsMap[projectId] = nextProject
  saveProjectsMapToStore(projectsMap)

  const workspace = getWorkspaceStateFromStore(projectsMap)
  saveWorkspaceStateToStore({
    ...workspace,
    projects: Object.values(projectsMap).map(toProjectMeta)
  })

  if (workspace.currentProjectId === projectId) {
    store.set(PROJECT_STORE_KEY, nextProject)
  }

  return normalizeProjectForRenderer(nextProject)
}

function reorderTracksInStore(input: {
  projectId: string
  trackIdsInOrder: string[]
}): TimelineProject {
  const projectId = input.projectId?.trim()
  if (!projectId) throw new Error('projectId 不能为空')

  const projectsMap = getProjectsMapFromStore()
  const target = projectsMap[projectId]
  if (!target) throw new Error(`项目不存在：${projectId}`)

  const normalized = normalizeTimelineProject(target)
  const idSet = new Set(normalized.tracks.map((track) => track.id))
  const provided = input.trackIdsInOrder.filter((id) => idSet.has(id))
  const missing = normalized.tracks.map((track) => track.id).filter((id) => !provided.includes(id))
  const order = [...provided, ...missing]
  const now = Date.now()

  const nextProject = normalizeProjectForStorage(
    normalizeTimelineProject({
      ...normalized,
      tracks: order.map((trackId, index) => {
        const track = normalized.tracks.find((item) => item.id === trackId)
        return {
          ...track!,
          order: index,
          updatedAt: now
        }
      })
    })
  )

  projectsMap[projectId] = nextProject
  saveProjectsMapToStore(projectsMap)

  const workspace = getWorkspaceStateFromStore(projectsMap)
  saveWorkspaceStateToStore({
    ...workspace,
    projects: Object.values(projectsMap).map(toProjectMeta)
  })

  if (workspace.currentProjectId === projectId) {
    store.set(PROJECT_STORE_KEY, nextProject)
  }

  return normalizeProjectForRenderer(nextProject)
}

function toggleTrackVisibilityInStore(input: {
  projectId: string
  trackId: string
  visible: boolean
}): TimelineProject {
  const projectId = input.projectId?.trim()
  const trackId = input.trackId?.trim()
  if (!projectId) throw new Error('projectId 不能为空')
  if (!trackId) throw new Error('trackId 不能为空')

  const projectsMap = getProjectsMapFromStore()
  const target = projectsMap[projectId]
  if (!target) throw new Error(`项目不存在：${projectId}`)

  const normalized = normalizeTimelineProject(target)
  const exists = normalized.tracks.some((track) => track.id === trackId)
  if (!exists) throw new Error(`轨道不存在：${trackId}`)

  const visibleTracks = normalized.tracks.filter((track) => track.visible)
  if (!input.visible && visibleTracks.length <= 1 && visibleTracks[0]?.id === trackId) {
    throw new Error('至少保留一个可见轨道')
  }

  const now = Date.now()
  const nextProject = normalizeProjectForStorage(
    normalizeTimelineProject({
      ...normalized,
      tracks: normalized.tracks.map((track) =>
        track.id === trackId
          ? {
              ...track,
              visible: input.visible,
              updatedAt: now
            }
          : track
      )
    })
  )

  projectsMap[projectId] = nextProject
  saveProjectsMapToStore(projectsMap)

  const workspace = getWorkspaceStateFromStore(projectsMap)
  saveWorkspaceStateToStore({
    ...workspace,
    projects: Object.values(projectsMap).map(toProjectMeta)
  })

  if (workspace.currentProjectId === projectId) {
    store.set(PROJECT_STORE_KEY, nextProject)
  }

  return normalizeProjectForRenderer(nextProject)
}

function renameProjectInStore(input: { projectId: string; name: string }): TimelineProject {
  const projectId = input.projectId?.trim()
  const name = input.name?.trim()
  if (!projectId) throw new Error('projectId 不能为空')
  if (!name) throw new Error('项目名称不能为空')

  const projectsMap = getProjectsMapFromStore()
  const target = projectsMap[projectId]
  if (!target) throw new Error(`项目不存在：${projectId}`)

  const renamed = normalizeProjectForStorage(normalizeTimelineProject({
    ...target,
    name
  }))
  projectsMap[projectId] = renamed
  saveProjectsMapToStore(projectsMap)

  const workspace = getWorkspaceStateFromStore(projectsMap)
  saveWorkspaceStateToStore({
    ...workspace,
    projects: Object.values(projectsMap).map(toProjectMeta)
  })

  if (workspace.currentProjectId === projectId) {
    store.set(PROJECT_STORE_KEY, renamed)
  }

  return normalizeProjectForRenderer(renamed)
}

async function deleteProjectInStore(projectId: string): Promise<TimelineProject> {
  const normalizedId = projectId?.trim()
  if (!normalizedId) throw new Error('projectId 不能为空')

  const projectsMap = getProjectsMapFromStore()
  const ids = Object.keys(projectsMap)
  if (!projectsMap[normalizedId]) {
    throw new Error(`项目不存在：${normalizedId}`)
  }
  if (ids.length <= 1) {
    throw new Error('至少保留一个项目，无法删除最后一个项目')
  }

  delete projectsMap[normalizedId]
  saveProjectsMapToStore(projectsMap)

  const workspace = getWorkspaceStateFromStore(projectsMap)
  const fallbackProjectId =
    workspace.recentProjectIds.find((id) => id !== normalizedId && Boolean(projectsMap[id])) || Object.keys(projectsMap)[0]

  const nextWorkspace = putRecentProjectId(
    {
      ...workspace,
      currentProjectId: fallbackProjectId,
      projects: Object.values(projectsMap).map(toProjectMeta),
      recentProjectIds: workspace.recentProjectIds.filter((id) => id !== normalizedId)
    },
    fallbackProjectId
  )
  saveWorkspaceStateToStore(nextWorkspace)

  const nextCurrent = projectsMap[fallbackProjectId]
  store.set(PROJECT_STORE_KEY, nextCurrent)

  const exportRootDir = join(getRuntimeDataRootDir(), 'exports')
  const deletedProjectExportDir = join(exportRootDir, sanitizeProjectIdForPath(normalizedId))
  await rm(deletedProjectExportDir, { recursive: true, force: true })

  return normalizeProjectForRenderer(nextCurrent)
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

  ipcMain.handle('timeline:switch-project', async (_, projectId: string) => {
    const project = switchProjectInStore(projectId)
    broadcastProjectUpdated(project)
    return project
  })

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
    const prepared = await prepareExportProjectAssets(normalized, exportDir, EXPORT_IMAGE_STRATEGY)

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

  // Cross-window event sync: main → companion (event selected)
  ipcMain.handle('timeline:notify-event-selected', async (event, projectId: string, eventId: string) => {
    for (const win of BrowserWindow.getAllWindows()) {
      if (win.webContents.id !== event.sender.id) {
        win.webContents.send('timeline:event-selected', projectId, eventId)
      }
    }
  })

  // Cross-window event sync: companion → main (event clicked in companion)
  ipcMain.handle('timeline:notify-event-clicked-in-companion', async (_event, projectId: string, eventId: string) => {
    const allWindows = BrowserWindow.getAllWindows()
    // Send to the main window (first non-companion window)
    for (const win of allWindows) {
      win.webContents.send('timeline:event-clicked-in-companion', projectId, eventId)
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
