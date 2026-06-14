import { useEffect, type RefObject } from 'react'
import {
  DEFAULT_TIMELINE_PROJECT,
  normalizeTimelineProject,
  type TimelineEvent,
  type TimelineProject,
  type TimelineWorkspaceState
} from '../../../shared/timeline'
import { EVENT_PAGE_SIZE } from '../types'

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tagName = target.tagName.toLowerCase()
  if (tagName === 'input' || tagName === 'textarea' || target.isContentEditable) return true
  return Boolean(target.closest('[contenteditable="true"]'))
}

export function useAppEffects(params: {
  projectId: string | undefined
  activeTags: string[]
  selectedEventId: string | null
  selectedEventInVisible: boolean
  filteredEvents: TimelineEvent[]
  projectEvents: TimelineEvent[] | undefined
  coverPathsKey: string
  projectFilterInputRef: RefObject<HTMLInputElement | null>
  setEventVisibleCount: (updater: (prev: number) => number) => void
  setWorkspace: (workspace: TimelineWorkspaceState) => void
  setProjectFromExternal: (project: TimelineProject, options?: { preserveSelection?: boolean }) => void
  showNotice: (kind: 'error' | 'success' | 'info', message: string) => void
  setLoading: (loading: boolean) => void
  setCoverThumbMap: (map: Record<string, string>) => void
}): void {
  const {
    projectId,
    activeTags,
    selectedEventId,
    selectedEventInVisible,
    filteredEvents,
    projectEvents,
    coverPathsKey,
    projectFilterInputRef,
    setEventVisibleCount,
    setWorkspace,
    setProjectFromExternal,
    showNotice,
    setLoading,
    setCoverThumbMap
  } = params

  // Reset pagination when project or tags change
  useEffect(() => {
    setEventVisibleCount(() => EVENT_PAGE_SIZE)
  }, [projectId, activeTags, setEventVisibleCount])

  // Auto-expand page when selected event is beyond visible count
  useEffect(() => {
    if (!selectedEventId || selectedEventInVisible || filteredEvents.length === 0) return
    const index = filteredEvents.findIndex((event) => event.id === selectedEventId)
    if (index < 0) return
    const expectedVisibleCount = Math.max(
      EVENT_PAGE_SIZE,
      Math.ceil((index + 1) / EVENT_PAGE_SIZE) * EVENT_PAGE_SIZE
    )
    setEventVisibleCount((prev) => (prev < expectedVisibleCount ? expectedVisibleCount : prev))
  }, [selectedEventId, selectedEventInVisible, filteredEvents, setEventVisibleCount])

  // Initial load
  useEffect(() => {
    const run = async (): Promise<void> => {
      try {
        const initialWorkspace = await window.api.listProjects()
        setWorkspace(initialWorkspace)
        const data = await window.api.getProject()
        if (!data) {
          showNotice('info', '未读取到项目数据，已回退到默认示例项目。')
          setProjectFromExternal(normalizeTimelineProject(DEFAULT_TIMELINE_PROJECT))
          return
        }
        setProjectFromExternal(normalizeTimelineProject(data))
      } catch (err) {
        showNotice('error', err instanceof Error ? err.message : '读取项目失败')
        setProjectFromExternal(normalizeTimelineProject(DEFAULT_TIMELINE_PROJECT))
      } finally {
        setLoading(false)
      }
    }
    run()
  }, [setProjectFromExternal, setWorkspace, showNotice, setLoading])

  // Project update listener (IPC from other windows)
  useEffect(() => {
    const dispose = window.api.onProjectUpdated((nextProject) => {
      setProjectFromExternal(nextProject, { preserveSelection: true })
    })
    return () => {
      dispose()
    }
  }, [setProjectFromExternal])

  // Global Ctrl+K handler for project filter
  useEffect(() => {
    const handleGlobalKeyDown = (event: KeyboardEvent): void => {
      if (isEditableTarget(event.target)) return

      const isMetaK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k'
      if (isMetaK) {
        event.preventDefault()
        projectFilterInputRef.current?.focus()
        projectFilterInputRef.current?.select()
      }
    }

    window.addEventListener('keydown', handleGlobalKeyDown)
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown)
    }
  }, [projectFilterInputRef])

  // Load cover image thumbnails — depends on coverPathsKey (stable string),
  // NOT projectEvents (unstable reference on every store update)
  useEffect(() => {
    let active = true

    const run = async (): Promise<void> => {
      if (!projectEvents || projectEvents.length === 0) return
      const eventsWithCover = projectEvents.filter((e) => Boolean(e.coverImagePath))
      if (eventsWithCover.length === 0) {
        if (active) setCoverThumbMap({})
        return
      }
      const entries = await Promise.all(
        eventsWithCover.map(async (event) => {
          const path = event.coverImagePath
          if (!path) return null
          const exists = await window.api.checkFileExists(path)
          if (!exists) return null
          const resolved = await window.api.resolveCoverImage(path)
          if (!resolved) return null
          return [event.id, resolved] as const
        })
      )

      if (!active) return
      const next: Record<string, string> = {}
      for (const item of entries) {
        if (!item) continue
        next[item[0]] = item[1]
      }
      setCoverThumbMap(next)
    }

    void run()

    return () => {
      active = false
    }
  }, [coverPathsKey, setCoverThumbMap]) // eslint-disable-line react-hooks/exhaustive-deps
}
