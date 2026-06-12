import { useCallback, type RefObject } from 'react'
import type {
  TimelineCleanupTarget,
  TimelineProject,
  TimelineWorkspaceState
} from '../../../shared/timeline'
import { useTimelineStore } from '../store/timelineStore'

type NoticeKind = 'error' | 'success' | 'info'

interface ExportArtifacts {
  jsonPath: string
  htmlPath: string
  mdPath: string
  manifestPath?: string
  zipPath?: string
}

interface CleanupPreview {
  target: TimelineCleanupTarget
  items: Array<{ key: string; label: string; sizeBytes: number; fileCount: number; reason: string; path: string }>
  totalSizeBytes: number
  generatedAt: number
  keepLatest?: number
  failedItems?: string[]
  deletedCount?: number
  deletedSizeBytes?: number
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

export function useAppActions(params: {
  project: TimelineProject | null
  pendingRangeStartEventId: string | null
  cleanupPreview: CleanupPreview | null
  renameInputRef: RefObject<HTMLInputElement | null>
  setSaving: (saving: boolean) => void
  setNotice: (notice: { kind: NoticeKind; message: string } | null) => void
  showNotice: (kind: NoticeKind, message: string) => void
  setLastExportArtifacts: (artifacts: ExportArtifacts | null) => void
  setWorkspace: (workspace: TimelineWorkspaceState) => void
  setActiveTags: (tags: string[] | ((prev: string[]) => string[])) => void
  setProjectFilterKeyword: (keyword: string) => void
  setStorageStats: (stats: unknown) => void
  setResourceIndex: (index: unknown) => void
  setCleanupPreview: (preview: CleanupPreview | null) => void
  setPendingRangeStartEventId: (id: string | null) => void
  setCoverThumbMap: (map: Record<string, string>) => void
}) {
  const {
    project,
    pendingRangeStartEventId,
    cleanupPreview,
    renameInputRef,
    setSaving,
    setNotice,
    showNotice,
    setLastExportArtifacts,
    setWorkspace,
    setActiveTags,
    setProjectFilterKeyword,
    setStorageStats,
    setResourceIndex,
    setCleanupPreview,
    setPendingRangeStartEventId
  } = params

  const setProjectFromExternal = useTimelineStore((s) => s.setProjectFromExternal)
  const addEventAndGetProject = useTimelineStore((s) => s.addEventAndGetProject)
  const updateSelectedEvent = useTimelineStore((s) => s.updateSelectedEvent)
  const addRangeSegment = useTimelineStore((s) => s.addRangeSegment)

  const saveProject = useCallback(async (): Promise<void> => {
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
  }, [project, setSaving, setNotice, setProjectFromExternal, setWorkspace, showNotice])

  const quickAddFromCompanion = useCallback(async (): Promise<void> => {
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
  }, [addEventAndGetProject, setSaving, setNotice, setProjectFromExternal, setWorkspace, showNotice])

  const handleMarkRangeStart = useCallback((eventId: string): void => {
    setPendingRangeStartEventId(eventId)
    showNotice('info', '已设置区段起点，请选择终点事件后点击"设为终点"。')
  }, [setPendingRangeStartEventId, showNotice])

  const handleCreateRangeTo = useCallback((eventId: string): void => {
    if (!project || !pendingRangeStartEventId) return

    const startEvent = project.events.find((e) => e.id === pendingRangeStartEventId)
    const endEvent = project.events.find((e) => e.id === eventId)
    if (!startEvent || !endEvent) {
      showNotice('error', '创建区段失败：起点或终点事件不存在。')
      setPendingRangeStartEventId(null)
      return
    }

    const defaultName = `${startEvent.title} - ${endEvent.title}`.slice(0, 40)
    const isCrossTrack = startEvent.trackId !== endEvent.trackId
    addRangeSegment({
      name: defaultName,
      startEventId: pendingRangeStartEventId,
      endEventId: eventId,
      trackId: startEvent.trackId,
      color: '#CFE0FF'
    })
    if (isCrossTrack) {
      showNotice('info', '跨轨区段已创建（以起点轨道为准）。')
    }

    setPendingRangeStartEventId(null)
    showNotice('success', '区段已创建。')
  }, [project, pendingRangeStartEventId, addRangeSegment, setPendingRangeStartEventId, showNotice])

  const exportProjectArtifacts = useCallback(async (): Promise<void> => {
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
  }, [project, setSaving, setNotice, setLastExportArtifacts, showNotice])

  const copyText = useCallback(async (label: string, value?: string): Promise<void> => {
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
  }, [showNotice])

  const copyAllExportPaths = useCallback(async (lastExportArtifacts: ExportArtifacts | null): Promise<void> => {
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
  }, [showNotice, copyText])

  const openExportDirectory = useCallback(async (): Promise<void> => {
    setNotice(null)
    const ok = await window.api.openExportDirectory()
    if (!ok) {
      showNotice('error', '打开导出目录失败，请手动查看 runtime-data/exports。')
    }
  }, [setNotice, showNotice])

  const selectCoverImageForSelectedEvent = useCallback(async (): Promise<void> => {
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
  }, [updateSelectedEvent, setSaving, setNotice, setProjectFromExternal, showNotice])

  const selectInlineImageForContent = useCallback(async (): Promise<{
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
  }, [project, setNotice, showNotice])

  const cleanupUnusedInlineImages = useCallback(async (): Promise<void> => {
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
  }, [project, setSaving, setNotice, showNotice])

  const previewStorageCleanup = useCallback(async (
    target: TimelineCleanupTarget,
    keepLatest?: number
  ): Promise<void> => {
    if (!project) return
    setSaving(true)
    setNotice(null)
    try {
      const preview = await window.api.previewStorageCleanup({ target, keepLatest, project })
      setCleanupPreview(preview as unknown as CleanupPreview)
      showNotice(
        'success',
        `${getCleanupTargetLabel(target)}预览完成：候选 ${(preview as unknown as CleanupPreview).items.length} 项，预计释放 ${formatBytes((preview as unknown as CleanupPreview).totalSizeBytes)}。`
      )
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '生成清理预览失败')
    } finally {
      setSaving(false)
    }
  }, [project, setSaving, setNotice, setCleanupPreview, showNotice])

