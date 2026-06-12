export interface TimelineDate {
  sortValue: number
  displayLabel: string
  standardDate?: string
}

export interface ParsedTimelineDateInput {
  calendar?: string
  year: number
  month?: number
  day?: number
  description?: string
  sortValue: number
  normalizedDisplayLabel: string
  normalizedStandardDate: string
}

export interface TimelineEvent {
  id: string
  trackId: string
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

export interface TimelineTrack {
  id: string
  name: string
  order: number
  color?: string
  visible: boolean
  createdAt: number
  updatedAt: number
}

export interface TimelineRangeSegment {
  id: string
  name: string
  summary?: string
  startEventId: string
  endEventId: string
  trackId: string
  startSortValue: number
  endSortValue: number
  color?: string
  createdAt: number
  updatedAt: number
}

export type TimelineScaleMode = 'gregorian' | 'fictional' | 'custom'

export interface TimelineCustomTick {
  id: string
  label: string
  start: number
  end: number
}

export interface TimelineScaleSegment {
  start: number
  end: number
  weight: number
}

export interface TimelineTimeScaleConfig {
  mode: TimelineScaleMode
  ticks?: TimelineCustomTick[]
  segments?: TimelineScaleSegment[]
}

export interface TimelineProject {
  schemaVersion: number
  id: string
  name: string
  isFictional: boolean
  timeScaleConfig?: TimelineTimeScaleConfig
  tracks: TimelineTrack[]
  events: TimelineEvent[]
  rangeSegments?: TimelineRangeSegment[]
}

export interface TimelineProjectMeta {
  id: string
  name: string
  updatedAt: number
}

export interface TimelineWorkspaceState {
  currentProjectId: string
  projects: TimelineProjectMeta[]
  recentProjectIds: string[]
}

export interface TimelineStorageStatsEntry {
  key: string
  label: string
  path: string
  exists: boolean
  fileCount: number
  directoryCount: number
  sizeBytes: number
}

export interface TimelineStorageStats {
  generatedAt: string
  runtimeDataRoot: string
  projectCount: number
  eventCount: number
  entries: TimelineStorageStatsEntry[]
  totalRuntimeSizeBytes: number
}

export type TimelineCleanupTarget =
  | 'current-project-exports'
  | 'autosnapshots'
  | 'unused-inline-images'
  | 'duplicate-unused-resources'

export interface TimelineCleanupPlanItem {
  key: string
  label: string
  path: string
  relatedPaths?: string[]
  exists: boolean
  fileCount: number
  directoryCount: number
  sizeBytes: number
  reason: string
}

export interface TimelineCleanupPreview {
  generatedAt: string
  target: TimelineCleanupTarget
  keepLatest: number
  items: TimelineCleanupPlanItem[]
  totalFileCount: number
  totalSizeBytes: number
}

export interface TimelineCleanupResult extends TimelineCleanupPreview {
  deletedCount: number
  deletedSizeBytes: number
  failedItems: Array<{ path: string; message: string }>
}

export type TimelineResourceKind = 'cover-image' | 'inline-image'

export interface TimelineResourceIndexEntry {
  key: string
  kind: TimelineResourceKind
  fileName: string
  path: string
  exists: boolean
  sizeBytes: number
  sha256: string
  referencedByProjectIds: string[]
  usageCount: number
}

export interface TimelineResourceIndexReport {
  generatedAt: string
  runtimeDataRoot: string
  manifestPath: string
  entries: TimelineResourceIndexEntry[]
  totalFileCount: number
  totalSizeBytes: number
  referencedFileCount: number
  unreferencedFileCount: number
  duplicateGroupCount: number
  duplicateFileCount: number
  duplicateSizeBytes: number
}

export interface TimelineResourceManifest {
  generatedAt: string
  runtimeDataRoot: string
  manifestPath: string
  entries: TimelineResourceIndexEntry[]
}

export const CURRENT_PROJECT_SCHEMA_VERSION = 3

const DEFAULT_TRACK_ID = 'trk-main'
const DEFAULT_TRACK_NAME = '主轨道'

const BRACKET_TIME_INPUT_PATTERN =
  /^\s*(?:\[([^\]]+)\])\s*([+-]?\d{1,6})\s*(?:(\d{1,2})\s*[月/-]\s*(\d{1,2})\s*[日号]?)?\s*(.*)?$/
