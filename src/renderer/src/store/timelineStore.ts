import { create } from 'zustand'
import type { TimelineEvent, TimelineProject, TimelineRangeSegment } from '../../../shared/timeline'

interface TimelineState {
  project: TimelineProject | null
  selectedEventId: string | null
  hasLocalChanges: boolean
  setProjectFromExternal: (
    project: TimelineProject,
    options?: { preserveSelection?: boolean }
  ) => void
  selectEvent: (eventId: string) => void
  addEvent: (preferredTrackId?: string) => void
  addEventAndGetProject: (preferredTrackId?: string) => TimelineProject | null
  addRangeSegment: (input: {
    name: string
    summary?: string
    startEventId: string
    endEventId: string
    trackId?: string
    color?: string
  }) => void
  updateRangeSegment: (
    segmentId: string,
    updater: (segment: TimelineRangeSegment) => TimelineRangeSegment
  ) => void
  removeRangeSegment: (segmentId: string) => void
  removeSelectedEvent: () => void
  updateSelectedEvent: (updater: (event: TimelineEvent) => TimelineEvent) => void
  updateProject: (updater: (project: TimelineProject) => TimelineProject) => void
  markSaved: () => void
}

function getFallbackTrackId(project: TimelineProject): string {
  return project.tracks[0]?.id || 'trk-main'
}

function resolveTrackId(project: TimelineProject, preferredTrackId?: string): string {
  if (preferredTrackId && project.tracks.some((track) => track.id === preferredTrackId)) {
    return preferredTrackId
  }
  return getFallbackTrackId(project)
}

function createNewEventForProject(project: TimelineProject, preferredTrackId?: string): TimelineEvent {
  const now = Date.now()
  return {
    id: `evt-${now}`,
    trackId: resolveTrackId(project, preferredTrackId),
    date: {
      sortValue: now,
      displayLabel: `新节点 ${new Date(now).toLocaleString()}`
    },
    title: '新建事件',
    summary: '请填写一句话概述。',
    content: '<p>请在这里填写详细内容。</p>',
    orderInSameTime: now,
    tags: [],
    createdAt: now,
    updatedAt: now
  }
}

function reconcileRangeSegments(project: TimelineProject): TimelineRangeSegment[] {
  const source = project.rangeSegments ?? []
  if (source.length === 0) return []

  const eventMap = new Map(project.events.map((event) => [event.id, event]))

  return source
    .flatMap((segment) => {
      const startEvent = eventMap.get(segment.startEventId)
      const endEvent = eventMap.get(segment.endEventId)
      if (!startEvent || !endEvent) return []

      const startSortValue = startEvent.date.sortValue
      const endSortValue = endEvent.date.sortValue

      if (startSortValue <= endSortValue) {
        return [
          {
            ...segment,
            startSortValue,
            endSortValue
          }
        ]
      }

      return [
        {
          ...segment,
          startEventId: endEvent.id,
          endEventId: startEvent.id,
          startSortValue: endSortValue,
          endSortValue: startSortValue
        }
      ]
    })
    .sort((a, b) => {
      if (a.startSortValue !== b.startSortValue) return a.startSortValue - b.startSortValue
      if (a.endSortValue !== b.endSortValue) return a.endSortValue - b.endSortValue
      return a.createdAt - b.createdAt
    })
}