  const runStorageCleanupFromPreview = useCallback(async (): Promise<void> => {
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
      // ignore confirm failures
    }

    setSaving(true)
    setNotice(null)
    try {
      const result = await window.api.runStorageCleanup({
        target: cleanupPreview.target,
        keepLatest: cleanupPreview.keepLatest,
        project
      })
      setCleanupPreview(result as unknown as CleanupPreview)
      const stats = await window.api.getStorageStats()
      setStorageStats(stats)
      const typedResult = result as unknown as CleanupPreview
      if (typedResult.failedItems && typedResult.failedItems.length > 0) {
        showNotice(
          'error',
          `清理部分完成：成功 ${typedResult.deletedCount} 项，失败 ${typedResult.failedItems.length} 项，已释放 ${formatBytes(typedResult.deletedSizeBytes ?? 0)}。`
        )
      } else {
        showNotice(
          'success',
          `清理完成：删除 ${typedResult.deletedCount} 项，释放 ${formatBytes(typedResult.deletedSizeBytes ?? 0)}。`
        )
      }
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '执行清理失败')
    } finally {
      setSaving(false)
    }
  }, [project, cleanupPreview, setSaving, setNotice, setCleanupPreview, setStorageStats, showNotice])

  const toggleTagFilter = useCallback((tag: string): void => {
    setActiveTags((prev: string[]) =>
      prev.includes(tag) ? prev.filter((item: string) => item !== tag) : [...prev, tag]
    )
  }, [setActiveTags])

  const clearTagFilter = useCallback((): void => {
    setActiveTags([])
  }, [setActiveTags])

  const switchProject = useCallback(async (projectId: string): Promise<void> => {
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
  }, [setSaving, setNotice, setProjectFromExternal, setLastExportArtifacts, setProjectFilterKeyword, setWorkspace, setActiveTags, showNotice])

  const createProject = useCallback(async (): Promise<void> => {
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
  }, [setSaving, setNotice, setProjectFromExternal, setLastExportArtifacts, setProjectFilterKeyword, setWorkspace, setActiveTags, showNotice])

  const duplicateCurrentProject = useCallback(async (): Promise<void> => {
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
  }, [project, setSaving, setNotice, setProjectFromExternal, setLastExportArtifacts, setProjectFilterKeyword, setWorkspace, setActiveTags, showNotice])

  const importProjectFromFile = useCallback(async (): Promise<void> => {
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
  }, [setSaving, setNotice, setProjectFromExternal, setLastExportArtifacts, setProjectFilterKeyword, setWorkspace, setActiveTags, showNotice])

  const exportWorkspaceBackup = useCallback(async (): Promise<void> => {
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
  }, [setSaving, setNotice, showNotice])

  const importWorkspaceBackup = useCallback(async (): Promise<void> => {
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
  }, [setSaving, setNotice, setProjectFromExternal, setLastExportArtifacts, setProjectFilterKeyword, setWorkspace, setActiveTags, showNotice])

  const restoreFromLatestAutoSnapshot = useCallback(async (): Promise<void> => {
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
  }, [setSaving, setNotice, setProjectFromExternal, setLastExportArtifacts, setProjectFilterKeyword, setWorkspace, setActiveTags, showNotice])

  const refreshStorageStats = useCallback(async (): Promise<void> => {
    setSaving(true)
    setNotice(null)
    try {
      const stats = await window.api.getStorageStats()
      setStorageStats(stats)
      showNotice('success', `存储统计已更新，总占用 ${formatBytes((stats as unknown as { totalRuntimeSizeBytes: number }).totalRuntimeSizeBytes)}。`)
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '读取存储统计失败')
    } finally {
      setSaving(false)
    }
  }, [setSaving, setNotice, setStorageStats, showNotice])

  const refreshResourceIndex = useCallback(async (): Promise<void> => {
    setSaving(true)
    setNotice(null)
    try {
      const report = await window.api.getResourceIndex()
      setResourceIndex(report)
      showNotice(
        'success',
        `资源索引已更新：文件 ${(report as unknown as { totalFileCount: number }).totalFileCount} 个，重复 ${(report as unknown as { duplicateFileCount: number }).duplicateFileCount} 个，未引用 ${(report as unknown as { unreferencedFileCount: number }).unreferencedFileCount} 个。`
      )
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '生成资源索引失败')
    } finally {
      setSaving(false)
    }
  }, [setSaving, setNotice, setResourceIndex, showNotice])

  const renameCurrentProject = useCallback(async (): Promise<void> => {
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
  }, [project, renameInputRef, setSaving, setNotice, setProjectFromExternal, setWorkspace, showNotice])

  const renameTrack = useCallback(async (trackId: string, currentName: string): Promise<void> => {
    if (!project) return

    let name: string | undefined
    try {
      if (typeof window.prompt === 'function') {
        const input = window.prompt('请输入新轨道名称：', currentName)
        if (input !== null) {
          name = input.trim()
        }
      }
    } catch {
      // ignore
    }

    if (!name || name === currentName) return

    setSaving(true)
    setNotice(null)
    try {
      const next = await window.api.renameTrack({ projectId: project.id, trackId, name })
      setProjectFromExternal(next, { preserveSelection: true })
      showNotice('success', '轨道已重命名。')
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '重命名轨道失败')
    } finally {
      setSaving(false)
    }
  }, [project, setSaving, setNotice, setProjectFromExternal, showNotice])

  const toggleTrackVisibility = useCallback(async (trackId: string, visible: boolean): Promise<void> => {
    if (!project) return
    setSaving(true)
    setNotice(null)
    try {
      const next = await window.api.toggleTrackVisibility({ projectId: project.id, trackId, visible })
      setProjectFromExternal(next, { preserveSelection: true })
      showNotice('success', visible ? '已显示轨道。' : '已隐藏轨道。')
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '切换轨道显隐失败')
    } finally {
      setSaving(false)
    }
  }, [project, setSaving, setNotice, setProjectFromExternal, showNotice])

  const deleteCurrentProject = useCallback(async (): Promise<void> => {
    if (!project) return

    try {
      if (typeof window.confirm === 'function') {
        const confirmed = window.confirm(`确认删除项目「${project.name}」吗？该操作不可撤销。`)
        if (!confirmed) return
      }
    } catch {
      // ignore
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
  }, [project, setSaving, setNotice, setProjectFromExternal, setLastExportArtifacts, setProjectFilterKeyword, setWorkspace, setActiveTags, showNotice])

  return {
    saveProject,
    quickAddFromCompanion,
    handleMarkRangeStart,
    handleCreateRangeTo,
    exportProjectArtifacts,
    copyText,
    copyAllExportPaths,
    openExportDirectory,
    selectCoverImageForSelectedEvent,
    selectInlineImageForContent,
    cleanupUnusedInlineImages,
    previewStorageCleanup,
    runStorageCleanupFromPreview,
    toggleTagFilter,
    clearTagFilter,
    switchProject,
    createProject,
    duplicateCurrentProject,
    importProjectFromFile,
    exportWorkspaceBackup,
    importWorkspaceBackup,
    restoreFromLatestAutoSnapshot,
    refreshStorageStats,
    refreshResourceIndex,
    renameCurrentProject,
    renameTrack,
    toggleTrackVisibility,
    deleteCurrentProject
  }
}
