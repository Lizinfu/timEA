import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  TimelineCleanupTarget,
  TimelineResourceIndexReport,
  TimelineStorageStats,
  TimelineWorkspaceState
} from '../../shared/timeline'
import EventListPanel from './components/EventListPanel'
import Sidebar from './components/Sidebar'
import TimelineCanvas from './components/TimelineCanvas'
import WorkspacePanels from './components/WorkspacePanels'
import { useAppActions } from './hooks/useAppActions'
import { useAppEffects } from './hooks/useAppEffects'
import { useTimelineCalculations } from './hooks/useTimelineCalculations'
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

interface CleanupPreviewData {
  target: TimelineCleanupTarget
  items: Array<{ key: string; label: string; sizeBytes: number; fileCount: number; reason: string; path: string }>
  totalSizeBytes: number
  generatedAt: number
  keepLatest?: number
  failedItems?: string[]
  deletedCount?: number
  deletedSizeBytes?: number
}

function isCompanionMode(): boolean {
  const params = new URLSearchParams(window.location.search)
  return params.get('mode') === 'companion'
}

const EVENT_PAGE_SIZE = 120

function App(): React.JSX.Element {
  const companionMode = isCompanionMode()

  // Store
  const project = useTimelineStore((s) => s.project)
  const selectedEventId = useTimelineStore((s) => s.selectedEventId)
  const hasLocalChanges = useTimelineStore((s) => s.hasLocalChanges)
  const setProjectFromExternal = useTimelineStore((s) => s.setProjectFromExternal)
  const selectEvent = useTimelineStore((s) => s.selectEvent)
  const addEvent = useTimelineStore((s) => s.addEvent)
  const removeSelectedEvent = useTimelineStore((s) => s.removeSelectedEvent)
  const updateSelectedEvent = useTimelineStore((s) => s.updateSelectedEvent)
  const removeRangeSegment = useTimelineStore((s) => s.removeRangeSegment)

  // State
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<UiNotice | null>(null)
  const [lastExportArtifacts, setLastExportArtifacts] = useState<ExportArtifacts | null>(null)
  const [storageStats, setStorageStats] = useState<TimelineStorageStats | null>(null)
  const [resourceIndex, setResourceIndex] = useState<TimelineResourceIndexReport | null>(null)
  const [cleanupPreview, setCleanupPreview] = useState<CleanupPreviewData | null>(null)
  const [activeTags, setActiveTags] = useState<string[]>([])
  const [workspace, setWorkspace] = useState<TimelineWorkspaceState | null>(null)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [activeRightTab, setActiveRightTab] = useState<'timeline' | 'editor'>('editor')
  const [expandedProjectId, setExpandedProjectId] = useState<string | null>(null)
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
  const [panDragState, setPanDragState] = useState<{ startX: number; startPan: number } | null>(null)
  const [eventDragState, setEventDragState] = useState<{
    eventId: string
    startX: number
    containerWidth: number
    moved: boolean
  } | null>(null)

  // Refs
  const renameInputRef = useRef<HTMLInputElement | null>(null)
  const projectFilterInputRef = useRef<HTMLInputElement | null>(null)

  // Notice helper (memoized to avoid cascading re-renders in action hooks)
  const showNotice = useCallback((kind: NoticeKind, message: string): void => {
    setNotice({ kind, message })
  }, [])

  // Stable cover paths key — only changes when actual cover image paths change,
  // NOT on every store update (prevents IPC call storm in cover thumbnail effect)
  const coverPathsKey = useMemo(() => {
    if (!project?.events) return ''
    return project.events
      .filter((e) => Boolean(e.coverImagePath))
      .map((e) => `${e.id}:${e.coverImagePath}`)
      .sort()
      .join('|')
  }, [project?.events])

  // Calculations hook
  const calc = useTimelineCalculations({
    project,
    activeTags,
    eventVisibleCount,
    selectedEventId,
    timelineZoom,
    timelinePan,
    collapsedTrackIds,
    projectFilterKeyword,
    workspace
  })

  // Effects hook
  useAppEffects({
    projectId: project?.id,
    activeTags,
    selectedEventId,
    selectedEventInVisible: calc.selectedEventInVisible,
    filteredEvents: calc.filteredEvents,
    projectEvents: project?.events,
    coverPathsKey,
    projectFilterInputRef,
    setEventVisibleCount: (updater) => setEventVisibleCount(updater),
    setWorkspace,
    setProjectFromExternal,
    showNotice,
    setLoading,
    setCoverThumbMap
  })

  // Actions hook
  const actions = useAppActions({
    project,
    pendingRangeStartEventId,
    cleanupPreview: cleanupPreview as CleanupPreviewData | null,
    renameInputRef,
    setSaving,
    setNotice,
    showNotice,
    setLastExportArtifacts,
    setWorkspace,
    setActiveTags,
    setProjectFilterKeyword,
    setStorageStats: setStorageStats as (stats: unknown) => void,
    setResourceIndex: setResourceIndex as (index: unknown) => void,
    setCleanupPreview: setCleanupPreview as (preview: CleanupPreviewData | null) => void,
    setPendingRangeStartEventId,
    setCoverThumbMap
  })

  // Cross-window: broadcast event selection to companion windows
  useEffect(() => {
    if (!selectedEventId || !project) return
    void window.api.notifyEventSelected(project.id, selectedEventId)
  }, [selectedEventId, project?.id])

  // Cross-window: receive companion click → navigate in main window
  useEffect(() => {
    const dispose = window.api.onEventClickedInCompanion((projectId, eventId) => {
      if (project?.id === projectId) {
        selectEvent(eventId)
        setActiveRightTab('timeline')
      } else {
        void actions.switchProject(projectId).then(() => {
          selectEvent(eventId)
          setActiveRightTab('timeline')
        })
      }
    })
    return dispose
  }, [project?.id, selectEvent, actions.switchProject])

  // --- Local interaction handlers ---

  const handleWheel = (e: React.WheelEvent): void => {
    if (!e.ctrlKey && !e.metaKey) return
    e.preventDefault()

    const container = e.currentTarget as HTMLElement
    const rect = container.getBoundingClientRect()
    const mouseXRatio = (e.clientX - rect.left) / rect.width

    const zoomDelta = e.deltaY > 0 ? 0.9 : 1.1
    const newZoom = Math.max(0.3, Math.min(4.0, timelineZoom * zoomDelta))
    const newPan = timelinePan + (mouseXRatio - 0.5) * (timelineZoom - newZoom)

    setTimelineZoom(newZoom)
    setTimelinePan(Math.max(-0.5, Math.min(0.5, newPan)))
  }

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

    const event = project?.events.find((ev) => ev.id === eventDragState.eventId)
    if (event) {
      const currentRatio = calc.mapSortValueToAxisRatio(event.date.sortValue)
      const newRatio = Math.max(0, Math.min(1, currentRatio + ratioDelta))
      const newSortValue = calc.timelineRange.min + newRatio * calc.timelineRange.span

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

    const startRatio = Math.min(dragState.startX, endX) / width
    const endRatio = Math.max(dragState.startX, endX) / width

    const trackEvents = calc.filteredEvents
      .filter((ev) => ev.trackId === trackId)
      .map((ev) => ({
        event: ev,
        ratio: calc.mapSortValueToAxisRatio(ev.date.sortValue)
      }))
      .sort((a, b) => a.ratio - b.ratio)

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
      useTimelineStore.getState().addRangeSegment({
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

  const handleToggleTrackCollapsed = (trackId: string): void => {
    setCollapsedTrackIds((prev) => {
      const next = new Set(prev)
      if (next.has(trackId)) next.delete(trackId)
      else next.add(trackId)
      return next
    })
  }

  const handleSetAllTrackCollapsed = (collapsed: boolean): void => {
    if (!project) return
    if (collapsed) {
      setCollapsedTrackIds(new Set(project.tracks.map((t) => t.id)))
    } else {
      setCollapsedTrackIds(new Set())
    }
  }

  const handleResetView = (): void => {
    setTimelineZoom(1)
    setTimelinePan(0)
  }

  const handleToggleRangeCreateMode = (): void => {
    setRangeCreateMode((prev) => !prev)
    setPendingRangeStartEventId(null)
  }

  // --- Render ---

  return (
    <main className="min-h-screen w-full bg-[#F9F8F5] text-[#2C2E33]">
      <div className="flex min-h-screen w-full">
        {/* Left Sidebar */}
        {!companionMode && (
          <Sidebar
            sidebarCollapsed={sidebarCollapsed}
            onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
            projectFilterKeyword={projectFilterKeyword}
            onProjectFilterKeywordChange={setProjectFilterKeyword}
            projectFilterInputRef={projectFilterInputRef}
            projectFilterMatchCount={calc.projectFilterMatchCount}
            projectOptions={calc.projectOptions}
            project={project}
            expandedProjectId={expandedProjectId}
            onExpandProject={setExpandedProjectId}
            onSwitchProject={actions.switchProject}
            onToggleTrackVisibility={actions.toggleTrackVisibility}
            onRenameTrack={actions.renameTrack}
            onCreateProject={actions.createProject}
            onDuplicateProject={actions.duplicateCurrentProject}
            onImportProject={actions.importProjectFromFile}
            onDeleteProject={actions.deleteCurrentProject}
            onRenameProject={actions.renameCurrentProject}
            renameInputRef={renameInputRef}
            onEnterKeyDown={() => {
              if (calc.projectOptions.length > 0) {
                void actions.switchProject(calc.projectOptions[0].id)
              }
            }}
          />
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
              <WorkspacePanels
                onExportWorkspaceBackup={actions.exportWorkspaceBackup}
                onImportWorkspaceBackup={actions.importWorkspaceBackup}
                onRestoreFromSnapshot={actions.restoreFromLatestAutoSnapshot}
                onExportProject={actions.exportProjectArtifacts}
                onOpenExportDirectory={actions.openExportDirectory}
                onOpenCompanionWindow={() => void window.api.openCompanionWindow()}
                onCleanupUnusedImages={actions.cleanupUnusedInlineImages}
                onPreviewCleanup={actions.previewStorageCleanup}
                onRefreshStorageStats={actions.refreshStorageStats}
                onRefreshResourceIndex={actions.refreshResourceIndex}
                lastExportArtifacts={lastExportArtifacts}
                storageStats={storageStats}
                cleanupPreview={cleanupPreview as CleanupPreviewData | null}
                resourceIndex={resourceIndex}
                onSetLastExportArtifacts={setLastExportArtifacts}
                onSetStorageStats={setStorageStats}
                onSetCleanupPreview={setCleanupPreview as (preview: CleanupPreviewData | null) => void}
                onSetResourceIndex={setResourceIndex}
                onRunCleanup={actions.runStorageCleanupFromPreview}
                onCopyText={actions.copyText}
                onCopyAllPaths={actions.copyAllExportPaths}
                showNotice={showNotice}
              />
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
                    eventCount={calc.filteredEvents.length}
                    isCompanionMode={companionMode}
                    events={calc.visibleEvents}
                    availableTags={calc.availableTags}
                    activeTags={activeTags}
                    selectedEventId={calc.selectedEvent?.id ?? null}
                    saving={saving}
                    hasLocalChanges={hasLocalChanges}
                    onSelect={selectEvent}
                    onToggleTag={actions.toggleTagFilter}
                    onClearTags={actions.clearTagFilter}
                    onAdd={addEvent}
                    onQuickAdd={actions.quickAddFromCompanion}
                    onRemove={removeSelectedEvent}
                    onSave={actions.saveProject}
                    pendingRangeStartEventId={pendingRangeStartEventId}
                    onMarkRangeStart={actions.handleMarkRangeStart}
                    onCreateRangeTo={actions.handleCreateRangeTo}
                    onCompanionEventClick={(eventId) => {
                      void window.api.notifyEventClickedInCompanion(project.id, eventId)
                    }}
                  />

                  {!companionMode && (
                    <div className="ml-1 text-[11px] text-[#8B8D98]">
                      当前展示 {calc.visibleEvents.length} / {calc.filteredEvents.length} 个事件
                      {calc.hasMoreEvents && (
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
                      <TimelineCanvas
                        project={project}
                        filteredEvents={calc.filteredEvents}
                        sortedTracks={calc.sortedTracks}
                        trackEventCountMap={calc.trackEventCountMap}
                        collapsedTrackIds={collapsedTrackIds}
                        onToggleTrackCollapsed={handleToggleTrackCollapsed}
                        onSetAllTrackCollapsed={handleSetAllTrackCollapsed}
                        timelineTicks={calc.timelineTicks}
                        toTimelinePercent={calc.toTimelinePercent}
                        mapSortValueToAxisRatio={calc.mapSortValueToAxisRatio}
                        visibleRangeSegments={calc.visibleRangeSegments}
                        coverThumbMap={coverThumbMap}
                        selectedEvent={calc.selectedEvent}
                        selectedRangeSegmentId={selectedRangeSegmentId}
                        onSelectRangeSegment={setSelectedRangeSegmentId}
                        rangeCreateMode={rangeCreateMode}
                        onToggleRangeCreateMode={handleToggleRangeCreateMode}
                        dragState={dragState}
                        eventDragState={eventDragState}
                        timelineZoom={timelineZoom}
                        timelinePan={timelinePan}
                        onSetTimelineZoom={setTimelineZoom}
                        onSetTimelinePan={setTimelinePan}
                        onResetView={handleResetView}
                        onSelectEvent={selectEvent}
                        onOpenEditor={() => setActiveRightTab('editor')}
                        onEventDragStart={handleEventDragStart}
                        onCanvasMouseDown={handleCanvasMouseDown}
                        onCanvasMouseMove={handleCanvasMouseMove}
                        onCanvasMouseUp={handleCanvasMouseUp}
                        onWheel={handleWheel}
                        onPanMouseDown={handlePanMouseDown}
                        onPanMouseMove={handlePanMouseMove}
                        onPanMouseUp={handlePanMouseUp}
                        onEventDragMove={handleEventDragMove}
                        onEventDragEnd={handleEventDragEnd}
                        rangeSegments={project.rangeSegments ?? []}
                        onRemoveRangeSegment={removeRangeSegment}
                      />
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
                          event={calc.selectedEvent}
                          onUpdate={updateSelectedEvent}
                          onSelectCoverImage={actions.selectCoverImageForSelectedEvent}
                          onRequestInsertInlineImage={actions.selectInlineImageForContent}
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
