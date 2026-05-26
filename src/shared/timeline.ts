export interface TimelineDate {
  sortValue: number
  displayLabel: string
  standardDate?: string
}

export interface TimelineEvent {
  id: string
  date: TimelineDate
  title: string
  summary: string
  content: string
  orderInSameTime?: number
  coverImagePath?: string
  tags: string[]
  createdAt: number
  updatedAt: number
}

export interface TimelineProject {
  schemaVersion: number
  id: string
  name: string
  isFictional: boolean
  events: TimelineEvent[]
}

export const CURRENT_PROJECT_SCHEMA_VERSION = 1

function normalizeEvent(input: Partial<TimelineEvent> | undefined, index: number): TimelineEvent {
  const now = Date.now()
  const rawSortValue = input?.date?.sortValue
  const sortValue = typeof rawSortValue === 'number' && Number.isFinite(rawSortValue) ? rawSortValue : now + index
  const createdAt =
    typeof input?.createdAt === 'number' && Number.isFinite(input.createdAt) ? input.createdAt : now + index
  const updatedAt =
    typeof input?.updatedAt === 'number' && Number.isFinite(input.updatedAt) ? input.updatedAt : createdAt
  const orderInSameTime =
    typeof input?.orderInSameTime === 'number' && Number.isFinite(input.orderInSameTime)
      ? input.orderInSameTime
      : createdAt

  return {
    id: input?.id?.trim() || `evt-${createdAt}-${index}`,
    date: {
      sortValue,
      displayLabel: input?.date?.displayLabel?.trim() || `未命名时间点 ${new Date(sortValue).toLocaleString()}`,
      standardDate: input?.date?.standardDate
    },
    title: input?.title?.trim() || '未命名事件',
    summary: input?.summary?.trim() || '',
    content: input?.content?.trim() || '<p></p>',
    orderInSameTime,
    coverImagePath: input?.coverImagePath,
    tags: Array.isArray(input?.tags) ? input.tags.filter((tag): tag is string => Boolean(tag && tag.trim())) : [],
    createdAt,
    updatedAt
  }
}

export function sortTimelineEvents(events: TimelineEvent[]): TimelineEvent[] {
  return [...events].sort((a, b) => {
    if (a.date.sortValue !== b.date.sortValue) {
      return a.date.sortValue - b.date.sortValue
    }

    const aOrder = a.orderInSameTime ?? a.createdAt
    const bOrder = b.orderInSameTime ?? b.createdAt
    if (aOrder !== bOrder) {
      return aOrder - bOrder
    }

    if (a.createdAt !== b.createdAt) {
      return a.createdAt - b.createdAt
    }

    return a.id.localeCompare(b.id)
  })
}

export function normalizeTimelineProject(input: Partial<TimelineProject> | null | undefined): TimelineProject {
  const rawEvents = Array.isArray(input?.events) ? input.events : []
  const normalizedEvents = rawEvents.map((event, index) => normalizeEvent(event, index))

  return {
    schemaVersion: CURRENT_PROJECT_SCHEMA_VERSION,
    id: input?.id?.trim() || 'timeline-project',
    name: input?.name?.trim() || '未命名时间线项目',
    isFictional: typeof input?.isFictional === 'boolean' ? input.isFictional : true,
    events: sortTimelineEvents(normalizedEvents)
  }
}

export interface TimelineApi {
  getProject: () => Promise<TimelineProject>
  saveProject: (project: TimelineProject) => Promise<TimelineProject>
  exportProject: (project: TimelineProject) => Promise<{ jsonPath: string; htmlPath: string; mdPath: string }>
  openExportDirectory: () => Promise<boolean>
  openCompanionWindow: () => Promise<boolean>
  onProjectUpdated: (listener: (project: TimelineProject) => void) => () => void
  selectCoverImage: () => Promise<string | null>
  importCoverImage: (sourcePath: string) => Promise<string | null>
  resolveCoverImage: (path: string) => Promise<string | null>
  checkFileExists: (path: string) => Promise<boolean>
}

export const DEFAULT_TIMELINE_PROJECT: TimelineProject = {
  schemaVersion: CURRENT_PROJECT_SCHEMA_VERSION,
  id: 'demo-project',
  name: '示例时间线项目',
  isFictional: true,
  events: [
    {
      id: 'evt-1',
      date: { sortValue: 1001, displayLabel: '星历1001年 春' },
      title: '王都建立',
      summary: '王国在北境建立第一座永久都城。',
      content: '<p>这是用于阶段一验证的 Mock 数据。</p>',
      orderInSameTime: 1,
      tags: ['主线', '世界观'],
      createdAt: Date.now(),
      updatedAt: Date.now()
    },
    {
      id: 'evt-2',
      date: { sortValue: 1004.2, displayLabel: '星历1004年 仲夏' },
      title: '边境冲突',
      summary: '与西部联盟发生首次大规模边境冲突。',
      content: '<p>你可以编辑后保存，重启后依然存在。</p>',
      orderInSameTime: 1,
      tags: ['战争'],
      createdAt: Date.now(),
      updatedAt: Date.now()
    }
  ]
}
