import type { TimelineCleanupTarget } from '../../../shared/timeline'

/**
 * 获取清理目标的中文标签
 */
export function getCleanupTargetLabel(target: TimelineCleanupTarget): string {
  if (target === 'current-project-exports') return '旧导出清理'
  if (target === 'autosnapshots') return '自动快照清理'
  if (target === 'duplicate-unused-resources') return '重复未引用资源清理'
  return '未引用正文图清理'
}
