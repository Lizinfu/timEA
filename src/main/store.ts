import { join } from 'path'
import { rm } from 'node:fs/promises'
import Store from 'electron-store'
import {
  DEFAULT_TIMELINE_PROJECT,
  normalizeTimelineProject,
  type TimelineProject,
  type TimelineProjectMeta,
  type TimelineWorkspaceState
} from '../shared/timeline'
import { normalizeProjectForRenderer, normalizeProjectForStorage } from './normalization'
import { sanitizeProjectIdForPath, getRuntimeDataRootDir } from './utils'

// ---------------------------------------------------------------------------
// Store constants & initialization
// ---------------------------------------------------------------------------

const PROJECT_STORE_KEY = 'timelineProject'
const PROJECTS_MAP_STORE_KEY = 'timelineProjectsMap'
const WORKSPACE_STATE_STORE_KEY = 'timelineWorkspaceState'

export const PROJECT_UPDATED_CHANNEL = 'timeline:project-updated'

type TimelineStore = {
  [PROJECT_STORE_KEY]: TimelineProject
  [PROJECTS_MAP_STORE_KEY]: Record<string, TimelineProject>
  [WORKSPACE_STATE_STORE_KEY]: TimelineWorkspaceState
}

const StoreCtor = (Store as unknown as { default?: typeof Store }).default ?? Store

export const store = new StoreCtor<TimelineStore>({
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

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

export function toProjectMeta(project: TimelineProject): TimelineProjectMeta {
  const updatedAt = project.events.reduce((max, event) => Math.max(max, event.updatedAt), Date.now())
  return {
    id: project.id,
    name: project.name,
    updatedAt
  }
}

export function getProjectsMapFromStore(): Record<string, TimelineProject> {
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

export function saveProjectsMapToStore(projectsMap: Record<string, TimelineProject>): void {
  store.set(PROJECTS_MAP_STORE_KEY, projectsMap)
}

export function getWorkspaceStateFromStore(projectsMap: Record<string, TimelineProject>): TimelineWorkspaceState {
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

export function saveWorkspaceStateToStore(state: TimelineWorkspaceState): void {
  store.set(WORKSPACE_STATE_STORE_KEY, state)
}

export function putRecentProjectId(state: TimelineWorkspaceState, projectId: string): TimelineWorkspaceState {
  return {
    ...state,
    recentProjectIds: [projectId, ...state.recentProjectIds.filter((id) => id !== projectId)].slice(0, 20)
  }
}

export function createUniqueProjectId(projectsMap: Record<string, TimelineProject>, prefix = 'project'): string {
  let nextId = `${prefix}-${Date.now()}`
  let seed = 1
  while (projectsMap[nextId]) {
    nextId = `${prefix}-${Date.now()}-${seed++}`
  }
  return nextId
}

// ---------------------------------------------------------------------------
// Exported store operations
// ---------------------------------------------------------------------------

export function getProjectFromStore(): TimelineProject {
  const projectsMap = getProjectsMapFromStore()
  const workspace = getWorkspaceStateFromStore(projectsMap)
  const current = projectsMap[workspace.currentProjectId] ?? normalizeTimelineProject(DEFAULT_TIMELINE_PROJECT)

  store.set(PROJECT_STORE_KEY, current)
  return normalizeProjectForRenderer(current)
}

export function saveProjectToStore(project: TimelineProject): TimelineProject {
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

export function listProjectsFromStore(): TimelineWorkspaceState {
  const projectsMap = getProjectsMapFromStore()
  return getWorkspaceStateFromStore(projectsMap)
}

export function createProjectInStore(input?: { name?: string; isFictional?: boolean }): TimelineProject {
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

export function duplicateProjectInStore(input: { projectId: string; name?: string }): TimelineProject {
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

export function importProjectInStore(rawProject: unknown): TimelineProject {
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

export function switchProjectInStore(projectId: string): TimelineProject {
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

export function renameProjectInStore(input: { projectId: string; name: string }): TimelineProject {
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

export async function deleteProjectInStore(projectId: string): Promise<TimelineProject> {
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

export function createTrackInStore(input: {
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

export function renameTrackInStore(input: {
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

export function reorderTracksInStore(input: {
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

export function toggleTrackVisibilityInStore(input: {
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
