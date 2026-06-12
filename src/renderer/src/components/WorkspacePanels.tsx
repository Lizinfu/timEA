import type {
  TimelineCleanupTarget,
  TimelineResourceIndexReport,
  TimelineStorageStats
} from '../../../shared/timeline'

interface ExportArtifacts {
  jsonPath: string
  htmlPath: string
  mdPath: string
  manifestPath?: string
  zipPath?: string
}

interface CleanupPreviewItem {
  key: string
  label: string
  sizeBytes: number
  fileCount: number
  reason: string
  path: string
}

interface CleanupPreviewData {
  target: TimelineCleanupTarget
  items: CleanupPreviewItem[]
  totalSizeBytes: number
  generatedAt: number
  keepLatest?: number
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

function getCleanupTargetLabel(target: TimelineCleanupTarget): string {
  if (target === 'current-project-exports') return '旧导出清理'
  if (target === 'autosnapshots') return '自动快照清理'
  if (target === 'duplicate-unused-resources') return '重复未引用资源清理'
  return '未引用正文图清理'
}

interface WorkspacePanelsProps {
  // Actions
  onExportWorkspaceBackup: () => void
  onImportWorkspaceBackup: () => void
  onRestoreFromSnapshot: () => void
  onExportProject: () => void
  onOpenExportDirectory: () => void
  onOpenCompanionWindow: () => void
  onCleanupUnusedImages: () => void
  onPreviewCleanup: (target: TimelineCleanupTarget, keepLatest?: number) => void
  onRefreshStorageStats: () => void
  onRefreshResourceIndex: () => void
  // State
  lastExportArtifacts: ExportArtifacts | null
  storageStats: TimelineStorageStats | null
  cleanupPreview: CleanupPreviewData | null
  resourceIndex: TimelineResourceIndexReport | null
  onSetLastExportArtifacts: (artifacts: ExportArtifacts | null) => void
  onSetStorageStats: (stats: TimelineStorageStats | null) => void
  onSetCleanupPreview: (preview: CleanupPreviewData | null) => void
  onSetResourceIndex: (index: TimelineResourceIndexReport | null) => void
  onRunCleanup: () => void
  onCopyText: (label: string, value?: string) => void
  onCopyAllPaths: (artifacts: ExportArtifacts | null) => void
  showNotice: (kind: 'error' | 'success' | 'info', message: string) => void
}

export default function WorkspacePanels({
  onExportWorkspaceBackup,
  onImportWorkspaceBackup,
  onRestoreFromSnapshot,
  onExportProject,
  onOpenExportDirectory,
  onOpenCompanionWindow,
  onCleanupUnusedImages,
  onPreviewCleanup,
  onRefreshStorageStats,
  onRefreshResourceIndex,
  lastExportArtifacts,
  storageStats,
  cleanupPreview,
  resourceIndex,
  onSetLastExportArtifacts,
  onSetStorageStats,
  onSetCleanupPreview,
  onSetResourceIndex,
  onRunCleanup,
  onCopyText,
  onCopyAllPaths,
  showNotice
}: WorkspacePanelsProps): React.JSX.Element {
  return (
    <>
      {/* Action panels */}
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <section className="ui-panel">
          <p className="ui-panel-title">数据安全区</p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={onExportWorkspaceBackup} className="btn-secondary">
              导出工作区备份
            </button>
            <button type="button" onClick={onImportWorkspaceBackup} className="btn-secondary">
              导入工作区备份
            </button>
            <button type="button" onClick={onRestoreFromSnapshot} className="btn-secondary">
              从最新自动快照恢复
            </button>
          </div>
        </section>

        <section className="ui-panel">
          <p className="ui-panel-title">导出区</p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={onExportProject} className="btn-primary">
              导出项目（含 Manifest/ZIP）
            </button>
            <button type="button" onClick={onOpenExportDirectory} className="btn-secondary">
              打开导出目录
            </button>
            <button type="button" onClick={onOpenCompanionWindow} className="btn-secondary">
              打开悬浮小窗（置顶）
            </button>
          </div>
        </section>

        <section className="ui-panel lg:col-span-2">
          <p className="ui-panel-title">治理区</p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={onCleanupUnusedImages} className="btn-secondary">
              清理未引用正文图片
            </button>
            <button type="button" onClick={() => onPreviewCleanup('current-project-exports', 5)} className="btn-secondary">
              预览旧导出清理
            </button>
            <button type="button" onClick={() => onPreviewCleanup('autosnapshots', 10)} className="btn-secondary">
              预览快照清理
            </button>
            <button type="button" onClick={() => onPreviewCleanup('unused-inline-images')} className="btn-secondary">
              预览正文图清理
            </button>
            <button type="button" onClick={() => onPreviewCleanup('duplicate-unused-resources')} className="btn-secondary">
              预览重复资源清理
            </button>
            <button type="button" onClick={onRefreshStorageStats} className="btn-secondary">
              查看存储统计
            </button>
            <button type="button" onClick={onRefreshResourceIndex} className="btn-secondary">
              查看资源索引
            </button>
          </div>
        </section>
      </div>

      {/* Export Artifacts Panel */}
      {lastExportArtifacts && (
        <div className="ui-panel mt-3 border-[#A3BCA9] bg-[#DCEFD9] text-xs text-[#2C5F3A]">
          <div className="mb-2 font-medium">最近一次导出产物</div>
          <div className="space-y-1 text-[#3A7D4E]">
            <p>JSON：{lastExportArtifacts.jsonPath}</p>
            <p>HTML：{lastExportArtifacts.htmlPath}</p>
            <p>MD：{lastExportArtifacts.mdPath}</p>
            {lastExportArtifacts.manifestPath && <p>Manifest：{lastExportArtifacts.manifestPath}</p>}
            {lastExportArtifacts.zipPath && <p>ZIP：{lastExportArtifacts.zipPath}</p>}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={onOpenExportDirectory} className="btn-secondary px-2 py-1 text-[11px]">打开导出目录</button>
            <button type="button" onClick={() => onCopyText('JSON', lastExportArtifacts.jsonPath)} className="btn-secondary px-2 py-1 text-[11px]">复制 JSON 路径</button>
            <button type="button" onClick={() => onCopyText('HTML', lastExportArtifacts.htmlPath)} className="btn-secondary px-2 py-1 text-[11px]">复制 HTML 路径</button>
            <button type="button" onClick={() => onCopyText('MD', lastExportArtifacts.mdPath)} className="btn-secondary px-2 py-1 text-[11px]">复制 MD 路径</button>
            <button type="button" onClick={() => onCopyAllPaths(lastExportArtifacts)} className="btn-secondary px-2 py-1 text-[11px]">复制全部路径</button>
            <button type="button" onClick={() => onCopyText('ZIP', lastExportArtifacts.zipPath)} className="btn-secondary px-2 py-1 text-[11px]">复制 ZIP 路径</button>
            <button type="button" onClick={() => onCopyText('Manifest', lastExportArtifacts.manifestPath)} className="btn-secondary px-2 py-1 text-[11px]">复制 Manifest 路径</button>
            <button type="button" onClick={() => { onSetLastExportArtifacts(null); showNotice('info', '已清空导出结果面板。') }} className="btn-secondary px-2 py-1 text-[11px]">清空面板</button>
          </div>
        </div>
      )}

      {/* Storage Stats Panel */}
      {storageStats && (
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
              <div className="mt-1 text-sm font-semibold text-[#4A3D6B]">{formatBytes(storageStats.totalRuntimeSizeBytes)}</div>
            </div>
            <div className="rounded-md border border-[#C4B5E0]/30 bg-white/50 p-2">
              <div className="text-[11px] text-[#7B6FA0]">项目 / 事件</div>
              <div className="mt-1 text-sm font-semibold text-[#4A3D6B]">{storageStats.projectCount} / {storageStats.eventCount}</div>
            </div>
            <div className="rounded-md border border-[#C4B5E0]/30 bg-white/50 p-2">
              <div className="text-[11px] text-[#7B6FA0]">运行时根目录</div>
              <div className="mt-1 truncate text-[11px] text-[#4A3D6B]" title={storageStats.runtimeDataRoot}>{storageStats.runtimeDataRoot}</div>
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
                  <tr key={entry.key} className="border-b border-[#C4B5E0]/10 text-[#4A3D6B]">
                    <td className="py-1 pr-3 font-medium">{entry.label}</td>
                    <td className="py-1 pr-3">{formatBytes(entry.sizeBytes)}</td>
                    <td className="py-1 pr-3">{entry.fileCount}</td>
                    <td className="py-1 pr-3">{entry.directoryCount}</td>
                    <td className="py-1 pr-3">{entry.exists ? '存在' : '未创建'}</td>
                    <td className="max-w-[260px] truncate py-1 pr-3" title={entry.path}>{entry.path}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={onRefreshStorageStats} className="btn-secondary px-2 py-1 text-[11px]">刷新统计</button>
            <button type="button" onClick={() => { onSetStorageStats(null); showNotice('info', '已关闭存储统计面板。') }} className="btn-secondary px-2 py-1 text-[11px]">关闭面板</button>
          </div>
        </div>
      )}

      {/* Cleanup Preview Panel */}
      {cleanupPreview && (
        <div className="ui-panel mt-3 border-[#E8C4A0] bg-[#FDF3E8] text-xs text-[#6B4D2E]">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="font-medium">清理预览 · {getCleanupTargetLabel(cleanupPreview.target)}</div>
            <div className="text-[11px] text-[#A07D5A]">生成时间：{new Date(cleanupPreview.generatedAt).toLocaleString()}</div>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="rounded-md border border-[#E8C4A0]/30 bg-white/50 p-2">
              <div className="text-[11px] text-[#A07D5A]">候选项</div>
              <div className="mt-1 text-sm font-semibold text-[#6B4D2E]">{cleanupPreview.items.length}</div>
            </div>
            <div className="rounded-md border border-[#E8C4A0]/30 bg-white/50 p-2">
              <div className="text-[11px] text-[#A07D5A]">预计释放</div>
              <div className="mt-1 text-sm font-semibold text-[#6B4D2E]">{formatBytes(cleanupPreview.totalSizeBytes)}</div>
            </div>
            <div className="rounded-md border border-[#E8C4A0]/30 bg-white/50 p-2">
              <div className="text-[11px] text-[#A07D5A]">保留最新</div>
              <div className="mt-1 text-sm font-semibold text-[#6B4D2E]">{cleanupPreview.keepLatest} 项</div>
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
                    <tr key={item.key} className="border-b border-[#E8C4A0]/10 text-[#6B4D2E]">
                      <td className="py-1 pl-2 pr-3 font-medium">{item.label}</td>
                      <td className="py-1 pr-3">{formatBytes(item.sizeBytes)}</td>
                      <td className="py-1 pr-3">{item.fileCount}</td>
                      <td className="py-1 pr-3">{item.reason}</td>
                      <td className="max-w-[220px] truncate py-1 pr-3" title={item.path}>{item.path}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="p-2 text-[#A07D5A]">暂无可清理项目。</p>
            )}
          </div>
          {cleanupPreview.items.length > 50 && (
            <p className="mt-1 text-[11px] text-[#A07D5A]">仅展示前 50 项，其余将在执行时一并处理。</p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={onRunCleanup} className="btn-secondary px-2 py-1 text-[11px]">执行当前清理</button>
            <button type="button" onClick={() => { onSetCleanupPreview(null); showNotice('info', '已关闭清理预览。') }} className="btn-secondary px-2 py-1 text-[11px]">关闭预览</button>
          </div>
        </div>
      )}

      {/* Resource Index Panel */}
      {resourceIndex && (
        <div className="ui-panel mt-3 border-[#E0A5C0] bg-[#FDF0F5] text-xs text-[#6B2E4A]">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="font-medium">资源索引与去重诊断</div>
            <div className="text-[11px] text-[#A05A7A]">生成时间：{new Date(resourceIndex.generatedAt).toLocaleString()}</div>
          </div>
          <div className="grid gap-2 sm:grid-cols-4">
            <div className="rounded-md border border-[#E0A5C0]/30 bg-white/50 p-2">
              <div className="text-[11px] text-[#A05A7A]">资源文件</div>
              <div className="mt-1 text-sm font-semibold text-[#6B2E4A]">{resourceIndex.totalFileCount}</div>
            </div>
            <div className="rounded-md border border-[#E0A5C0]/30 bg-white/50 p-2">
              <div className="text-[11px] text-[#A05A7A]">资源总占用</div>
              <div className="mt-1 text-sm font-semibold text-[#6B2E4A]">{formatBytes(resourceIndex.totalSizeBytes)}</div>
            </div>
            <div className="rounded-md border border-[#E0A5C0]/30 bg-white/50 p-2">
              <div className="text-[11px] text-[#A05A7A]">重复文件 / 预计冗余</div>
              <div className="mt-1 text-sm font-semibold text-[#6B2E4A]">{resourceIndex.duplicateFileCount} / {formatBytes(resourceIndex.duplicateSizeBytes)}</div>
            </div>
            <div className="rounded-md border border-[#E0A5C0]/30 bg-white/50 p-2">
              <div className="text-[11px] text-[#A05A7A]">已引用 / 未引用</div>
              <div className="mt-1 text-sm font-semibold text-[#6B2E4A]">{resourceIndex.referencedFileCount} / {resourceIndex.unreferencedFileCount}</div>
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
                    <td className="py-1 pl-2 pr-3">{entry.kind === 'cover-image' ? '封面图' : '正文图'}</td>
                    <td className="max-w-[160px] truncate py-1 pr-3" title={entry.fileName}>{entry.fileName}</td>
                    <td className="py-1 pr-3">{formatBytes(entry.sizeBytes)}</td>
                    <td className="py-1 pr-3">{entry.usageCount}</td>
                    <td className="max-w-[180px] truncate py-1 pr-3 font-mono" title={entry.sha256}>{entry.sha256}</td>
                    <td className="max-w-[240px] truncate py-1 pr-3" title={entry.path}>{entry.path}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {resourceIndex.entries.length > 80 && (
            <p className="mt-1 text-[11px] text-[#A05A7A]">仅展示前 80 个资源文件。</p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={onRefreshResourceIndex} className="btn-secondary px-2 py-1 text-[11px]">刷新索引</button>
            <button type="button" onClick={() => { onSetResourceIndex(null); showNotice('info', '已关闭资源索引面板。') }} className="btn-secondary px-2 py-1 text-[11px]">关闭面板</button>
          </div>
        </div>
      )}
    </>
  )
}
