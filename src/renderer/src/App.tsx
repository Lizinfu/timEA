import { useEffect, useMemo, useState } from 'react'
import { DEFAULT_TIMELINE_PROJECT, normalizeTimelineProject, sortTimelineEvents } from '../../shared/timeline'
import EventEditorPanel from './components/EventEditorPanel'
import EventListPanel from './components/EventListPanel'
import { useTimelineStore } from './store/timelineStore'

function isCompanionMode(): boolean {
  const params = new URLSearchParams(window.location.search)
  return params.get('mode') === 'companion'
}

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
  const [error, setError] = useState<string | null>(null)

  const sortedEvents = useMemo(() => {
    if (!project) return []
    return sortTimelineEvents(project.events)
  }, [project])

  const selectedEvent = useMemo(() => {
    if (!project || sortedEvents.length === 0) return null
    if (!selectedEventId) return sortedEvents[0]
    return sortedEvents.find((event) => event.id === selectedEventId) ?? sortedEvents[0]
  }, [project, sortedEvents, selectedEventId])

  useEffect(() => {
    const run = async (): Promise<void> => {
      try {
        const data = await window.api.getProject()
        if (!data) {
          setError('未读取到项目数据，已回退到默认示例项目。')
          setProjectFromExternal(normalizeTimelineProject(DEFAULT_TIMELINE_PROJECT))
          return
        }
        setProjectFromExternal(normalizeTimelineProject(data))
      } catch (err) {
        setError(err instanceof Error ? err.message : '读取项目失败')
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

  const saveProject = async (): Promise<void> => {
    if (!project) return
    setSaving(true)
    setError(null)
    try {
      const saved = await window.api.saveProject(project)
      setProjectFromExternal(saved)
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存项目失败')
    } finally {
      setSaving(false)
    }
  }

  const quickAddFromCompanion = async (): Promise<void> => {
    const nextProject = addEventAndGetProject()
    if (!nextProject) return

    setSaving(true)
    setError(null)
    try {
      const saved = await window.api.saveProject(nextProject)
      setProjectFromExternal(saved)
    } catch (err) {
      setError(err instanceof Error ? err.message : '快速添加失败')
    } finally {
      setSaving(false)
    }
  }

  const exportProjectArtifacts = async (): Promise<void> => {
    if (!project) return

    setSaving(true)
    setError(null)
    try {
      const result = await window.api.exportProject(project)
      setError(`导出完成：JSON=${result.jsonPath} ｜ HTML=${result.htmlPath} ｜ MD=${result.mdPath}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : '导出失败')
    } finally {
      setSaving(false)
    }
  }

  const openExportDirectory = async (): Promise<void> => {
    setError(null)
    const ok = await window.api.openExportDirectory()
    if (!ok) {
      setError('打开导出目录失败，请手动查看 runtime-data/exports。')
    }
  }

  const selectCoverImageForSelectedEvent = async (): Promise<void> => {
    setError(null)
    const selectedPath = await window.api.selectCoverImage()
    if (!selectedPath) return

    const importedPath = await window.api.importCoverImage(selectedPath)
    if (!importedPath) {
      setError('封面图导入失败，请重试。')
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
    } catch (err) {
      setError(err instanceof Error ? err.message : '封面图保存失败，请重试。')
    } finally {
      setSaving(false)
    }

    setError(null)
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-7xl px-6 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-slate-100">
          {companionMode ? '双窗时间线编辑器 · 悬浮窗' : '双窗时间线编辑器 · 阶段一验证'}
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          {companionMode
            ? '当前为极简查阅模式：仅展示时间线卡片，数据由主窗口实时同步。'
            : '当前页面用于验证：双栏编辑、节点增删改、以及 Electron Main ↔ Preload ↔ Renderer 的本地 JSON 持久化链路。'}
        </p>
        {!companionMode && (
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => {
                void window.api.openCompanionWindow()
              }}
              className="rounded-md border border-indigo-400/60 bg-indigo-500/20 px-3 py-1.5 text-xs font-medium text-indigo-200 hover:bg-indigo-500/30"
            >
              打开悬浮小窗（置顶）
            </button>
            <button
              type="button"
              onClick={() => {
                void exportProjectArtifacts()
              }}
              className="rounded-md border border-emerald-400/60 bg-emerald-500/20 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/30"
            >
              导出项目（JSON+HTML+MD）
            </button>
            <button
              type="button"
              onClick={() => {
                void openExportDirectory()
              }}
              className="rounded-md border border-cyan-400/60 bg-cyan-500/20 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/30"
            >
              打开导出目录
            </button>
          </div>
        )}
      </header>

      <section className="rounded-xl border border-slate-700 bg-slate-900/70 p-4">
        {loading && <p className="text-slate-300">正在读取本地项目数据...</p>}

        {!loading && error && (
          <p className={error.startsWith('导出完成：') ? 'text-emerald-300' : 'text-red-400'}>{error}</p>
        )}

        {!loading && !project && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200">
            未读取到可用项目数据。请重启应用后重试。
          </div>
        )}

        {!loading && project && (
          <div className={`grid gap-4 ${companionMode ? 'grid-cols-1' : 'lg:grid-cols-[320px_1fr]'}`}>
            <EventListPanel
              projectName={project.name}
              isFictional={project.isFictional}
              eventCount={project.events.length}
              isCompanionMode={companionMode}
              events={sortedEvents}
              selectedEventId={selectedEvent?.id ?? null}
              saving={saving}
              hasLocalChanges={hasLocalChanges}
              onSelect={selectEvent}
              onAdd={addEvent}
              onQuickAdd={quickAddFromCompanion}
              onRemove={removeSelectedEvent}
              onSave={saveProject}
            />

            {!companionMode && (
              <EventEditorPanel
                event={selectedEvent}
                onUpdate={updateSelectedEvent}
                onSelectCoverImage={selectCoverImageForSelectedEvent}
              />
            )}
          </div>
        )}
      </section>
    </main>
  )
}

export default App