const CALENDAR_PREFIX_TIME_INPUT_PATTERN =
  /^\s*([^\d[\]\s]{1,16})\s*([+-]?\d{1,6})年?\s*(?:(\d{1,2})\s*[月/-]\s*(\d{1,2})\s*[日号]?)?\s*(.*)?$/
const YEAR_FIRST_TIME_INPUT_PATTERN =
  /^\s*([+-]?\d{1,6})年?\s*(?:(\d{1,2})\s*[月/-]\s*(\d{1,2})\s*[日号]?)?\s*(.*)?$/

function normalizeDateLabel(parsed: ParsedTimelineDateInput): string {
  const calendarPrefix = parsed.calendar ? `[${parsed.calendar}]` : ''
  const monthDay =
    typeof parsed.month === 'number'
      ? `${parsed.month}月${typeof parsed.day === 'number' ? `${parsed.day}日` : ''}`
      : ''
  const description = parsed.description ? ` ${parsed.description}` : ''
  return `${calendarPrefix}${parsed.year}年${monthDay}${description}`.trim()
}

export function parseTimelineDateInput(input: string): ParsedTimelineDateInput | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const bracketMatched = BRACKET_TIME_INPUT_PATTERN.exec(trimmed)
  const calendarPrefixMatched = CALENDAR_PREFIX_TIME_INPUT_PATTERN.exec(trimmed)
  const yearFirstMatched = YEAR_FIRST_TIME_INPUT_PATTERN.exec(trimmed)

  const matched = bracketMatched ?? calendarPrefixMatched ?? yearFirstMatched
  if (!matched) return null

  const fromBracket = Boolean(bracketMatched)
  const fromCalendarPrefix = Boolean(calendarPrefixMatched)

  const calendarRaw = fromBracket
    ? matched[1]?.trim()
    : fromCalendarPrefix
      ? matched[1]?.trim()
      : undefined
  const year = Number(fromCalendarPrefix ? matched[2] : fromBracket ? matched[2] : matched[1])
  const monthRaw = fromCalendarPrefix ? matched[3] : fromBracket ? matched[3] : matched[2]
  const dayRaw = fromCalendarPrefix ? matched[4] : fromBracket ? matched[4] : matched[3]
  const descriptionRaw = fromCalendarPrefix ? matched[5] : fromBracket ? matched[5] : matched[4]
  const description = descriptionRaw?.trim().replace(/^[,，\s]+/, '') || undefined

  if (!Number.isInteger(year)) return null

  let month: number | undefined
  let day: number | undefined

  if (monthRaw !== undefined) {
    const parsedMonth = Number(monthRaw)
    if (!Number.isInteger(parsedMonth) || parsedMonth < 1 || parsedMonth > 12) return null
    month = parsedMonth
  }

  if (dayRaw !== undefined) {
    const parsedDay = Number(dayRaw)
    if (!Number.isInteger(parsedDay) || parsedDay < 1 || parsedDay > 31) return null
    day = parsedDay
  }

  const sortValue = year * 10000 + (month ?? 0) * 100 + (day ?? 0)
  const parsed: ParsedTimelineDateInput = {
    calendar: calendarRaw || undefined,
    year,
    month,
    day,
    description,
    sortValue,
    normalizedDisplayLabel: '',
    normalizedStandardDate: ''
  }

  parsed.normalizedDisplayLabel = normalizeDateLabel(parsed)
  parsed.normalizedStandardDate = `${parsed.calendar ?? ''}|${year}|${month ?? ''}|${day ?? ''}|${description ?? ''}`
  return parsed
}