export const useTimelineStore = create<TimelineState>((set, get) => ({
  project: null,
  selectedEventId: null,
  hasLocalChanges: false,

  setProjectFromExternal: (project, options) => {
    const preserveSelection = options?.preserveSelection ?? false
    const currentSelectedId = get().selectedEventId
    const nextSelectedId =
      preserveSelection && currentSelectedId && project.events.some((event) => event.id === currentSelectedId)
        ? currentSelectedId
        : (project.events[0]?.id ?? null)

    set({
      project,
      selectedEventId: nextSelectedId,
      hasLocalChanges: false
    })
  },

  selectEvent: (eventId) => {
    set({ selectedEventId: eventId })
  },

  addEvent: (preferredTrackId) => {
    const state = get()
    if (!state.project) return

    const newEvent = createNewEventForProject(state.project, preferredTrackId)
    set({
      project: { ...state.project, events: [...state.project.events, newEvent] },
      selectedEventId: newEvent.id,
      hasLocalChanges: true
    })
  },

  addEventAndGetProject: (preferredTrackId) => {
    const state = get()
    if (!state.project) return null

    const newEvent = createNewEventForProject(state.project, preferredTrackId)
    const nextProject = { ...state.project, events: [...state.project.events, newEvent] }

    set({
      project: nextProject,
      selectedEventId: newEvent.id,
      hasLocalChanges: true
    })

    return nextProject
  },

  addRangeSegment: (input) => {
    const state = get()
    if (!state.project) return

    const name = input.name.trim()
    if (!name) return

    const startEvent = state.project.events.find((event) => event.id === input.startEventId)
    const endEvent = state.project.events.find((event) => event.id === input.endEventId)
    if (!startEvent || !endEvent) return

    const resolvedTrackId =
      input.trackId?.trim() || startEvent.trackId || endEvent.trackId || getFallbackTrackId(state.project)

    const now = Date.now()
    const startSortValue = startEvent.date.sortValue
    const endSortValue = endEvent.date.sortValue

    const segment: TimelineRangeSegment =
      startSortValue <= endSortValue
        ? {
            id: `seg-${now}`,
            name,
            summary: input.summary?.trim() || undefined,
            startEventId: startEvent.id,
            endEventId: endEvent.id,
            trackId: resolvedTrackId,
            startSortValue,
            endSortValue,
            color: input.color?.trim() || undefined,
            createdAt: now,
            updatedAt: now
          }
        : {
            id: `seg-${now}`,
            name,
            summary: input.summary?.trim() || undefined,
            startEventId: endEvent.id,
            endEventId: startEvent.id,
            trackId: resolvedTrackId,
            startSortValue: endSortValue,
            endSortValue: startSortValue,
            color: input.color?.trim() || undefined,
            createdAt: now,
            updatedAt: now
          }

    const nextProject = {
      ...state.project,
      rangeSegments: reconcileRangeSegments({
        ...state.project,
        rangeSegments: [...(state.project.rangeSegments ?? []), segment]
      })
    }

    set({
      project: nextProject,
      hasLocalChanges: true
    })
  },

  updateRangeSegment: (segmentId, updater) => {
    const state = get()
    if (!state.project) return

    const nextProject = {
      ...state.project,
      rangeSegments: reconcileRangeSegments({
        ...state.project,
        rangeSegments: (state.project.rangeSegments ?? []).map((segment) =>
          segment.id === segmentId ? updater(segment) : segment
        )
      })
    }

    set({
      project: nextProject,
      hasLocalChanges: true
    })
  },

  removeRangeSegment: (segmentId) => {
    const state = get()
    if (!state.project) return

    const nextProject = {
      ...state.project,
      rangeSegments: (state.project.rangeSegments ?? []).filter((segment) => segment.id !== segmentId)
    }

    set({
      project: nextProject,
      hasLocalChanges: true
    })
  },

  removeSelectedEvent: () => {
    const state = get()
    if (!state.project || !state.selectedEventId) return

    const nextEvents = state.project.events.filter((event) => event.id !== state.selectedEventId)

    const nextProject = {
      ...state.project,
      events: nextEvents
    }

    set({
      project: {
        ...nextProject,
        rangeSegments: reconcileRangeSegments(nextProject)
      },
      selectedEventId: nextEvents[0]?.id ?? null,
      hasLocalChanges: true
    })
  },

  updateSelectedEvent: (updater) => {
    const state = get()
    if (!state.project || !state.selectedEventId) return

    const nextEvents = state.project.events.map((event) =>
      event.id === state.selectedEventId ? updater(event) : event
    )

    const nextProject = {
      ...state.project,
      events: nextEvents
    }

    set({
      project: {
        ...nextProject,
        rangeSegments: reconcileRangeSegments(nextProject)
      },
      hasLocalChanges: true
    })
  },

  updateProject: (updater) => {
    const state = get()
    if (!state.project) return

    const nextProject = updater(state.project)
    set({
      project: {
        ...nextProject,
        rangeSegments: reconcileRangeSegments(nextProject)
      },
      hasLocalChanges: true
    })
  },

  markSaved: () => {
    set({ hasLocalChanges: false })
  }
}))
