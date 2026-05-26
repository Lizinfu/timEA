import { create } from 'zustand'
import type { TimelineEvent, TimelineProject } from '../../../shared/timeline'

interface TimelineState {
  project: TimelineProject | null
  selectedEventId: string | null
  hasLocalChanges: boolean
  setProjectFromExternal: (
    project: TimelineProject,
    options?: { preserveSelection?: boolean }
  ) => void
  selectEvent: (eventId: string) => void
  addEvent: () => void
  addEventAndGetProject: () => TimelineProject | null
  removeSelectedEvent: () => void
  updateSelectedEvent: (updater: (event: TimelineEvent) => TimelineEvent) => void
  markSaved: () => void
}

function createNewEvent(): TimelineEvent {
  const now = Date.now()
  return {
    id: `evt-${now}`,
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

  addEvent: () => {
    const state = get()
    if (!state.project) return

    const newEvent = createNewEvent()
    set({
      project: { ...state.project, events: [...state.project.events, newEvent] },
      selectedEventId: newEvent.id,
      hasLocalChanges: true
    })
  },

  addEventAndGetProject: () => {
    const state = get()
    if (!state.project) return null

    const newEvent = createNewEvent()
    const nextProject = { ...state.project, events: [...state.project.events, newEvent] }

    set({
      project: nextProject,
      selectedEventId: newEvent.id,
      hasLocalChanges: true
    })

    return nextProject
  },

  removeSelectedEvent: () => {
    const state = get()
    if (!state.project || !state.selectedEventId) return

    const nextEvents = state.project.events.filter((event) => event.id !== state.selectedEventId)

    set({
      project: { ...state.project, events: nextEvents },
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

    set({
      project: {
        ...state.project,
        events: nextEvents
      },
      hasLocalChanges: true
    })
  },

  markSaved: () => {
    set({ hasLocalChanges: false })
  }
}))