export function formatTimelineSortValue(sortValue: number): string {
  const abs = Math.abs(Math.trunc(sortValue))
  if (abs >= 10000 && abs <= 9999999999) {
    const year = Math.trunc(sortValue / 10000)
    const mmdd = Math.abs(Math.trunc(sortValue) % 10000)
    const month = Math.trunc(mmdd / 100)
    const day = mmdd % 100

    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}年${month}月${day}日`
    }
    if (month >= 1 && month <= 12 && day === 0) {
      return `${year}年${month}月`
    }
    if (month === 0 && day === 0) {
      return `${year}年`
    }
  }

  if (Number.isFinite(sortValue) && abs > 0 && abs < 10000) {
    return `${Math.trunc(sortValue)}年`
  }

  if (Math.abs(sortValue) > 10_000_000_000) {
    return new Date(sortValue).toLocaleDateString('zh-CN', {
      year: 'numeric',
      month: '2-digit'
    })
  }

  return `${Math.trunc(sortValue)}`
}

export function formatTimelineSortValueWithCalendar(sortValue: number, calendar?: string): string {
  const base = formatTimelineSortValue(sortValue)
  if (!calendar?.trim()) return base
  return `${calendar}${base}`
}

function createDefaultTrack(now = Date.now()): TimelineTrack {
  return {
    id: DEFAULT_TRACK_ID,
    name: DEFAULT_TRACK_NAME,
    order: 0,
    visible: true,
    createdAt: now,
    updatedAt: now
  }
}

function normalizeTrack(input: Partial<TimelineTrack> | undefined, index: number): TimelineTrack {
  const now = Date.now()
  const createdAt =
    typeof input?.createdAt === 'number' && Number.isFinite(input.createdAt) ? input.createdAt : now + index
  const updatedAt =
    typeof input?.updatedAt === 'number' && Number.isFinite(input.updatedAt) ? input.updatedAt : createdAt

  return {
    id: input?.id?.trim() || `trk-${createdAt}-${index}`,
    name: input?.name?.trim() || `轨道 ${index + 1}`,
    order:
      typeof input?.order === 'number' && Number.isFinite(input.order) ? input.order : index,
    color: input?.color?.trim() || undefined,
    visible: typeof input?.visible === 'boolean' ? input.visible : true,
    createdAt,
    updatedAt
  }
}

function normalizeRangeSegment(
  input: Partial<TimelineRangeSegment> | undefined,
  index: number,
  eventMap: Map<string, TimelineEvent>
): TimelineRangeSegment | null {
  if (!input) return null

  const startEventId = input.startEventId?.trim()
  const endEventId = input.endEventId?.trim()
  if (!startEventId || !endEventId) return null

  const startEvent = eventMap.get(startEventId)
  const endEvent = eventMap.get(endEventId)
  if (!startEvent || !endEvent) return null

  const resolvedTrackId =
    input.trackId?.trim() || startEvent.trackId || endEvent.trackId || 'trk-main'

  const now = Date.now()
  const createdAt =
    typeof input.createdAt === 'number' && Number.isFinite(input.createdAt) ? input.createdAt : now + index
  const updatedAt =
    typeof input.updatedAt === 'number' && Number.isFinite(input.updatedAt) ? input.updatedAt : createdAt

  const startSortValue = startEvent.date.sortValue
  const endSortValue = endEvent.date.sortValue

  if (startSortValue <= endSortValue) {
    return {
      id: input.id?.trim() || `seg-${createdAt}-${index}`,
      name: input.name?.trim() || `区段 ${index + 1}`,
      summary: input.summary?.trim() || undefined,
      startEventId,
      endEventId,
      trackId: resolvedTrackId,
      startSortValue,
      endSortValue,
      color: input.color?.trim() || undefined,
      createdAt,
      updatedAt
    }
  }

  return {
    id: input.id?.trim() || `seg-${createdAt}-${index}`,
    name: input.name?.trim() || `区段 ${index + 1}`,
    summary: input.summary?.trim() || undefined,
    startEventId: endEventId,
    endEventId: startEventId,
    trackId: resolvedTrackId,
    startSortValue: endSortValue,
    endSortValue: startSortValue,
    color: input.color?.trim() || undefined,
    createdAt,
    updatedAt
  }
}

function normalizeEvent(
  input: Partial<TimelineEvent> | undefined,
  index: number,
  fallbackTrackId: string
): TimelineEvent {
  const now = Date.now()
  const parsedDisplayDate = parseTimelineDateInput(input?.date?.displayLabel ?? '')
  const rawSortValue = input?.date?.sortValue
  const sortValue =
    parsedDisplayDate?.sortValue ??
    (typeof rawSortValue === 'number' && Number.isFinite(rawSortValue) ? rawSortValue : now + index)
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
    trackId: input?.trackId?.trim() || fallbackTrackId,
    date: {
      sortValue,
      displayLabel:
        input?.date?.displayLabel?.trim() ||
        parsedDisplayDate?.normalizedDisplayLabel ||
        `未命名时间点 ${new Date(sortValue).toLocaleString()}`,
      standardDate: parsedDisplayDate?.normalizedStandardDate ?? input?.date?.standardDate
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

function normalizeTimelineTimeScaleConfig(
  input: TimelineTimeScaleConfig | undefined
): TimelineTimeScaleConfig {
  const mode: TimelineScaleMode =
    input?.mode === 'custom' || input?.mode === 'fictional' ? input.mode : 'gregorian'

  const ticks = Array.isArray(input?.ticks)
    ? input.ticks
        .map((tick, index) => {
          if (!tick || typeof tick !== 'object') return null
          const start = Number(tick.start)
          const end = Number(tick.end)
          if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null
          return {
            id: tick.id?.trim() || `tick-${index}`,
            label: tick.label?.trim() || `刻度 ${index + 1}`,
            start,
            end
          } satisfies TimelineCustomTick
        })
        .filter((item): item is TimelineCustomTick => Boolean(item))
    : undefined

  const segments = Array.isArray(input?.segments)
    ? input.segments
        .map((segment) => {
          const start = Number(segment.start)
          const end = Number(segment.end)
          const weight = Number(segment.weight)
          if (
            !Number.isFinite(start) ||
            !Number.isFinite(end) ||
            !Number.isFinite(weight) ||
            end <= start ||
            weight <= 0
          ) {
            return null
          }
          return { start, end, weight } satisfies TimelineScaleSegment
        })
        .filter((item): item is TimelineScaleSegment => Boolean(item))
    : undefined

  return {
    mode,
    ticks: ticks && ticks.length > 0 ? ticks : undefined,
    segments: segments && segments.length > 0 ? segments : undefined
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
  const now = Date.now()
  const rawTracks = Array.isArray(input?.tracks) ? input.tracks : []
  const normalizedTracksBase = rawTracks.map((track, index) => normalizeTrack(track, index))
  const normalizedTracks = normalizedTracksBase.length > 0 ? normalizedTracksBase : [createDefaultTrack(now)]
  const trackIds = new Set(normalizedTracks.map((track) => track.id))
  const fallbackTrackId = normalizedTracks[0].id

  const rawEvents = Array.isArray(input?.events) ? input.events : []
  const normalizedEvents = rawEvents.map((event, index) => {
    const normalized = normalizeEvent(event, index, fallbackTrackId)
    if (!trackIds.has(normalized.trackId)) {
      return {
        ...normalized,
        trackId: fallbackTrackId
      }
    }
    return normalized
  })

  const sortedNormalizedEvents = sortTimelineEvents(normalizedEvents)
  const eventMap = new Map(sortedNormalizedEvents.map((event) => [event.id, event]))

  const rawRangeSegments = Array.isArray(input?.rangeSegments) ? input.rangeSegments : []
  const normalizedRangeSegments = rawRangeSegments
    .map((segment, index) => normalizeRangeSegment(segment, index, eventMap))
    .filter((segment): segment is TimelineRangeSegment => Boolean(segment))
    .sort((a, b) => {
      if (a.startSortValue !== b.startSortValue) return a.startSortValue - b.startSortValue
      if (a.endSortValue !== b.endSortValue) return a.endSortValue - b.endSortValue
      return a.createdAt - b.createdAt
    })

  return {
    schemaVersion: CURRENT_PROJECT_SCHEMA_VERSION,
    id: input?.id?.trim() || 'timeline-project',
    name: input?.name?.trim() || '未命名时间线项目',
    isFictional: typeof input?.isFictional === 'boolean' ? input.isFictional : true,
    timeScaleConfig: normalizeTimelineTimeScaleConfig(input?.timeScaleConfig),
    tracks: [...normalizedTracks].sort((a, b) => a.order - b.order || a.createdAt - b.createdAt),
    events: sortedNormalizedEvents,
    rangeSegments: normalizedRangeSegments
  }
}

export interface TimelineApi {
  getProject: () => Promise<TimelineProject>
  saveProject: (project: TimelineProject) => Promise<TimelineProject>
  listProjects: () => Promise<TimelineWorkspaceState>
  createProject: (input?: { name?: string; isFictional?: boolean }) => Promise<TimelineProject>
  duplicateProject: (input: { projectId: string; name?: string }) => Promise<TimelineProject>
  importProjectFromFile: () => Promise<TimelineProject | null>
  exportWorkspaceBackup: () => Promise<{ backupPath: string; projectCount: number }>
  importWorkspaceBackupFromFile: () => Promise<TimelineProject | null>
  restoreWorkspaceFromLatestAutoSnapshot: () => Promise<TimelineProject | null>
  getStorageStats: () => Promise<TimelineStorageStats>
  getResourceIndex: () => Promise<TimelineResourceIndexReport>
  previewStorageCleanup: (input: {
    target: TimelineCleanupTarget
    keepLatest?: number
    project?: TimelineProject
  }) => Promise<TimelineCleanupPreview>
  runStorageCleanup: (input: {
    target: TimelineCleanupTarget
    keepLatest?: number
    project?: TimelineProject
  }) => Promise<TimelineCleanupResult>
  switchProject: (projectId: string) => Promise<TimelineProject>
  createTrack: (input: { projectId: string; name?: string; color?: string }) => Promise<TimelineProject>
  renameTrack: (input: { projectId: string; trackId: string; name: string }) => Promise<TimelineProject>
  reorderTracks: (input: { projectId: string; trackIdsInOrder: string[] }) => Promise<TimelineProject>
  toggleTrackVisibility: (input: {
    projectId: string
    trackId: string
    visible: boolean
  }) => Promise<TimelineProject>
  renameProject: (input: { projectId: string; name: string }) => Promise<TimelineProject>
  deleteProject: (projectId: string) => Promise<TimelineProject>
  exportProject: (project: TimelineProject) => Promise<{
    jsonPath: string
    htmlPath: string
    mdPath: string
    manifestPath?: string
    exportDir?: string
    zipPath?: string
  }>
  cleanupUnusedInlineImages: (
    project: TimelineProject
  ) => Promise<{ scanned: number; referenced: number; deleted: number }>
  openExportDirectory: () => Promise<boolean>
  openCompanionWindow: () => Promise<boolean>
  onProjectUpdated: (listener: (project: TimelineProject) => void) => () => void
  selectCoverImage: () => Promise<string | null>
  importCoverImage: (sourcePath: string) => Promise<string | null>
  importInlineImage: (sourcePath: string) => Promise<string | null>
  resolveCoverImage: (path: string) => Promise<string | null>
  checkFileExists: (path: string) => Promise<boolean>
  notifyEventSelected: (projectId: string, eventId: string) => Promise<void>
  notifyEventClickedInCompanion: (projectId: string, eventId: string) => Promise<void>
  onEventSelected: (listener: (projectId: string, eventId: string) => void) => () => void
  onEventClickedInCompanion: (listener: (projectId: string, eventId: string) => void) => () => void
}

export const DEFAULT_TIMELINE_PROJECT: TimelineProject = {
  schemaVersion: CURRENT_PROJECT_SCHEMA_VERSION,
  id: 'demo-project',
  name: '示例时间线项目',
  isFictional: true,
  timeScaleConfig: {
    mode: 'fictional'
  },
  tracks: [
    {
      id: DEFAULT_TRACK_ID,
      name: DEFAULT_TRACK_NAME,
      order: 0,
      visible: true,
      createdAt: Date.now(),
      updatedAt: Date.now()
    }
  ],
  events: [
    {
      id: 'evt-1',
      trackId: DEFAULT_TRACK_ID,
      date: { sortValue: 1001, displayLabel: '星历1001年 春' },
      title: '王都建立',
      summary: '王国在北境建立第一座永久都城。',
      content: '<p>这是示例时间线事件的 Mock 数据。</p>',
      orderInSameTime: 1,
      tags: ['主线', '世界观'],
      createdAt: Date.now(),
      updatedAt: Date.now()
    },
    {
      id: 'evt-2',
      trackId: DEFAULT_TRACK_ID,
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
