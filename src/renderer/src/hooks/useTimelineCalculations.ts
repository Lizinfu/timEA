import { useCallback, useMemo } from 'react'
import {
  sortTimelineEvents,
  type TimelineProject,
  type TimelineEvent,
  type TimelineWorkspaceState
} from '../../../shared/timeline'

interface TimelineRange {
  min: number
  max: number
  span: number
}

interface TickMark {
  id: string
  ratio: number
  label: string
}

interface VisibleRangeSegment {
  id: string
  name: string
  summary?: string
  startEventId: string
  endEventId: string
  startSortValue: number
  endSortValue: number
  trackId: string
  color?: string
  createdAt: number
  updatedAt: number
  left: number
  width: number
}

interface ProjectOption {
  id: string
  name: string
}

export interface TimelineCalculations {
  sortedEvents: TimelineEvent[]
  availableTags: string[]
  filteredEvents: TimelineEvent[]
  visibleEvents: TimelineEvent[]
  hasMoreEvents: boolean
  sortedTracks: TimelineProject['tracks']
  trackEventCountMap: Map<string, number>
  timelineRange: TimelineRange
  mapSortValueToAxisRatio: (sortValue: number) => number
  transformTimelineRatio: (ratio: number) => number
  toTimelinePercent: (ratio: number) => string
  timelineTicks: TickMark[]
  selectedEventInVisible: boolean
  projectOptions: ProjectOption[]
  projectFilterMatchCount: number
  selectedEvent: TimelineEvent | null
  visibleRangeSegments: VisibleRangeSegment[]
  hasVisibleEvents: boolean
}

export function useTimelineCalculations(params: {
  project: TimelineProject | null
  activeTags: string[]
  eventVisibleCount: number
  selectedEventId: string | null
  timelineZoom: number
  timelinePan: number
  collapsedTrackIds: Set<string>
  projectFilterKeyword: string
  workspace: TimelineWorkspaceState | null
}): TimelineCalculations {
  const {
    project,
    activeTags,
    eventVisibleCount,
    selectedEventId,
    timelineZoom,
    timelinePan,
    projectFilterKeyword,
    workspace
  } = params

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

  const mapSortValueToAxisRatio = useCallback((sortValue: number): number => {
    if (filteredEvents.length === 0) return 0.5
    return Math.max(0, Math.min(1, (sortValue - timelineRange.min) / timelineRange.span))
  }, [filteredEvents, timelineRange])

  const transformTimelineRatio = useCallback((ratio: number): number => {
    return (ratio - 0.5) * timelineZoom + 0.5 + timelinePan
  }, [timelineZoom, timelinePan])

  const toTimelinePercent = useCallback((ratio: number): string => {
    const transformed = (ratio - 0.5) * timelineZoom + 0.5 + timelinePan
    return `${Math.max(0.02, Math.min(0.98, transformed)) * 100}%`
  }, [timelineZoom, timelinePan])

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
  }, [filteredEvents, timelineRange, mapSortValueToAxisRatio])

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

  const selectedEvent = useMemo(() => {
    if (!project || visibleEvents.length === 0) return null
    if (!selectedEventId) return visibleEvents[0]
    return visibleEvents.find((event) => event.id === selectedEventId) ?? visibleEvents[0]
  }, [project, visibleEvents, selectedEventId])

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
  }, [project?.rangeSegments, filteredEvents, timelineZoom, timelinePan, mapSortValueToAxisRatio, transformTimelineRatio])

  const hasVisibleEvents = filteredEvents.length > 0

  // Memoize the entire return object to prevent downstream re-renders
  return useMemo(() => ({
    sortedEvents,
    availableTags,
    filteredEvents,
    visibleEvents,
    hasMoreEvents,
    sortedTracks,
    trackEventCountMap,
    timelineRange,
    mapSortValueToAxisRatio,
    transformTimelineRatio,
    toTimelinePercent,
    timelineTicks,
    selectedEventInVisible,
    projectOptions,
    projectFilterMatchCount,
    selectedEvent,
    visibleRangeSegments,
    hasVisibleEvents
  }), [
    sortedEvents, availableTags, filteredEvents, visibleEvents, hasMoreEvents,
    sortedTracks, trackEventCountMap, timelineRange,
    mapSortValueToAxisRatio, transformTimelineRatio, toTimelinePercent,
    timelineTicks, selectedEventInVisible,
    projectOptions, projectFilterMatchCount, selectedEvent,
    visibleRangeSegments, hasVisibleEvents
  ])
}
