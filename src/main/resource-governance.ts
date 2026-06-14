import { join } from 'path'
import { mkdir, readdir, readFile, rm, unlink, writeFile } from 'node:fs/promises'
import {
  normalizeTimelineProject,
  type TimelineCleanupPlanItem,
  type TimelineCleanupPreview,
  type TimelineCleanupResult,
  type TimelineCleanupTarget,
  type TimelineProject,
  type TimelineResourceIndexEntry,
  type TimelineResourceManifest,
  type TimelineResourceIndexReport,
  type TimelineResourceKind,
  type TimelineStorageStats
} from '../shared/timeline'
import { getProjectsMapFromStore, getProjectFromStore, store } from './store'
import {
  basename,
  getBufferSha256,
  getRuntimeDataRootDir,
  getResourceManifestPath,
  sanitizeProjectIdForPath,
  scanPathStats
} from './utils'

// ---------------------------------------------------------------------------
// Storage statistics
// ---------------------------------------------------------------------------

export async function buildStorageStats(): Promise<TimelineStorageStats> {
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

// ---------------------------------------------------------------------------
// Resource indexing
// ---------------------------------------------------------------------------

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

export async function buildResourceIndexReport(): Promise<TimelineResourceIndexReport> {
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

// ---------------------------------------------------------------------------
// Cleanup: unused inline images
// ---------------------------------------------------------------------------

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

export async function cleanupUnusedInlineImages(project: TimelineProject): Promise<{ scanned: number; referenced: number; deleted: number }> {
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

// ---------------------------------------------------------------------------
// Cleanup plan builder
// ---------------------------------------------------------------------------

export interface StorageCleanupInput {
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

export async function buildStorageCleanupPreview(input: StorageCleanupInput): Promise<TimelineCleanupPreview> {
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

export async function runStorageCleanup(input: StorageCleanupInput): Promise<TimelineCleanupResult> {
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
