import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import {
  DEFAULT_TIMELINE_PROJECT,
  normalizeTimelineProject,
  sortTimelineEvents,
  type TimelineCleanupPreview,
  type TimelineCleanupTarget,
  type TimelineResourceIndexReport,
  type TimelineStorageStats,
  type TimelineWorkspaceState
} from '../../shared/timeline'
import EventListPanel from './components/EventListPanel'
import { useTimelineStore } from './store/timelineStore'

const EventEditorPanel = lazy(() => import('./components/EventEditorPanel'))

type NoticeKind = 'error' | 'success' | 'info'

interface UiNotice {
  kind: NoticeKind
  message: string
}

interface ExportArtifacts {
  jsonPath: string
  htmlPath: string
  mdPath: string
  manifestPath?: string
  zipPath?: string
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tagName = target.tagName.toLowerCase()
  if (tagName === 'input' || tagName === 'textarea' || target.isContentEditable) return true
  return Boolean(target.closest('[contenteditable="true"]'))
}

function isCompanionMode(): boolean {
  const params = new URLSearchParams(window.location.search)
  return params.get('mode') === 'companion'
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  return `${value.toFixed(value >= 10 || unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`
}

function toLocalFileUrl(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/')
  const prefixed = normalized.startsWith('/') ? normalized : `/${normalized}`
  return `file://${prefixed}`
}

function getCleanupTargetLabel(target: TimelineCleanupTarget): string {
  if (target === 'current-project-exports') return '旧导出清理'
  if (target === 'autosnapshots') return '自动快照清理'
  if (target === 'duplicate-unused-resources') return '重复未引用资源清理'
  return '未引用正文图清理'
}

const EVENT_PAGE_SIZE = 120

