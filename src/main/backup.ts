import { join } from 'path'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import {
  normalizeTimelineProject,
  type TimelineProject,
  type TimelineWorkspaceState
} from '../shared/timeline'
import {
  createUniqueProjectId,
  getProjectsMapFromStore,
  getWorkspaceStateFromStore,
  putRecentProjectId,
  saveProjectsMapToStore,
  saveWorkspaceStateToStore,
  store,
  toProjectMeta
} from './store'
import { getRuntimeDataRootDir } from './utils'
import { normalizeProjectForStorage, normalizeProjectForRenderer } from './normalization'

// ---------------------------------------------------------------------------
// Backup types
// ---------------------------------------------------------------------------

interface WorkspaceBackupPayload {
  exportedAt: string
  version: number
  workspace: TimelineWorkspaceState
  projects: TimelineProject[]
}

const AUTO_BACKUP_MAX_FILES = 20

// ---------------------------------------------------------------------------
// Backup payload building
// ---------------------------------------------------------------------------

export function buildWorkspaceBackupPayload(): WorkspaceBackupPayload {
  const projectsMap = getProjectsMapFromStore()
  const workspace = getWorkspaceStateFromStore(projectsMap)

  return {
    exportedAt: new Date().toISOString(),
    version: 1,
    workspace,
    projects: Object.values(projectsMap).map((project) => normalizeProjectForStorage(normalizeTimelineProject(project)))
  }
}

export function importWorkspaceBackupPayload(rawPayload: unknown): TimelineProject {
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
  store.set('timelineProject', nextCurrent)

  return normalizeProjectForRenderer(nextCurrent)
}

// ---------------------------------------------------------------------------
// Auto-snapshot operations
// ---------------------------------------------------------------------------

export async function writeAutoWorkspaceBackupSnapshot(): Promise<void> {
  const backupDir = join(getRuntimeDataRootDir(), 'backups', 'autosnapshots')
  await mkdir(backupDir, { recursive: true })

  const payload = buildWorkspaceBackupPayload()
  const filePath = join(backupDir, `autosnapshot-${Date.now()}.json`)
  await writeFile(filePath, JSON.stringify(payload, null, 2), 'utf-8')

  const names = (await readdir(backupDir)).filter((name) => name.endsWith('.json')).sort()
  const overflow = names.slice(0, Math.max(0, names.length - AUTO_BACKUP_MAX_FILES))
  await Promise.all(overflow.map((name) => rm(join(backupDir, name), { force: true })))
}

export async function restoreWorkspaceFromLatestAutoSnapshotInStore(): Promise<TimelineProject | null> {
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
