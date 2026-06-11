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

interface HighlightSegment {
  text: string
  matched: boolean
}

function splitHighlightSegments(text: string, keyword: string): HighlightSegment[] {
  const trimmed = keyword.trim()
  if (!trimmed) {
    return [{ text, matched: false }]
  }

  const lowerText = text.toLocaleLowerCase('zh-CN')
  const lowerKeyword = trimmed.toLocaleLowerCase('zh-CN')
  const segments: HighlightSegment[] = []

  let cursor = 0
  while (cursor < text.length) {
    const matchedIndex = lowerText.indexOf(lowerKeyword, cursor)
    if (matchedIndex === -1) {
      segments.push({ text: text.slice(cursor), matched: false })
      break
    }

    if (matchedIndex > cursor) {
      segments.push({ text: text.slice(cursor, matchedIndex), matched: false })
    }

    const end = matchedIndex + lowerKeyword.length
    segments.push({ text: text.slice(matchedIndex, end), matched: true })
    cursor = end
  }

  return segments.length > 0 ? segments : [{ text, matched: false }]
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
  const renameInputRef = useRef<HTMLInputElement | null>(null)
  const projectFilterInputRef = useRef<HTMLInputElement | null>(null)
  const [projectFilterKeyword, setProjectFilterKeyword] = useState('')
  const [eventVisibleCount, setEventVisibleCount] = useState(EVENT_PAGE_SIZE)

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

  const selectedEventInVisible = useMemo(() => {
    if (!selectedEventId) return false
    return visibleEvents.some((event) => event.id === selectedEventId)
  }, [visibleEvents, selectedEventId])

  const recentProjects = useMemo(() => {
    if (!workspace) return []
    const map = new Map(workspace.projects.map((item) => [item.id, item]))
    return workspace.recentProjectIds
      .filter((id) => id !== workspace.currentProjectId)
      .map((id) => map.get(id))
      .filter((item): item is NonNullable<typeof item> => Boolean(item))
      .slice(0, 4)
  }, [workspace])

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
    <main className="mx-auto min-h-screen w-full max-w-7xl px-6 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-slate-100">
          {companionMode ? '双窗时间线编辑器 · 悬浮窗' : '双窗时间线编辑器 · Timeline Studio'}
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          {companionMode
            ? '当前为极简查阅模式：仅展示时间线卡片，数据由主窗口实时同步。'
            : '当前为主窗口创作模式：可进行时间线编辑、项目管理、导出归档与小窗协同。'}
        </p>
        {!companionMode && (
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            <section className="ui-panel lg:col-span-2">
              <p className="ui-panel-title">项目区</p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={projectFilterInputRef}
                  value={projectFilterKeyword}
                  onChange={(event) => {
                    setProjectFilterKeyword(event.target.value)
                  }}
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
                  className="w-40 rounded-md border border-slate-600 bg-slate-900 px-2 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                />
                <span className="text-[11px] text-slate-400">
                  匹配 {projectFilterMatchCount} 项
                </span>
                <span className="text-[11px] text-slate-500">
                  Enter 切首项 · Esc 清空 · Ctrl/Cmd+K 聚焦
                </span>
                {projectFilterKeyword.trim().length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setProjectFilterKeyword('')
                    }}
                    className="btn-secondary px-2 py-1 text-[11px]"
                  >
                    清空筛选
                  </button>
                )}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2">
                <select
                  value={selectProjectValue}
                  onChange={(event) => {
                    void switchProject(event.target.value)
                  }}
                  className="rounded-md border border-slate-600 bg-slate-900 px-2 py-1.5 text-xs text-slate-100"
                >
                  {projectOptions.length === 0 && <option value="">无匹配项目</option>}
                  {projectOptions.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    void createProject()
                  }}
                  className="btn-primary"
                >
                  新建项目
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void duplicateCurrentProject()
                  }}
                  className="btn-secondary"
                >
                  复制项目
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void importProjectFromFile()
                  }}
                  className="btn-secondary"
                >
                  导入项目(JSON)
                </button>
                <input
                  key={project?.id ?? 'rename-project-input'}
                  defaultValue={project?.name ?? ''}
                  ref={renameInputRef}
                  placeholder="输入新项目名"
                  className="w-44 rounded-md border border-slate-600 bg-slate-900 px-2 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                />
                <button
                  type="button"
                  onClick={() => {
                    void renameCurrentProject()
                  }}
                  className="btn-secondary"
                >
                  重命名项目
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void deleteCurrentProject()
                  }}
                  className="btn-danger"
                >
                  删除项目
                </button>

                {recentProjects.length > 0 && (
                  <div className="ml-1 flex flex-wrap items-center gap-1.5 border-l border-slate-700 pl-2">
                    <span className="text-[11px] text-slate-400">最近：</span>
                    {recentProjects.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          void switchProject(item.id)
                        }}
                        className="max-w-[120px] truncate rounded-md border border-slate-600 bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
                        title={item.name}
                      >
                        {item.name}
                      </button>
                    ))}
                  </div>
                )}

                {projectFilterKeyword.trim().length > 0 && (
                  <div className="w-full rounded-md border border-slate-700 bg-slate-950/40 p-2">
                    {projectOptions.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {projectOptions.slice(0, 8).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              void switchProject(item.id)
                            }}
                            className="max-w-[180px] truncate rounded-md border border-slate-600 bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
                            title={item.name}
                          >
                            {splitHighlightSegments(item.name, projectFilterKeyword).map(
                              (segment, index) => (
                                <span
                                  key={`${item.id}-${index}`}
                                  className={
                                    segment.matched ? 'font-semibold text-emerald-200' : undefined
                                  }
                                >
                                  {segment.text}
                                </span>
                              )
                            )}
                          </button>
                        ))}
                        {projectOptions.length > 8 && (
                          <span className="text-[11px] text-slate-400">
                            还有 {projectOptions.length - 8} 项，请继续输入筛选词
                          </span>
                        )}
                      </div>
                    ) : (
                      <p className="text-[11px] text-amber-300">
                        无匹配项目，请修改关键词或清空筛选。
                      </p>
                    )}
                  </div>
                )}
              </div>
            </section>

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

      <section className="rounded-xl border border-slate-700 bg-slate-900/70 p-4">
        {loading && <p className="text-slate-300">正在读取本地项目数据...</p>}

        {!loading && notice && (
          <p
            className={`notice-base ${
              notice?.kind === 'success'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : notice?.kind === 'info'
                  ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200'
                  : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
            }`}
          >
            {notice?.message}
          </p>
        )}

        {!loading && !companionMode && lastExportArtifacts && (
          <div className="ui-panel mt-3 border-emerald-500/40 bg-emerald-500/10 text-xs text-emerald-100">
            <div className="mb-2 font-medium">最近一次导出产物</div>
            <div className="space-y-1 text-emerald-200/90">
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
          <div className="ui-panel mt-3 border-purple-500/40 bg-purple-500/10 text-xs text-purple-100">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="font-medium">存储与文件诊断</div>
              <div className="text-[11px] text-purple-200/80">
                生成时间：{new Date(storageStats.generatedAt).toLocaleString()}
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="rounded-md border border-purple-400/30 bg-slate-950/30 p-2">
                <div className="text-[11px] text-purple-200/70">运行时总占用</div>
                <div className="mt-1 text-sm font-semibold text-purple-100">
                  {formatBytes(storageStats.totalRuntimeSizeBytes)}
                </div>
              </div>
              <div className="rounded-md border border-purple-400/30 bg-slate-950/30 p-2">
                <div className="text-[11px] text-purple-200/70">项目 / 事件</div>
                <div className="mt-1 text-sm font-semibold text-purple-100">
                  {storageStats.projectCount} / {storageStats.eventCount}
                </div>
              </div>
              <div className="rounded-md border border-purple-400/30 bg-slate-950/30 p-2">
                <div className="text-[11px] text-purple-200/70">运行时根目录</div>
                <div
                  className="mt-1 truncate text-[11px] text-purple-100"
                  title={storageStats.runtimeDataRoot}
                >
                  {storageStats.runtimeDataRoot}
                </div>
              </div>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-[11px]">
                <thead className="text-purple-200/80">
                  <tr className="border-b border-purple-400/20">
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
                      className="border-b border-purple-400/10 text-purple-100/90"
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
          <div className="ui-panel mt-3 border-orange-500/40 bg-orange-500/10 text-xs text-orange-100">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="font-medium">
                清理预览 · {getCleanupTargetLabel(cleanupPreview.target)}
              </div>
              <div className="text-[11px] text-orange-200/80">
                生成时间：{new Date(cleanupPreview.generatedAt).toLocaleString()}
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="rounded-md border border-orange-400/30 bg-slate-950/30 p-2">
                <div className="text-[11px] text-orange-200/70">候选项</div>
                <div className="mt-1 text-sm font-semibold text-orange-100">
                  {cleanupPreview.items.length}
                </div>
              </div>
              <div className="rounded-md border border-orange-400/30 bg-slate-950/30 p-2">
                <div className="text-[11px] text-orange-200/70">预计释放</div>
                <div className="mt-1 text-sm font-semibold text-orange-100">
                  {formatBytes(cleanupPreview.totalSizeBytes)}
                </div>
              </div>
              <div className="rounded-md border border-orange-400/30 bg-slate-950/30 p-2">
                <div className="text-[11px] text-orange-200/70">保留最新</div>
                <div className="mt-1 text-sm font-semibold text-orange-100">
                  {cleanupPreview.keepLatest} 项
                </div>
              </div>
            </div>
            <div className="mt-3 max-h-48 overflow-auto rounded-md border border-orange-400/20 bg-slate-950/30">
              {cleanupPreview.items.length > 0 ? (
                <table className="w-full min-w-[620px] text-left text-[11px]">
                  <thead className="text-orange-200/80">
                    <tr className="border-b border-orange-400/20">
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
                        className="border-b border-orange-400/10 text-orange-100/90"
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
                <p className="p-2 text-orange-100/80">暂无可清理项目。</p>
              )}
            </div>
            {cleanupPreview.items.length > 50 && (
              <p className="mt-1 text-[11px] text-orange-200/70">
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
          <div className="ui-panel mt-3 border-pink-500/40 bg-pink-500/10 text-xs text-pink-100">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="font-medium">资源索引与去重诊断</div>
              <div className="text-[11px] text-pink-200/80">
                生成时间：{new Date(resourceIndex.generatedAt).toLocaleString()}
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-4">
              <div className="rounded-md border border-pink-400/30 bg-slate-950/30 p-2">
                <div className="text-[11px] text-pink-200/70">资源文件</div>
                <div className="mt-1 text-sm font-semibold text-pink-100">
                  {resourceIndex.totalFileCount}
                </div>
              </div>
              <div className="rounded-md border border-pink-400/30 bg-slate-950/30 p-2">
                <div className="text-[11px] text-pink-200/70">资源总占用</div>
                <div className="mt-1 text-sm font-semibold text-pink-100">
                  {formatBytes(resourceIndex.totalSizeBytes)}
                </div>
              </div>
              <div className="rounded-md border border-pink-400/30 bg-slate-950/30 p-2">
                <div className="text-[11px] text-pink-200/70">重复文件 / 预计冗余</div>
                <div className="mt-1 text-sm font-semibold text-pink-100">
                  {resourceIndex.duplicateFileCount} /{' '}
                  {formatBytes(resourceIndex.duplicateSizeBytes)}
                </div>
              </div>
              <div className="rounded-md border border-pink-400/30 bg-slate-950/30 p-2">
                <div className="text-[11px] text-pink-200/70">已引用 / 未引用</div>
                <div className="mt-1 text-sm font-semibold text-pink-100">
                  {resourceIndex.referencedFileCount} / {resourceIndex.unreferencedFileCount}
                </div>
              </div>
            </div>
            <div className="mt-3 max-h-56 overflow-auto rounded-md border border-pink-400/20 bg-slate-950/30">
              <table className="w-full min-w-[760px] text-left text-[11px]">
                <thead className="text-pink-200/80">
                  <tr className="border-b border-pink-400/20">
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
                    <tr key={entry.key} className="border-b border-pink-400/10 text-pink-100/90">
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
              <p className="mt-1 text-[11px] text-pink-200/70">仅展示前 80 个资源文件。</p>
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
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200">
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
              />

              {!companionMode && (
                <div className="ml-1 text-[11px] text-slate-400">
                  当前展示 {visibleEvents.length} / {filteredEvents.length} 个事件
                  {hasMoreEvents && (
                    <button
                      type="button"
                      onClick={() => {
                        setEventVisibleCount((prev) => prev + EVENT_PAGE_SIZE)
                      }}
                      className="ml-2 rounded border border-slate-600 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700"
                    >
                      加载更多（+{EVENT_PAGE_SIZE}）
                    </button>
                  )}
                </div>
              )}
            </div>

            {!companionMode && (
              <Suspense
                fallback={
                  <section className="rounded-lg border border-slate-700 bg-slate-950/70 p-4">
                    <p className="text-sm text-slate-400">正在加载编辑器...</p>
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
      </section>
    </main>
  )
}

export default App
