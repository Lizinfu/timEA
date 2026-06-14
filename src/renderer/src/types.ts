/**
 * 事件分页大小
 */
export const EVENT_PAGE_SIZE = 120

/**
 * 通知类型
 */
export type NoticeKind = 'error' | 'success' | 'info'

/**
 * UI 通知
 */
export interface UiNotice {
  kind: NoticeKind
  message: string
}

/**
 * 导出产物路径
 */
export interface ExportArtifacts {
  jsonPath: string
  htmlPath: string
  mdPath: string
  manifestPath?: string
  zipPath?: string
}