function App(): React.JSX.Element {
  const companionMode = isCompanionMode()

  const project = useTimelineStore((state) => state.project)
  const selectedEventId = useTimelineStore((state) => state.selectedEventId)
  const hasLocalChanges = useTimelineStore((state) => state.hasLocalChanges)
  const setProjectFromExternal = useTimelineStore((state) => state.setProjectFromExternal)
  const selectEvent = useTimelineStore((state) => state.selectEvent)
  const addEvent = useTimelineStore((state) => state.addEvent)
  const addEventAndGetProject = useTimelineStore((state) => state.addEventAndGetProject)
  const removeSelectedEvent = useTimelineStore((state) => state.removeSelectedEvent)
  const updateSelectedEvent = useTimelineStore((state) => state.updateSelectedEvent)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<UiNotice | null>(null)
  const [lastExportArtifacts, setLastExportArtifacts] = useState<ExportArtifacts | null>(null)
  const [storageStats, setStorageStats] = useState<TimelineStorageStats | null>(null)
  const [resourceIndex, setResourceIndex] = useState<TimelineResourceIndexReport | null>(null)
  const [cleanupPreview, setCleanupPreview] = useState<TimelineCleanupPreview | null>(null)
  const [activeTags, setActiveTags] = useState<string[]>([])
  const [workspace, setWorkspace] = useState<TimelineWorkspaceState | null>(null)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [activeRightTab, setActiveRightTab] = useState<'timeline' | 'editor'>('editor')
  const renameInputRef = useRef<HTMLInputElement | null>(null)
  const projectFilterInputRef = useRef<HTMLInputElement | null>(null)
  const [projectFilterKeyword, setProjectFilterKeyword] = useState('')
  const [eventVisibleCount, setEventVisibleCount] = useState(EVENT_PAGE_SIZE)
  const [timelineZoom, setTimelineZoom] = useState(1)
  const [timelinePan, setTimelinePan] = useState(0)
  const [collapsedTrackIds, setCollapsedTrackIds] = useState<Set<string>>(new Set())
  const [pendingRangeStartEventId, setPendingRangeStartEventId] = useState<string | null>(null)
  const [selectedRangeSegmentId, setSelectedRangeSegmentId] = useState<string | null>(null)
  const [rangeCreateMode, setRangeCreateMode] = useState(false)
  const [dragState, setDragState] = useState<{ startX: number; currentX: number } | null>(null)
  const [coverThumbMap, setCoverThumbMap] = useState<Record<string, string>>({})

  const addRangeSegment = useTimelineStore((state) => state.addRangeSegment)
  const removeRangeSegment = useTimelineStore((state) => state.removeRangeSegment)

  const showNotice = (kind: NoticeKind, message: string): void => {
    setNotice({ kind, message })
  }

  const sortedEvents = useMemo(() => {
    if (!project) return []
    return sortTimelineEvents(project.events)
  }, [project])

  const availableTags = useMemo(() => {
    const set = new Set<string>()
    for (const event of sortedEvents) {
      for (const tag of event.tags) {
        if (tag.trim()) set.add(tag)
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'zh-CN'))
  }, [sortedEvents])

  const filteredEvents = useMemo(() => {
    if (activeTags.length === 0) return sortedEvents
    return sortedEvents.filter((event) => activeTags.every((tag) => event.tags.includes(tag)))
  }, [sortedEvents, activeTags])

  const visibleEvents = useMemo(() => {
    return filteredEvents.slice(0, eventVisibleCount)
  }, [filteredEvents, eventVisibleCount])

  const hasMoreEvents = filteredEvents.length > visibleEvents.length

  const sortedTracks = useMemo(() => {
    if (!project) return []
    return project.tracks.slice().sort((a, b) => a.order - b.order)
  }, [project])

  const trackEventCountMap = useMemo(() => {
    const map = new Map<string, number>()
    for (const event of filteredEvents) {
      map.set(event.trackId, (map.get(event.trackId) ?? 0) + 1)
    }
    return map
  }, [filteredEvents])

  const timelineRange = useMemo(() => {
    if (filteredEvents.length === 0) return { min: 0, max: 1, span: 1 }
    const values = filteredEvents.map((e) => e.date.sortValue)
    const min = Math.min(...values)
    const max = Math.max(...values)
    return { min, max, span: Math.max(1, max - min) }
  }, [filteredEvents])

  const mapSortValueToAxisRatio = (sortValue: number): number => {
    if (filteredEvents.length === 0) return 0.5
    return Math.max(0, Math.min(1, (sortValue - timelineRange.min) / timelineRange.span))
  }

  const transformTimelineRatio = (ratio: number): number => {
    return (ratio - 0.5) * timelineZoom + 0.5 + timelinePan
  }

  const toTimelinePercent = (ratio: number): string => {
    const transformed = transformTimelineRatio(ratio)
    return `${Math.max(0.02, Math.min(0.98, transformed)) * 100}%`
  }

  const timelineTicks = useMemo(() => {
    if (filteredEvents.length === 0) return []
    const sorted = [...filteredEvents].sort((a, b) => a.date.sortValue - b.date.sortValue)
    const maxTicks = 6
    const sampled = sorted.length <= maxTicks
      ? sorted
      : Array.from({ length: maxTicks }, (_, i) => sorted[Math.round((i * (sorted.length - 1)) / (maxTicks - 1))])
    return sampled.map((event, i) => ({
      id: `tick-${event.id}-${i}`,
      ratio: mapSortValueToAxisRatio(event.date.sortValue),
      label: event.date.displayLabel
    }))
  }, [filteredEvents])

  const selectedEventInVisible = useMemo(() => {
    if (!selectedEventId) return false
    return visibleEvents.some((event) => event.id === selectedEventId)
  }, [visibleEvents, selectedEventId])

  const projectOptions = useMemo(() => {
    if (!workspace) return []
    const keyword = projectFilterKeyword.trim().toLocaleLowerCase('zh-CN')
    if (!keyword) {
      return workspace.projects
    }

    const recentOrder = new Map(workspace.recentProjectIds.map((id, index) => [id, index]))

    return workspace.projects
      .filter((item) => item.name.toLocaleLowerCase('zh-CN').includes(keyword))
      .sort((a, b) => {
        const aOrder = recentOrder.get(a.id) ?? Number.MAX_SAFE_INTEGER
        const bOrder = recentOrder.get(b.id) ?? Number.MAX_SAFE_INTEGER
        if (aOrder !== bOrder) return aOrder - bOrder
        return a.name.localeCompare(b.name, 'zh-CN')
      })
  }, [workspace, projectFilterKeyword])

  const projectFilterMatchCount = useMemo(() => {
    if (!workspace) return 0
    const keyword = projectFilterKeyword.trim().toLocaleLowerCase('zh-CN')
    if (!keyword) return workspace.projects.length
    return workspace.projects.filter((item) =>
      item.name.toLocaleLowerCase('zh-CN').includes(keyword)
    ).length
  }, [workspace, projectFilterKeyword])

  const selectProjectValue = useMemo(() => {
    const currentId = workspace?.currentProjectId ?? project?.id ?? ''
    if (!currentId) return ''
    return projectOptions.some((item) => item.id === currentId) ? currentId : ''
  }, [workspace?.currentProjectId, project?.id, projectOptions])

  const selectedEvent = useMemo(() => {
    if (!project || visibleEvents.length === 0) return null
    if (!selectedEventId) return visibleEvents[0]
    return visibleEvents.find((event) => event.id === selectedEventId) ?? visibleEvents[0]
  }, [project, visibleEvents, selectedEventId])

  useEffect(() => {
    setEventVisibleCount(EVENT_PAGE_SIZE)
  }, [project?.id, activeTags])

  useEffect(() => {
    if (!selectedEventId || selectedEventInVisible || filteredEvents.length === 0) return
    const index = filteredEvents.findIndex((event) => event.id === selectedEventId)
    if (index < 0) return
    const expectedVisibleCount = Math.max(
      EVENT_PAGE_SIZE,
      Math.ceil((index + 1) / EVENT_PAGE_SIZE) * EVENT_PAGE_SIZE
    )
    setEventVisibleCount((prev) => (prev < expectedVisibleCount ? expectedVisibleCount : prev))
  }, [selectedEventId, selectedEventInVisible, filteredEvents])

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
  }, [setProjectFromExternal])

  useEffect(() => {
    const dispose = window.api.onProjectUpdated((nextProject) => {
      setProjectFromExternal(nextProject, { preserveSelection: true })
    })
    return () => {
      dispose()
    }
  }, [setProjectFromExternal])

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
  }, [])

  // Load cover image thumbnails
  useEffect(() => {
    let active = true

    const run = async (): Promise<void> => {
      if (!project) return
      const eventsWithCover = project.events.filter((e) => Boolean(e.coverImagePath))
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
  }, [project?.events])

  const saveProject = async (): Promise<void> => {
    if (!project) return
    setSaving(true)
    setNotice(null)
    try {
      const saved = await window.api.saveProject(project)
      setProjectFromExternal(saved)
      setWorkspace(await window.api.listProjects())
      showNotice('success', '保存完成。')
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '保存项目失败')
    } finally {
      setSaving(false)
    }
  }

  const quickAddFromCompanion = async (): Promise<void> => {
    const nextProject = addEventAndGetProject()
    if (!nextProject) return

    setSaving(true)
    setNotice(null)
    try {
      const saved = await window.api.saveProject(nextProject)
      setProjectFromExternal(saved)
      setWorkspace(await window.api.listProjects())
      showNotice('success', '快速添加并保存完成。')
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '快速添加失败')
    } finally {
      setSaving(false)
    }
  }

  const handleMarkRangeStart = (eventId: string): void => {
    setPendingRangeStartEventId(eventId)
    showNotice('info', '已设置区段起点，请选择终点事件后点击"设为终点"。')
  }

  const handleCreateRangeTo = (eventId: string): void => {
    if (!project || !pendingRangeStartEventId) return

    const startEvent = project.events.find((e) => e.id === pendingRangeStartEventId)
    const endEvent = project.events.find((e) => e.id === eventId)
    if (!startEvent || !endEvent) {
      showNotice('error', '创建区段失败：起点或终点事件不存在。')
      setPendingRangeStartEventId(null)
      return
    }

    if (startEvent.trackId !== endEvent.trackId) {
      showNotice('info', '当前仅支持同轨道创建区段。')
      return
    }

    const defaultName = `${startEvent.title} - ${endEvent.title}`.slice(0, 40)
    addRangeSegment({
      name: defaultName,
      startEventId: pendingRangeStartEventId,
      endEventId: eventId,
      trackId: startEvent.trackId,
      color: '#CFE0FF'
    })

    setPendingRangeStartEventId(null)
    showNotice('success', '区段已创建。')
  }

  // Ctrl+wheel zoom handler
  const handleWheel = (e: React.WheelEvent): void => {
    if (!e.ctrlKey && !e.metaKey) return
    e.preventDefault()

    const container = e.currentTarget as HTMLElement
    const rect = container.getBoundingClientRect()
    const mouseXRatio = (e.clientX - rect.left) / rect.width

    const zoomDelta = e.deltaY > 0 ? 0.9 : 1.1
    const newZoom = Math.max(0.3, Math.min(4.0, timelineZoom * zoomDelta))

    // Adjust pan to keep mouse position stable
    const newPan = timelinePan + (mouseXRatio - 0.5) * (timelineZoom - newZoom)

    setTimelineZoom(newZoom)
    setTimelinePan(Math.max(-0.5, Math.min(0.5, newPan)))
  }

  // Pan drag state
  const [panDragState, setPanDragState] = useState<{ startX: number; startPan: number } | null>(null)

  // Event drag state
  const [eventDragState, setEventDragState] = useState<{
    eventId: string
    startX: number
    containerWidth: number
    moved: boolean
  } | null>(null)

  // Pan drag handlers (shift+left click or middle click)
  const handlePanMouseDown = (e: React.MouseEvent): void => {
    if (!(e.button === 1 || (e.button === 0 && e.shiftKey))) return
    e.preventDefault()
    setPanDragState({ startX: e.clientX, startPan: timelinePan })
  }

  const handlePanMouseMove = (e: React.MouseEvent): void => {
    if (!panDragState) return
    const container = e.currentTarget as HTMLElement
    const rect = container.getBoundingClientRect()
    const dx = e.clientX - panDragState.startX
    const panDelta = dx / rect.width
    const newPan = panDragState.startPan + panDelta
    setTimelinePan(Math.max(-0.5, Math.min(0.5, newPan)))
  }

  const handlePanMouseUp = (): void => {
    setPanDragState(null)
  }

  // Event drag handlers
  const handleEventDragStart = (e: React.MouseEvent, eventId: string): void => {
    if (e.button !== 0 || e.shiftKey) return
    e.stopPropagation()
    const container = (e.target as HTMLElement).closest('[data-track-container]')
    if (!container) return
    const rect = container.getBoundingClientRect()
    setEventDragState({ eventId, startX: e.clientX, containerWidth: rect.width, moved: false })
  }

  const handleEventDragMove = (e: React.MouseEvent): void => {
    if (!eventDragState) return
    const dx = Math.abs(e.clientX - eventDragState.startX)
    if (dx > 3) {
      setEventDragState({ ...eventDragState, moved: true })
    }
  }

  const handleEventDragEnd = (e: React.MouseEvent): void => {
    if (!eventDragState || !eventDragState.moved) {
      setEventDragState(null)
      return
    }

    const dx = e.clientX - eventDragState.startX
    const panDelta = dx / eventDragState.containerWidth
    const ratioDelta = panDelta / timelineZoom

    // Find the event and calculate new sortValue
    const event = project?.events.find((ev) => ev.id === eventDragState.eventId)
    if (event) {
      const currentRatio = mapSortValueToAxisRatio(event.date.sortValue)
      const newRatio = Math.max(0, Math.min(1, currentRatio + ratioDelta))
      const newSortValue = timelineRange.min + newRatio * timelineRange.span

      // Generate new display label
      const year = Math.trunc(newSortValue / 10000)
      const month = Math.trunc((Math.abs(Math.trunc(newSortValue)) % 10000) / 100)
      const day = Math.abs(Math.trunc(newSortValue)) % 100
      let label = `${year}年`
      if (month >= 1 && month <= 12) {
        label += `${month}月`
        if (day >= 1 && day <= 31) {
          label += `${day}日`
        }
      }

      updateSelectedEvent((target) => ({
        ...target,
        date: { sortValue: newSortValue, displayLabel: label },
        updatedAt: Date.now()
      }))
    }

    setEventDragState(null)
  }

  const handleCanvasMouseDown = (e: React.MouseEvent, _trackId: string): void => {
    if (!rangeCreateMode) return
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    setDragState({ startX: e.clientX - rect.left, currentX: e.clientX - rect.left })
  }

  const handleCanvasMouseMove = (e: React.MouseEvent): void => {
    if (!dragState) return
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    setDragState({ ...dragState, currentX: e.clientX - rect.left })
  }

  const handleCanvasMouseUp = (e: React.MouseEvent, trackId: string): void => {
    if (!dragState || !project) return
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const endX = e.clientX - rect.left
    const width = rect.width

    // Calculate the ratio range from the drag
    const startRatio = Math.min(dragState.startX, endX) / width
    const endRatio = Math.max(dragState.startX, endX) / width

    // Find events in this track
    const trackEvents = filteredEvents
      .filter((ev) => ev.trackId === trackId)
      .map((ev) => ({
        event: ev,
        ratio: mapSortValueToAxisRatio(ev.date.sortValue)
      }))
      .sort((a, b) => a.ratio - b.ratio)

    // Find the nearest events to the drag range
    const startEvent = trackEvents.reduce((closest, curr) => {
      if (!closest) return curr
      return Math.abs(curr.ratio - startRatio) < Math.abs(closest.ratio - startRatio) ? curr : closest
    }, null as typeof trackEvents[0] | null)

    const endEvent = trackEvents.reduce((closest, curr) => {
      if (!closest) return curr
      return Math.abs(curr.ratio - endRatio) < Math.abs(closest.ratio - endRatio) ? curr : closest
    }, null as typeof trackEvents[0] | null)

    if (startEvent && endEvent && startEvent.event.id !== endEvent.event.id) {
      const defaultName = `${startEvent.event.title} - ${endEvent.event.title}`.slice(0, 40)
      addRangeSegment({
        name: defaultName,
        startEventId: startEvent.event.id,
        endEventId: endEvent.event.id,
        trackId,
        color: '#CFE0FF'
      })
      showNotice('success', '区段已创建。')
    }

    setDragState(null)
  }

  const visibleRangeSegments = useMemo(() => {
    if (!project?.rangeSegments) return []
    const eventMap = new Map(filteredEvents.map((e) => [e.id, e]))
    return project.rangeSegments
      .filter((seg) => eventMap.has(seg.startEventId) && eventMap.has(seg.endEventId))
      .map((seg) => {
        const startEvent = eventMap.get(seg.startEventId)!
        const endEvent = eventMap.get(seg.endEventId)!
        const leftRatio = mapSortValueToAxisRatio(startEvent.date.sortValue)
        const rightRatio = mapSortValueToAxisRatio(endEvent.date.sortValue)
        const left = Math.min(leftRatio, rightRatio)
        const right = Math.max(leftRatio, rightRatio)
        return {
          ...seg,
          left: Math.max(0.02, Math.min(0.98, transformTimelineRatio(left))) * 100,
          width: Math.max(1.5, (Math.max(0.02, Math.min(0.98, transformTimelineRatio(right))) - Math.max(0.02, Math.min(0.98, transformTimelineRatio(left)))) * 100)
        }
      })
  }, [project?.rangeSegments, filteredEvents, timelineZoom, timelinePan])

  const exportProjectArtifacts = async (): Promise<void> => {
    if (!project) return

    setSaving(true)
    setNotice(null)
    try {
      const result = await window.api.exportProject(project)
      setLastExportArtifacts({
        jsonPath: result.jsonPath,
        htmlPath: result.htmlPath,
        mdPath: result.mdPath,
        manifestPath: result.manifestPath,
        zipPath: result.zipPath
      })
      const extras = [
        result.manifestPath ? `Manifest=${result.manifestPath}` : '',
        result.zipPath ? `ZIP=${result.zipPath}` : ''
      ]
        .filter(Boolean)
        .join(' ｜ ')
      showNotice(
        'success',
        `导出完成：JSON=${result.jsonPath} ｜ HTML=${result.htmlPath} ｜ MD=${result.mdPath}${extras ? ` ｜ ${extras}` : ''}`
      )
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '导出失败')
    } finally {
      setSaving(false)
    }
  }

  const copyText = async (label: string, value?: string): Promise<void> => {
    if (!value) {
      showNotice('info', `${label} 路径暂不可用。`)
      return
    }

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value)
      } else {
        const textarea = document.createElement('textarea')
        textarea.value = value
        textarea.style.position = 'fixed'
        textarea.style.opacity = '0'
        document.body.appendChild(textarea)
        textarea.focus()
        textarea.select()
        document.execCommand('copy')
        document.body.removeChild(textarea)
      }
      showNotice('success', `${label} 路径已复制。`)
    } catch {
      showNotice('error', `${label} 路径复制失败，请手动复制。`)
    }
  }

  const copyAllExportPaths = async (): Promise<void> => {
    if (!lastExportArtifacts) {
      showNotice('info', '暂无可复制的导出路径。')
      return
    }

    const lines = [
      `JSON=${lastExportArtifacts.jsonPath}`,
      `HTML=${lastExportArtifacts.htmlPath}`,
      `MD=${lastExportArtifacts.mdPath}`,
      lastExportArtifacts.manifestPath ? `Manifest=${lastExportArtifacts.manifestPath}` : '',
      lastExportArtifacts.zipPath ? `ZIP=${lastExportArtifacts.zipPath}` : ''
    ]
      .filter(Boolean)
      .join('\n')

    await copyText('导出路径清单', lines)
  }

  const openExportDirectory = async (): Promise<void> => {
    setNotice(null)
    const ok = await window.api.openExportDirectory()
    if (!ok) {
      showNotice('error', '打开导出目录失败，请手动查看 runtime-data/exports。')
    }
  }

  const selectCoverImageForSelectedEvent = async (): Promise<void> => {
    setNotice(null)
    const selectedPath = await window.api.selectCoverImage()
    if (!selectedPath) return

    const importedPath = await window.api.importCoverImage(selectedPath)
    if (!importedPath) {
      showNotice('error', '封面图导入失败，请重试。')
      return
    }

    updateSelectedEvent((target) => ({
      ...target,
      coverImagePath: importedPath,
      updatedAt: Date.now()
    }))

    const nextProject = useTimelineStore.getState().project
    if (!nextProject) return

    setSaving(true)
    try {
      const saved = await window.api.saveProject(nextProject)
      setProjectFromExternal(saved, { preserveSelection: true })
      showNotice('success', '封面图已更新并保存。')
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '封面图保存失败，请重试。')
    } finally {
      setSaving(false)
    }
  }

  const selectInlineImageForContent = async (): Promise<{
    src: string
    localPath?: string
  } | null> => {
    setNotice(null)
    const selectedPath = await window.api.selectCoverImage()
    if (!selectedPath || !project) return null

    const importedPath = await window.api.importInlineImage(selectedPath)
    if (!importedPath) {
      showNotice('error', '正文图片导入失败，请重试。')
      return null
    }

    return {
      src: toLocalFileUrl(importedPath),
      localPath: importedPath
    }
  }

  const cleanupUnusedInlineImages = async (): Promise<void> => {
    if (!project) return
    setSaving(true)
    setNotice(null)
    try {
      const result = await window.api.cleanupUnusedInlineImages(project)
      showNotice(
        'success',
        `图片清理完成：扫描 ${result.scanned}，引用 ${result.referenced}，删除 ${result.deleted}`
      )
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '图片清理失败')
    } finally {
      setSaving(false)
    }
  }

  const previewStorageCleanup = async (
    target: TimelineCleanupTarget,
    keepLatest?: number
  ): Promise<void> => {
    if (!project) return
    setSaving(true)
    setNotice(null)
    try {
      const preview = await window.api.previewStorageCleanup({ target, keepLatest, project })
      setCleanupPreview(preview)
      showNotice(
        'success',
        `${getCleanupTargetLabel(target)}预览完成：候选 ${preview.items.length} 项，预计释放 ${formatBytes(preview.totalSizeBytes)}。`
      )
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '生成清理预览失败')
    } finally {
      setSaving(false)
    }
  }

  const runStorageCleanupFromPreview = async (): Promise<void> => {
    if (!project || !cleanupPreview) return

    if (cleanupPreview.items.length === 0) {
      showNotice('info', '当前清理预览没有可删除项目。')
      return
    }

    try {
      if (typeof window.confirm === 'function') {
        const confirmed = window.confirm(
          `确认执行「${getCleanupTargetLabel(cleanupPreview.target)}」吗？将尝试删除 ${cleanupPreview.items.length} 项，预计释放 ${formatBytes(
            cleanupPreview.totalSizeBytes
          )}。`
        )
        if (!confirmed) return
      }
    } catch {
      // ignore confirm failures and continue with explicit button action intent
    }

    setSaving(true)
    setNotice(null)
    try {
      const result = await window.api.runStorageCleanup({
        target: cleanupPreview.target,
        keepLatest: cleanupPreview.keepLatest,
        project
      })
      setCleanupPreview(result)
      const stats = await window.api.getStorageStats()
      setStorageStats(stats)
      if (result.failedItems.length > 0) {
        showNotice(
          'error',
          `清理部分完成：成功 ${result.deletedCount} 项，失败 ${result.failedItems.length} 项，已释放 ${formatBytes(result.deletedSizeBytes)}。`
        )
      } else {
        showNotice(
          'success',
          `清理完成：删除 ${result.deletedCount} 项，释放 ${formatBytes(result.deletedSizeBytes)}。`
        )
      }
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '执行清理失败')
    } finally {
      setSaving(false)
    }
  }

  const toggleTagFilter = (tag: string): void => {
    setActiveTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    )
  }

  const clearTagFilter = (): void => {
    setActiveTags([])
  }

  const switchProject = async (projectId: string): Promise<void> => {
    if (!projectId) return
    setSaving(true)
    setNotice(null)
    try {
      const switched = await window.api.switchProject(projectId)
      setProjectFromExternal(switched)
      setLastExportArtifacts(null)
      setProjectFilterKeyword('')
      setWorkspace(await window.api.listProjects())
      setActiveTags([])
      showNotice('success', `已切换项目：${switched.name}`)
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '切换项目失败')
    } finally {
      setSaving(false)
    }
  }

  const createProject = async (): Promise<void> => {
    let projectName: string | undefined
    try {
      if (typeof window.prompt === 'function') {
        const input = window.prompt('请输入新项目名称（可留空自动命名）：', '')
        if (input !== null) {
          projectName = input.trim() || undefined
        }
      }
    } catch {
      projectName = undefined
    }

    setSaving(true)
    setNotice(null)
    try {
      const created = await window.api.createProject({ name: projectName, isFictional: true })
      setProjectFromExternal(created)
      setLastExportArtifacts(null)
      setProjectFilterKeyword('')
      setWorkspace(await window.api.listProjects())
      setActiveTags([])
      showNotice('success', `项目已创建：${created.name}`)
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '创建项目失败')
    } finally {
      setSaving(false)
    }
  }

  const duplicateCurrentProject = async (): Promise<void> => {
    if (!project) return

    let projectName: string | undefined
    try {
      if (typeof window.prompt === 'function') {
        const input = window.prompt(
          '请输入副本项目名称（可留空自动命名）：',
          `${project.name}（副本）`
        )
        if (input !== null) {
          projectName = input.trim() || undefined
        }
      }
    } catch {
      projectName = undefined
    }

    setSaving(true)
    setNotice(null)
    try {
      const duplicated = await window.api.duplicateProject({
        projectId: project.id,
        name: projectName
      })
      setProjectFromExternal(duplicated)
      setLastExportArtifacts(null)
      setProjectFilterKeyword('')
      setWorkspace(await window.api.listProjects())
      setActiveTags([])
      showNotice('success', `项目副本已创建：${duplicated.name}`)
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '复制项目失败')
    } finally {
      setSaving(false)
    }
  }

  const importProjectFromFile = async (): Promise<void> => {
    setSaving(true)
    setNotice(null)
    try {
      const imported = await window.api.importProjectFromFile()
      if (!imported) {
        showNotice('info', '已取消导入。')
        return
      }

      setProjectFromExternal(imported)
      setLastExportArtifacts(null)
      setProjectFilterKeyword('')
      setWorkspace(await window.api.listProjects())
      setActiveTags([])
      showNotice('success', `项目已导入：${imported.name}`)
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '导入项目失败')
    } finally {
      setSaving(false)
    }
  }

  const exportWorkspaceBackup = async (): Promise<void> => {
    setSaving(true)
    setNotice(null)
    try {
      const result = await window.api.exportWorkspaceBackup()
      showNotice(
        'success',
        `工作区备份已导出：${result.backupPath}（共 ${result.projectCount} 个项目）`
      )
    } catch (err) {
      const message = err instanceof Error ? err.message : '导出工作区备份失败'
      if (message.includes('已取消导出备份')) {
        showNotice('info', '已取消导出工作区备份。')
      } else {
        showNotice('error', message)
      }
    } finally {
      setSaving(false)
    }
  }

  const importWorkspaceBackup = async (): Promise<void> => {
    setSaving(true)
    setNotice(null)
    try {
      const imported = await window.api.importWorkspaceBackupFromFile()
      if (!imported) {
        showNotice('info', '已取消导入工作区备份。')
        return
      }

      setProjectFromExternal(imported)
      setLastExportArtifacts(null)
      setProjectFilterKeyword('')
      setWorkspace(await window.api.listProjects())
      setActiveTags([])
      showNotice('success', `工作区备份导入完成，当前项目：${imported.name}`)
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '导入工作区备份失败')
    } finally {
      setSaving(false)
    }
  }

  const restoreFromLatestAutoSnapshot = async (): Promise<void> => {
    setSaving(true)
    setNotice(null)
    try {
      const restored = await window.api.restoreWorkspaceFromLatestAutoSnapshot()
      if (!restored) {
        showNotice('info', '未找到可恢复的自动快照。')
        return
      }

      setProjectFromExternal(restored)
      setLastExportArtifacts(null)
      setProjectFilterKeyword('')
      setWorkspace(await window.api.listProjects())
      setActiveTags([])
      showNotice('success', `已从最新自动快照恢复：${restored.name}`)
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '自动快照恢复失败')
    } finally {
      setSaving(false)
    }
  }

  const refreshStorageStats = async (): Promise<void> => {
    setSaving(true)
    setNotice(null)
    try {
      const stats = await window.api.getStorageStats()
      setStorageStats(stats)
      showNotice('success', `存储统计已更新，总占用 ${formatBytes(stats.totalRuntimeSizeBytes)}。`)
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '读取存储统计失败')
    } finally {
      setSaving(false)
    }
  }

  const refreshResourceIndex = async (): Promise<void> => {
    setSaving(true)
    setNotice(null)
    try {
      const report = await window.api.getResourceIndex()
      setResourceIndex(report)
      showNotice(
        'success',
        `资源索引已更新：文件 ${report.totalFileCount} 个，重复 ${report.duplicateFileCount} 个，未引用 ${report.unreferencedFileCount} 个。`
      )
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '生成资源索引失败')
    } finally {
      setSaving(false)
    }
  }

  const renameCurrentProject = async (): Promise<void> => {
    if (!project) return

    const nextName = (renameInputRef.current?.value ?? '').trim()

    if (!nextName) {
      showNotice('info', '项目名称不能为空。')
      return
    }

    setSaving(true)
    setNotice(null)
    try {
      const renamed = await window.api.renameProject({ projectId: project.id, name: nextName })
      setProjectFromExternal(renamed)
      setWorkspace(await window.api.listProjects())
      if (renameInputRef.current) {
        renameInputRef.current.value = renamed.name
      }
      showNotice('success', `项目已重命名为：${renamed.name}`)
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '重命名项目失败')
    } finally {
      setSaving(false)
    }
  }

  const deleteCurrentProject = async (): Promise<void> => {
    if (!project) return

    try {
      if (typeof window.confirm === 'function') {
        const confirmed = window.confirm(`确认删除项目「${project.name}」吗？该操作不可撤销。`)
        if (!confirmed) return
      }
    } catch {
      // ignore confirm failures and continue with explicit action intent
    }

    setSaving(true)
    setNotice(null)
    try {
      const nextCurrent = await window.api.deleteProject(project.id)
      setProjectFromExternal(nextCurrent)
      setLastExportArtifacts(null)
      setProjectFilterKeyword('')
      setWorkspace(await window.api.listProjects())
      setActiveTags([])
      showNotice('success', `项目已删除，当前切换为：${nextCurrent.name}`)
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '删除项目失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="min-h-screen w-full bg-[#F9F8F5] text-[#2C2E33]">
      <div className="flex min-h-screen w-full">
        {/* Left Sidebar */}
        {!companionMode && (
          <aside
            className={`shrink-0 bg-[#F0EFEA] text-[#4C505B] transition-all duration-300 ${
              sidebarCollapsed ? 'w-16' : 'w-64'
            }`}
          >
            <div className="flex h-full flex-col p-3">
              <div className="mb-3 flex items-center justify-between">
                <div className={`${sidebarCollapsed ? 'hidden' : 'block'}`}>
                  <p className="text-[11px] uppercase tracking-[0.12em] text-[#8B8D98]">Timeline</p>
                  <h2 className="text-sm font-semibold text-[#2C2E33]">Workspace</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSidebarCollapsed((prev) => !prev)}
                  className="rounded-md border border-[#DED8CD] bg-white/65 px-2 py-1 text-xs text-[#5F6470] hover:bg-white"
                >
                  {sidebarCollapsed ? '→' : '←'}
                </button>
              </div>

              {!sidebarCollapsed && (
                <div className="space-y-2 rounded-2xl border border-white/60 bg-white/65 p-2.5 backdrop-blur-md">
                  <p className="text-[11px] text-[#8B8D98]">项目筛选</p>
                  <input
                    ref={projectFilterInputRef}
                    value={projectFilterKeyword}
                    onChange={(event) => setProjectFilterKeyword(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && projectOptions.length > 0) {
                        event.preventDefault()
                        void switchProject(projectOptions[0].id)
                        return
                      }
                      if (event.key === 'Escape') {
                        event.preventDefault()
                        setProjectFilterKeyword('')
                      }
                    }}
                    placeholder="筛选项目..."
                    className="w-full rounded-md border border-[#DED8CD] bg-[#FFFEFB] px-2 py-1.5 text-xs text-[#2C2E33] placeholder:text-[#A0A3AE]"
                  />
                  <p className="text-[10px] text-[#8B8D98]">匹配 {projectFilterMatchCount} 项 · Ctrl/Cmd+K</p>

                  <select
                    value={selectProjectValue}
                    onChange={(event) => switchProject(event.target.value)}
                    className="w-full rounded-md border border-[#DED8CD] bg-[#FFFEFB] px-2 py-1.5 text-xs text-[#2C2E33]"
                  >
                    {projectOptions.length === 0 && <option value="">无匹配项目</option>}
                    {projectOptions.map((item) => (
                      <option key={item.id} value={item.id}>{item.name}</option>
                    ))}
                  </select>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button type="button" onClick={() => createProject()} className="btn-primary">新建</button>
                    <button type="button" onClick={() => duplicateCurrentProject()} className="btn-secondary">复制</button>
                    <button type="button" onClick={() => importProjectFromFile()} className="btn-secondary">导入</button>
                    <button type="button" onClick={() => deleteCurrentProject()} className="btn-danger">删除</button>
                  </div>

                  <input
                    key={project?.id ?? 'rename-project-input'}
                    defaultValue={project?.name ?? ''}
                    ref={renameInputRef}
                    placeholder="输入新项目名"
                    className="w-full rounded-md border border-[#DED8CD] bg-[#FFFEFB] px-2 py-1.5 text-xs text-[#2C2E33] placeholder:text-[#A0A3AE]"
                  />
                  <button type="button" onClick={() => renameCurrentProject()} className="w-full btn-secondary">
                    重命名项目
                  </button>
                </div>
              )}

              {sidebarCollapsed && (
                <div className="mt-3 flex flex-1 flex-col items-center gap-2">
                  <button
                    type="button"
                    onClick={() => createProject()}
                    className="h-8 w-8 rounded-md border border-[#DED8CD] bg-white/70 text-xs text-[#5F6470]"
                    title="新建项目"
                  >+</button>
                  <button
                    type="button"
                    onClick={() => projectFilterInputRef.current?.focus()}
                    className="h-8 w-8 rounded-md border border-[#DED8CD] bg-white/70 text-xs text-[#5F6470]"
                    title="筛选项目"
                  >⌕</button>
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Main Content */}
        <div className="flex min-h-screen flex-1 flex-col px-6 py-8">
          <header className="mb-6">
            <h1 className="text-2xl font-bold text-[#2C2E33]">
          {companionMode ? '双窗时间线编辑器 · 悬浮窗' : '双窗时间线编辑器 · Timeline Studio'}
        </h1>
        <p className="mt-2 text-sm text-[#8B8D98]">
          {companionMode
            ? '当前为极简查阅模式：仅展示时间线卡片，数据由主窗口实时同步。'
            : '当前为主窗口创作模式：可进行时间线编辑、项目管理、导出归档与小窗协同。'}
        </p>
        {!companionMode && (
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            <section className="ui-panel">
              <p className="ui-panel-title">数据安全区</p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void exportWorkspaceBackup()
                  }}
                  className="btn-secondary"
                >
                  导出工作区备份
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void importWorkspaceBackup()
                  }}
                  className="btn-secondary"
                >
                  导入工作区备份
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void restoreFromLatestAutoSnapshot()
                  }}
                  className="btn-secondary"
                >
                  从最新自动快照恢复
                </button>
              </div>
            </section>

            <section className="ui-panel">
              <p className="ui-panel-title">导出区</p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void exportProjectArtifacts()
                  }}
                  className="btn-primary"
                >
                  导出项目（含 Manifest/ZIP）
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void openExportDirectory()
                  }}
                  className="btn-secondary"
                >
                  打开导出目录
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void window.api.openCompanionWindow()
                  }}
                  className="btn-secondary"
                >
                  打开悬浮小窗（置顶）
                </button>
              </div>
            </section>

            <section className="ui-panel lg:col-span-2">
              <p className="ui-panel-title">治理区</p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void cleanupUnusedInlineImages()
                  }}
                  className="btn-secondary"
                >
                  清理未引用正文图片
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void previewStorageCleanup('current-project-exports', 5)
                  }}
                  className="btn-secondary"
                >
                  预览旧导出清理
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void previewStorageCleanup('autosnapshots', 10)
                  }}
                  className="btn-secondary"
                >
                  预览快照清理
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void previewStorageCleanup('unused-inline-images')
                  }}
                  className="btn-secondary"
                >
                  预览正文图清理
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void previewStorageCleanup('duplicate-unused-resources')
                  }}
                  className="btn-secondary"
                >
                  预览重复资源清理
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void refreshStorageStats()
                  }}
                  className="btn-secondary"
                >
                  查看存储统计
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void refreshResourceIndex()
                  }}
                  className="btn-secondary"
                >
                  查看资源索引
                </button>
              </div>
            </section>
          </div>
        )}
      </header>

      <section className="rounded-2xl border border-white/60 bg-white/70 p-4 shadow-[0_8px_30px_rgb(0,0,0,0.04)] backdrop-blur-md">
        {loading && <p className="text-[#8B8D98]">正在读取本地项目数据...</p>}

        {!loading && notice && (
          <p
            className={`notice-base ${
              notice?.kind === 'success'
                ? 'border-[#A3BCA9] bg-[#DCEFD9] text-[#2C5F3A]'
                : notice?.kind === 'info'
                  ? 'border-[#A5B4CD] bg-[#EEF2F8] text-[#44506A]'
                  : 'border-[#E3C8C8] bg-[#FDF3F3] text-[#8A5A5A]'
            }`}
          >
            {notice?.message}
          </p>
        )}

        {!loading && !companionMode && lastExportArtifacts && (
          <div className="ui-panel mt-3 border-[#A3BCA9] bg-[#DCEFD9] text-xs text-[#2C5F3A]">
            <div className="mb-2 font-medium">最近一次导出产物</div>
            <div className="space-y-1 text-[#3A7D4E]">
              <p>JSON：{lastExportArtifacts.jsonPath}</p>
              <p>HTML：{lastExportArtifacts.htmlPath}</p>
              <p>MD：{lastExportArtifacts.mdPath}</p>
              {lastExportArtifacts.manifestPath && (
                <p>Manifest：{lastExportArtifacts.manifestPath}</p>
              )}
              {lastExportArtifacts.zipPath && <p>ZIP：{lastExportArtifacts.zipPath}</p>}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  void openExportDirectory()
                }}
                className="btn-secondary px-2 py-1 text-[11px]"
              >
                打开导出目录
              </button>
              <button
                type="button"
                onClick={() => {
                  void copyText('JSON', lastExportArtifacts.jsonPath)
                }}
                className="btn-secondary px-2 py-1 text-[11px]"
              >
                复制 JSON 路径
              </button>
              <button
                type="button"
                onClick={() => {
                  void copyText('HTML', lastExportArtifacts.htmlPath)
                }}
                className="btn-secondary px-2 py-1 text-[11px]"
              >
                复制 HTML 路径
              </button>
              <button
                type="button"
                onClick={() => {
                  void copyText('MD', lastExportArtifacts.mdPath)
                }}
                className="btn-secondary px-2 py-1 text-[11px]"
              >
                复制 MD 路径
              </button>
              <button
                type="button"
                onClick={() => {
                  void copyAllExportPaths()
                }}
                className="btn-secondary px-2 py-1 text-[11px]"
              >
                复制全部路径
              </button>
              <button
                type="button"
                onClick={() => {
                  void copyText('ZIP', lastExportArtifacts.zipPath)
                }}
                className="btn-secondary px-2 py-1 text-[11px]"
              >
                复制 ZIP 路径
              </button>
              <button
                type="button"
                onClick={() => {
                  void copyText('Manifest', lastExportArtifacts.manifestPath)
                }}
                className="btn-secondary px-2 py-1 text-[11px]"
              >
                复制 Manifest 路径
              </button>
              <button
                type="button"
                onClick={() => {
                  setLastExportArtifacts(null)
                  showNotice('info', '已清空导出结果面板。')
                }}
                className="btn-secondary px-2 py-1 text-[11px]"
              >
                清空面板
              </button>
            </div>
          </div>
        )}

        {!loading && !companionMode && storageStats && (
          <div className="ui-panel mt-3 border-[#C4B5E0] bg-[#F0EBF8] text-xs text-[#4A3D6B]">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="font-medium">存储与文件诊断</div>
              <div className="text-[11px] text-[#7B6FA0]">
                生成时间：{new Date(storageStats.generatedAt).toLocaleString()}
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="rounded-md border border-[#C4B5E0]/30 bg-white/50 p-2">
                <div className="text-[11px] text-[#7B6FA0]">运行时总占用</div>
                <div className="mt-1 text-sm font-semibold text-[#4A3D6B]">
                  {formatBytes(storageStats.totalRuntimeSizeBytes)}
                </div>
              </div>
              <div className="rounded-md border border-[#C4B5E0]/30 bg-white/50 p-2">
                <div className="text-[11px] text-[#7B6FA0]">项目 / 事件</div>
                <div className="mt-1 text-sm font-semibold text-[#4A3D6B]">
                  {storageStats.projectCount} / {storageStats.eventCount}
                </div>
              </div>
              <div className="rounded-md border border-[#C4B5E0]/30 bg-white/50 p-2">
                <div className="text-[11px] text-[#7B6FA0]">运行时根目录</div>
                <div
                  className="mt-1 truncate text-[11px] text-[#4A3D6B]"
                  title={storageStats.runtimeDataRoot}
                >
                  {storageStats.runtimeDataRoot}
                </div>
              </div>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-[11px]">
                <thead className="text-[#7B6FA0]">
                  <tr className="border-b border-[#C4B5E0]/20">
                    <th className="py-1 pr-3">类型</th>
                    <th className="py-1 pr-3">大小</th>
                    <th className="py-1 pr-3">文件</th>
                    <th className="py-1 pr-3">目录</th>
                    <th className="py-1 pr-3">状态</th>
                    <th className="py-1 pr-3">路径</th>
                  </tr>
                </thead>
                <tbody>
                  {storageStats.entries.map((entry) => (
                    <tr
                      key={entry.key}
                      className="border-b border-[#C4B5E0]/10 text-[#4A3D6B]"
                    >
                      <td className="py-1 pr-3 font-medium">{entry.label}</td>
                      <td className="py-1 pr-3">{formatBytes(entry.sizeBytes)}</td>
                      <td className="py-1 pr-3">{entry.fileCount}</td>
                      <td className="py-1 pr-3">{entry.directoryCount}</td>
                      <td className="py-1 pr-3">{entry.exists ? '存在' : '未创建'}</td>
                      <td className="max-w-[260px] truncate py-1 pr-3" title={entry.path}>
                        {entry.path}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  void refreshStorageStats()
                }}
                className="btn-secondary px-2 py-1 text-[11px]"
              >
                刷新统计
              </button>
              <button
                type="button"
                onClick={() => {
                  setStorageStats(null)
                  showNotice('info', '已关闭存储统计面板。')
                }}
                className="btn-secondary px-2 py-1 text-[11px]"
              >
                关闭面板
              </button>
            </div>
          </div>
        )}

        {!loading && !companionMode && cleanupPreview && (
          <div className="ui-panel mt-3 border-[#E8C4A0] bg-[#FDF3E8] text-xs text-[#6B4D2E]">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="font-medium">
                清理预览 · {getCleanupTargetLabel(cleanupPreview.target)}
              </div>
              <div className="text-[11px] text-[#A07D5A]">
                生成时间：{new Date(cleanupPreview.generatedAt).toLocaleString()}
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="rounded-md border border-[#E8C4A0]/30 bg-white/50 p-2">
                <div className="text-[11px] text-[#A07D5A]">候选项</div>
                <div className="mt-1 text-sm font-semibold text-[#6B4D2E]">
                  {cleanupPreview.items.length}
                </div>
              </div>
              <div className="rounded-md border border-[#E8C4A0]/30 bg-white/50 p-2">
                <div className="text-[11px] text-[#A07D5A]">预计释放</div>
                <div className="mt-1 text-sm font-semibold text-[#6B4D2E]">
                  {formatBytes(cleanupPreview.totalSizeBytes)}
                </div>
              </div>
              <div className="rounded-md border border-[#E8C4A0]/30 bg-white/50 p-2">
                <div className="text-[11px] text-[#A07D5A]">保留最新</div>
                <div className="mt-1 text-sm font-semibold text-[#6B4D2E]">
                  {cleanupPreview.keepLatest} 项
                </div>
              </div>
            </div>
            <div className="mt-3 max-h-48 overflow-auto rounded-md border border-[#E8C4A0]/20 bg-white/50">
              {cleanupPreview.items.length > 0 ? (
                <table className="w-full min-w-[620px] text-left text-[11px]">
                  <thead className="text-[#A07D5A]">
                    <tr className="border-b border-[#E8C4A0]/20">
                      <th className="py-1 pl-2 pr-3">项目</th>
                      <th className="py-1 pr-3">大小</th>
                      <th className="py-1 pr-3">文件</th>
                      <th className="py-1 pr-3">原因</th>
                      <th className="py-1 pr-3">路径</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cleanupPreview.items.slice(0, 50).map((item) => (
                      <tr
                        key={item.key}
                        className="border-b border-[#E8C4A0]/10 text-[#6B4D2E]"
                      >
                        <td className="py-1 pl-2 pr-3 font-medium">{item.label}</td>
                        <td className="py-1 pr-3">{formatBytes(item.sizeBytes)}</td>
                        <td className="py-1 pr-3">{item.fileCount}</td>
                        <td className="py-1 pr-3">{item.reason}</td>
                        <td className="max-w-[220px] truncate py-1 pr-3" title={item.path}>
                          {item.path}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="p-2 text-[#A07D5A]">暂无可清理项目。</p>
              )}
            </div>
            {cleanupPreview.items.length > 50 && (
              <p className="mt-1 text-[11px] text-[#A07D5A]">
                仅展示前 50 项，其余将在执行时一并处理。
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  void runStorageCleanupFromPreview()
                }}
                className="btn-secondary px-2 py-1 text-[11px]"
              >
                执行当前清理
              </button>
              <button
                type="button"
                onClick={() => {
                  setCleanupPreview(null)
                  showNotice('info', '已关闭清理预览。')
                }}
                className="btn-secondary px-2 py-1 text-[11px]"
              >
                关闭预览
              </button>
            </div>
          </div>
        )}

        {!loading && !companionMode && resourceIndex && (
          <div className="ui-panel mt-3 border-[#E0A5C0] bg-[#FDF0F5] text-xs text-[#6B2E4A]">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="font-medium">资源索引与去重诊断</div>
              <div className="text-[11px] text-[#A05A7A]">
                生成时间：{new Date(resourceIndex.generatedAt).toLocaleString()}
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-4">
              <div className="rounded-md border border-[#E0A5C0]/30 bg-white/50 p-2">
                <div className="text-[11px] text-[#A05A7A]">资源文件</div>
                <div className="mt-1 text-sm font-semibold text-[#6B2E4A]">
                  {resourceIndex.totalFileCount}
                </div>
              </div>
              <div className="rounded-md border border-[#E0A5C0]/30 bg-white/50 p-2">
                <div className="text-[11px] text-[#A05A7A]">资源总占用</div>
                <div className="mt-1 text-sm font-semibold text-[#6B2E4A]">
                  {formatBytes(resourceIndex.totalSizeBytes)}
                </div>
              </div>
              <div className="rounded-md border border-[#E0A5C0]/30 bg-white/50 p-2">
                <div className="text-[11px] text-[#A05A7A]">重复文件 / 预计冗余</div>
                <div className="mt-1 text-sm font-semibold text-[#6B2E4A]">
                  {resourceIndex.duplicateFileCount} /{' '}
                  {formatBytes(resourceIndex.duplicateSizeBytes)}
                </div>
              </div>
              <div className="rounded-md border border-[#E0A5C0]/30 bg-white/50 p-2">
                <div className="text-[11px] text-[#A05A7A]">已引用 / 未引用</div>
                <div className="mt-1 text-sm font-semibold text-[#6B2E4A]">
                  {resourceIndex.referencedFileCount} / {resourceIndex.unreferencedFileCount}
                </div>
              </div>
            </div>
            <div className="mt-3 max-h-56 overflow-auto rounded-md border border-[#E0A5C0]/20 bg-white/50">
              <table className="w-full min-w-[760px] text-left text-[11px]">
                <thead className="text-[#A05A7A]">
                  <tr className="border-b border-[#E0A5C0]/20">
                    <th className="py-1 pl-2 pr-3">类型</th>
                    <th className="py-1 pr-3">文件名</th>
                    <th className="py-1 pr-3">大小</th>
                    <th className="py-1 pr-3">引用项目数</th>
                    <th className="py-1 pr-3">SHA-256</th>
                    <th className="py-1 pr-3">路径</th>
                  </tr>
                </thead>
                <tbody>
                  {resourceIndex.entries.slice(0, 80).map((entry) => (
                    <tr key={entry.key} className="border-b border-[#E0A5C0]/10 text-[#6B2E4A]">
                      <td className="py-1 pl-2 pr-3">
                        {entry.kind === 'cover-image' ? '封面图' : '正文图'}
                      </td>
                      <td className="max-w-[160px] truncate py-1 pr-3" title={entry.fileName}>
                        {entry.fileName}
                      </td>
                      <td className="py-1 pr-3">{formatBytes(entry.sizeBytes)}</td>
                      <td className="py-1 pr-3">{entry.usageCount}</td>
                      <td
                        className="max-w-[180px] truncate py-1 pr-3 font-mono"
                        title={entry.sha256}
                      >
                        {entry.sha256}
                      </td>
                      <td className="max-w-[240px] truncate py-1 pr-3" title={entry.path}>
                        {entry.path}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {resourceIndex.entries.length > 80 && (
              <p className="mt-1 text-[11px] text-[#A05A7A]">仅展示前 80 个资源文件。</p>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  void refreshResourceIndex()
                }}
                className="btn-secondary px-2 py-1 text-[11px]"
              >
                刷新索引
              </button>
              <button
                type="button"
                onClick={() => {
                  setResourceIndex(null)
                  showNotice('info', '已关闭资源索引面板。')
                }}
                className="btn-secondary px-2 py-1 text-[11px]"
              >
                关闭面板
              </button>
            </div>
          </div>
        )}

        {!loading && !project && (
          <div className="rounded-lg border border-[#E8C4A0] bg-[#FDF3E8] p-3 text-sm text-[#6B4D2E]">
            未读取到可用项目数据。请重启应用后重试。
          </div>
        )}

        {!loading && project && (
          <div
            className={`grid gap-4 ${companionMode ? 'grid-cols-1' : 'lg:grid-cols-[320px_1fr]'}`}
          >
            <div className="space-y-2">
              <EventListPanel
                projectName={project.name}
                isFictional={project.isFictional}
                eventCount={filteredEvents.length}
                isCompanionMode={companionMode}
                events={visibleEvents}
                availableTags={availableTags}
                activeTags={activeTags}
                selectedEventId={selectedEvent?.id ?? null}
                saving={saving}
                hasLocalChanges={hasLocalChanges}
                onSelect={selectEvent}
                onToggleTag={toggleTagFilter}
                onClearTags={clearTagFilter}
                onAdd={addEvent}
                onQuickAdd={quickAddFromCompanion}
                onRemove={removeSelectedEvent}
                onSave={saveProject}
                pendingRangeStartEventId={pendingRangeStartEventId}
                onMarkRangeStart={handleMarkRangeStart}
                onCreateRangeTo={handleCreateRangeTo}
              />

              {!companionMode && (
                <div className="ml-1 text-[11px] text-[#8B8D98]">
                  当前展示 {visibleEvents.length} / {filteredEvents.length} 个事件
                  {hasMoreEvents && (
                    <button
                      type="button"
                      onClick={() => {
                        setEventVisibleCount((prev) => prev + EVENT_PAGE_SIZE)
                      }}
                      className="ml-2 rounded border border-[#DED8CD] bg-[#FAF8F3] px-2 py-0.5 text-[11px] text-[#5F6470] hover:bg-white"
                    >
                      加载更多（+{EVENT_PAGE_SIZE}）
                    </button>
                  )}
                </div>
              )}
            </div>

            {!companionMode && (
              <div className="space-y-4">
                {/* Tab Bar */}
                <div className="flex items-center gap-1.5 rounded-xl border border-[#E6E0D4] bg-[#FFFEFB]/85 p-1">
                  <button
                    type="button"
                    onClick={() => setActiveRightTab('timeline')}
                    className={`rounded-lg px-3 py-1 text-xs transition ${
                      activeRightTab === 'timeline'
                        ? 'bg-[#EEF2F8] text-[#44506A]'
                        : 'text-[#7C8190] hover:bg-[#F5F2EB]'
                    }`}
                  >
                    时间线画布
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveRightTab('editor')}
                    className={`rounded-lg px-3 py-1 text-xs transition ${
                      activeRightTab === 'editor'
                        ? 'bg-[#EEF2F8] text-[#44506A]'
                        : 'text-[#7C8190] hover:bg-[#F5F2EB]'
                    }`}
                  >
                    事件编辑器
                  </button>
                </div>

                {/* Tab Content */}
                {activeRightTab === 'timeline' && (
                  <section
                    className="rounded-2xl border border-white/60 bg-white/70 p-4 shadow-[0_8px_30px_rgb(0,0,0,0.04)] backdrop-blur-md"
                    onWheel={handleWheel}
                    onMouseDown={handlePanMouseDown}
                    onMouseMove={(e) => { handlePanMouseMove(e); handleEventDragMove(e) }}
                    onMouseUp={(e) => { handlePanMouseUp(); handleEventDragEnd(e) }}
                    onMouseLeave={() => { handlePanMouseUp(); setEventDragState(null) }}
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-[#2C2E33]">多轨时间线画布</h3>
                      <span className="text-[11px] text-[#8B8D98]">Ctrl+滚轮缩放 · Shift+拖拽平移</span>
                    </div>

                    <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_200px]">
                      <div>
                        {filteredEvents.length > 0 ? (
                          <>
                            {/* Master Ruler */}
                            <div className="sticky top-0 z-10 mb-3 overflow-hidden rounded-xl border border-white/60 bg-white/70 px-3 py-2 backdrop-blur-md">
                              <div className="relative h-8">
                                <div className="absolute inset-x-0 top-3 h-px bg-gradient-to-r from-[#D8D1C5] via-[#CFC7B8] to-[#D8D1C5]" />
                                {timelineTicks.map((tick) => (
                                  <div
                                    key={tick.id}
                                    className="absolute top-0 -translate-x-1/2 text-[10px] text-[#8B8D98]"
                                    style={{ left: toTimelinePercent(tick.ratio) }}
                                  >
                                    <div className="mb-1 h-2 w-px bg-[#CFC7B8]" />
                                    {tick.label}
                                  </div>
                                ))}
                              </div>
                            </div>

                            {/* Track Rows */}
                            <div className="space-y-3">
                              {sortedTracks.map((track) => {
                                const count = trackEventCountMap.get(track.id) ?? 0
                                if (count === 0) return null
                                const isCollapsed = collapsedTrackIds.has(track.id)
                                const trackEvents = filteredEvents
                                  .filter((e) => e.trackId === track.id)
                                  .slice(0, 6)
                                  .map((e) => ({ event: e, ratio: mapSortValueToAxisRatio(e.date.sortValue) }))
                                  .sort((a, b) => a.ratio - b.ratio)

                                return (
                                  <div
                                    key={track.id}
                                    className="rounded-xl border border-[#E6E0D4] bg-[#FFFEFB]/80 p-3"
                                  >
                                    <div className="mb-2 flex items-center justify-between">
                                      <div className="flex items-center gap-2">
                                        <p className="text-xs font-medium text-[#4F5563]">{track.name}</p>
                                        <span className="text-[10px] text-[#8B8D98]">{count} 个事件</span>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setCollapsedTrackIds((prev) => {
                                            const next = new Set(prev)
                                            if (next.has(track.id)) next.delete(track.id)
                                            else next.add(track.id)
                                            return next
                                          })
                                        }}
                                        className="rounded border border-[#DED8CD] bg-[#FAF8F3] px-2 py-0.5 text-[10px] text-[#5F6470] hover:bg-white"
                                      >
                                        {isCollapsed ? '展开' : '折叠'}
                                      </button>
                                    </div>
                                    {isCollapsed ? (
                                      <p className="text-[11px] text-[#9AA0AD]">已折叠，包含 {count} 个事件</p>
                                    ) : (
                                      <div
                                        data-track-container
                                        className={`relative h-32 overflow-hidden ${rangeCreateMode ? 'cursor-crosshair' : ''}`}
                                        onMouseDown={(e) => handleCanvasMouseDown(e, track.id)}
                                        onMouseMove={handleCanvasMouseMove}
                                        onMouseUp={(e) => handleCanvasMouseUp(e, track.id)}
                                      >
                                        {/* Silk Thread */}
                                        <div className="absolute inset-x-0 top-1/2 h-px bg-gradient-to-r from-[#DCD5C8]/30 via-[#BFC9D9] to-[#DCD5C8]/30" />
                                        {/* Drag Preview */}
                                        {dragState && (
                                          <div
                                            className="absolute top-0 h-full bg-[#A5B4CD]/20 border border-[#A5B4CD]/40"
                                            style={{
                                              left: `${Math.min(dragState.startX, dragState.currentX)}px`,
                                              width: `${Math.abs(dragState.currentX - dragState.startX)}px`
                                            }}
                                          />
                                        )}
                                        {/* Range Segments */}
                                        {visibleRangeSegments
                                          .filter((seg) => seg.trackId === track.id)
                                          .map((seg) => (
                                            <div
                                              key={seg.id}
                                              className="absolute rounded border"
                                              style={{
                                                left: `${seg.left}%`,
                                                width: `${seg.width}%`,
                                                top: '36px',
                                                height: '10px',
                                                backgroundColor: `${seg.color || '#CFE0FF'}88`,
                                                borderColor: selectedRangeSegmentId === seg.id ? '#6F86BC' : (seg.color || '#CFE0FF')
                                              }}
                                              title={`${seg.name}${seg.summary ? `：${seg.summary}` : ''}`}
                                              onClick={() => setSelectedRangeSegmentId(seg.id === selectedRangeSegmentId ? null : seg.id)}
                                            />
                                          ))}
                                        {trackEvents.map(({ event, ratio }, index) => {
                                          const isSelected = selectedEvent?.id === event.id
                                          const isDragging = eventDragState?.eventId === event.id
                                          const hasCover = Boolean(coverThumbMap[event.id])
                                          const isOdd = index % 2 === 0
                                          return (
                                            <button
                                              key={event.id}
                                              type="button"
                                              onClick={() => {
                                                if (!eventDragState?.moved) selectEvent(event.id)
                                              }}
                                              onDoubleClick={() => setActiveRightTab('editor')}
                                              onMouseDown={(e) => handleEventDragStart(e, event.id)}
                                              className={`absolute -translate-x-1/2 group transition-all duration-150 ${
                                                isDragging ? 'opacity-50' : ''
                                              } ${isOdd ? 'top-1' : 'bottom-1'}`}
                                              style={{ left: toTimelinePercent(ratio) }}
                                              title={`${event.date.displayLabel} · ${event.title}`}
                                            >
                                              <div
                                                className={`rounded-2xl border backdrop-blur-md shadow-[0_4px_16px_rgb(0,0,0,0.06)] transition-all duration-150 ${
                                                  isSelected
                                                    ? 'border-[#A5B4CD] bg-white/90 shadow-[0_6px_24px_rgba(165,180,205,0.25)]'
                                                    : 'border-[#E6E0D4] bg-white/70 group-hover:shadow-[0_6px_24px_rgba(0,0,0,0.1)] group-hover:scale-[1.02]'
                                                } ${hasCover ? 'w-36' : 'w-28'}`}
                                              >
                                                {hasCover && (
                                                  <div className="overflow-hidden rounded-t-2xl">
                                                    <img
                                                      src={coverThumbMap[event.id]}
                                                      alt=""
                                                      className="h-12 w-full object-cover opacity-90"
                                                    />
                                                  </div>
                                                )}
                                                <div className="px-2 py-1">
                                                  <div className="truncate text-[10px] font-medium text-[#2C2E33]">
                                                    {event.title}
                                                  </div>
                                                  <div className="truncate text-[9px] text-[#8B8D98]">
                                                    {event.date.displayLabel}
                                                  </div>
                                                  {event.tags.length > 0 && (
                                                    <div className="mt-0.5 flex flex-wrap gap-0.5">
                                                      {event.tags.slice(0, 2).map((tag) => (
                                                        <span
                                                          key={tag}
                                                          className="rounded-full bg-[#EEF2F8] px-1 py-0.5 text-[8px] text-[#5F6470]"
                                                        >
                                                          {tag}
                                                        </span>
                                                      ))}
                                                    </div>
                                                  )}
                                                </div>
                                              </div>
                                            </button>
                                          )
                                        })}
                                      </div>
                                    )}
                                  </div>
                                )
                              })}
                            </div>
                          </>
                        ) : (
                          <p className="text-xs text-[#8B8D98]">暂无事件，先在左侧新增事件。</p>
                        )}
                      </div>

                      {/* Console Panel */}
                      <aside className="xl:sticky xl:top-3 xl:self-start h-fit rounded-2xl border border-white/70 bg-white/78 p-2.5 shadow-[0_10px_28px_rgb(0,0,0,0.08)] backdrop-blur-md">
                        <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8B8D98]">控制台</p>
                        <div className="mb-2 flex flex-wrap items-center gap-1.5">
                          <button type="button" onClick={() => setTimelineZoom((p) => Math.max(0.3, +(p - 0.2).toFixed(2)))} className="rounded border border-[#DED8CD] bg-[#FAF8F3] px-2 py-0.5 text-[11px] text-[#5F6470] hover:bg-white">－</button>
                          <button type="button" onClick={() => setTimelineZoom((p) => Math.min(4.0, +(p + 0.2).toFixed(2)))} className="rounded border border-[#DED8CD] bg-[#FAF8F3] px-2 py-0.5 text-[11px] text-[#5F6470] hover:bg-white">＋</button>
                          <button type="button" onClick={() => setTimelinePan((p) => Math.max(-0.5, +(p - 0.06).toFixed(3)))} className="rounded border border-[#DED8CD] bg-[#FAF8F3] px-2 py-0.5 text-[11px] text-[#5F6470] hover:bg-white">←</button>
                          <button type="button" onClick={() => setTimelinePan((p) => Math.min(0.5, +(p + 0.06).toFixed(3)))} className="rounded border border-[#DED8CD] bg-[#FAF8F3] px-2 py-0.5 text-[11px] text-[#5F6470] hover:bg-white">→</button>
                          <button type="button" onClick={() => { setTimelineZoom(1); setTimelinePan(0) }} className="rounded border border-[#C7CFE0] bg-[#EEF2F8] px-2 py-0.5 text-[11px] text-[#5E6980] hover:bg-[#E5ECF6]">复位</button>
                        </div>
                        <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[10px] text-[#7E8391]">
                          <span className="rounded border border-[#E3DDD2] bg-[#FBF9F4] px-1.5 py-0.5">Zoom {timelineZoom.toFixed(2)}x</span>
                          <span className="rounded border border-[#E3DDD2] bg-[#FBF9F4] px-1.5 py-0.5">Pan {timelinePan.toFixed(2)}</span>
                        </div>

                        {/* Range Create Mode Toggle */}
                        <div className="mb-2 rounded-md border border-[#E6E0D4] bg-[#FFFEFB]/80 p-2">
                          <div className="mb-1 flex items-center justify-between">
                            <p className="text-[11px] text-[#6B7280]">区段创建模式</p>
                            <button
                              type="button"
                              onClick={() => {
                                setRangeCreateMode((prev) => !prev)
                                setPendingRangeStartEventId(null)
                              }}
                              className={`rounded border px-2 py-0.5 text-[10px] ${
                                rangeCreateMode
                                  ? 'border-[#B8D5C1] bg-[#EAF5ED] text-[#45614D]'
                                  : 'border-[#D9D4C8] bg-[#F6F2E9] text-[#6D6A63]'
                              }`}
                            >
                              {rangeCreateMode ? '已开启' : '未开启'}
                            </button>
                          </div>
                          <p className="text-[10px] text-[#8B8D98]">
                            开启后可在画布上拖拽创建区段，或使用左侧"设起点/设终点"。
                          </p>
                        </div>

                        <div className="max-h-32 space-y-1 overflow-auto pr-1">
                          {sortedTracks.map((track) => (
                            <div key={track.id} className="flex items-center justify-between rounded-md border border-[#DCD6CA] bg-[#FFFEFB]/92 px-2 py-1 text-[11px] text-[#4F5563]">
                              <span className="truncate pr-2">{track.name}</span>
                              <span className="text-[10px] text-[#8B8D98]">{trackEventCountMap.get(track.id) ?? 0}</span>
                            </div>
                          ))}
                        </div>

                        {/* Range Segment Management */}
                        {project?.rangeSegments && project.rangeSegments.length > 0 && (
                          <div className="mt-2 rounded-md border border-[#E6E0D4] bg-[#FFFEFB]/80 p-2">
                            <p className="mb-1 text-[11px] text-[#6B7280]">区段管理</p>
                            <div className="max-h-24 space-y-1 overflow-auto pr-1">
                              {project.rangeSegments.map((seg) => (
                                <div
                                  key={seg.id}
                                  className={`flex items-center justify-between rounded border px-2 py-1 text-[10px] ${
                                    selectedRangeSegmentId === seg.id
                                      ? 'border-[#9FB0CC] bg-[#EDF1F8] text-[#4E5A73]'
                                      : 'border-[#E4DED2] bg-[#FFFEFB] text-[#6E7482]'
                                  }`}
                                  onClick={() => setSelectedRangeSegmentId(seg.id === selectedRangeSegmentId ? null : seg.id)}
                                >
                                  <span className="truncate pr-2">{seg.name}</span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      removeRangeSegment(seg.id)
                                      if (selectedRangeSegmentId === seg.id) setSelectedRangeSegmentId(null)
                                    }}
                                    className="text-[#8A5A5A] hover:text-[#6B3A3A]"
                                  >
                                    ×
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {selectedRangeSegmentId && project?.rangeSegments && (
                          <div className="mt-2 rounded-md border border-[#D8D7E8] bg-[#F7F8FC] p-2">
                            <p className="text-[11px] font-medium text-[#565E78]">选中区段</p>
                            <p className="mt-1 text-[10px] text-[#6E7482]">
                              {project.rangeSegments.find((s) => s.id === selectedRangeSegmentId)?.name ?? '未知'}
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                removeRangeSegment(selectedRangeSegmentId)
                                setSelectedRangeSegmentId(null)
                              }}
                              className="mt-1 rounded border border-[#E3C8C8] bg-[#FDF3F3] px-2 py-0.5 text-[10px] text-[#8A5A5A] hover:bg-[#F9E9E9]"
                            >
                              删除区段
                            </button>
                          </div>
                        )}
                      </aside>
                    </div>
                  </section>
                )}

                {activeRightTab === 'editor' && (
                  <Suspense
                    fallback={
                      <section className="rounded-lg border border-[#E4DED2] bg-white/70 p-4">
                        <p className="text-sm text-[#8B8D98]">正在加载编辑器...</p>
                      </section>
                    }
                  >
                    <EventEditorPanel
                      event={selectedEvent}
                      onUpdate={updateSelectedEvent}
                      onSelectCoverImage={selectCoverImageForSelectedEvent}
                      onRequestInsertInlineImage={selectInlineImageForContent}
                    />
                  </Suspense>
                )}
              </div>
            )}
          </div>
        )}
      </section>
      </div>
      </div>
    </main>
  )
}

export default App
