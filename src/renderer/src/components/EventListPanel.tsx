import type { TimelineEvent } from '../../../shared/timeline'

interface EventListPanelProps {
  projectName: string
  isFictional: boolean
  eventCount: number
  isCompanionMode?: boolean
  events: TimelineEvent[]
  selectedEventId: string | null
  saving: boolean
  hasLocalChanges: boolean
  onSelect: (eventId: string) => void
  onAdd: () => void
  onQuickAdd?: () => void
  onRemove: () => void
  onSave: () => void
}

function EventListPanel(props: EventListPanelProps): React.JSX.Element {
  const {
    projectName,
    isFictional,
    eventCount,
    isCompanionMode,
    events,
    selectedEventId,
    saving,
    hasLocalChanges,
    onSelect,
    onAdd,
    onQuickAdd,
    onRemove,
    onSave
  } = props

  const hasSelection = Boolean(selectedEventId)

  return (
    <aside className="rounded-lg border border-slate-700 bg-slate-950/70 p-3">
      <div className="mb-3">
        <h2 className="text-lg font-semibold text-slate-100">{projectName}</h2>
        <p className="text-xs text-slate-400">
          模式：{isFictional ? '架空纪元' : '公历模式'} ｜事件数：{eventCount}
        </p>
      </div>

      {!isCompanionMode && (
        <div className="mb-3 flex gap-2">
          <button
            type="button"
            onClick={onAdd}
            className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-400"
          >
            新增事件
          </button>
          <button
            type="button"
            onClick={onRemove}
            disabled={!hasSelection}
            className="rounded-md bg-rose-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-400 disabled:opacity-50"
          >
            删除当前
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={saving || !hasLocalChanges}
            className="rounded-md bg-indigo-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-400 disabled:opacity-50"
          >
            {saving ? '保存中...' : hasLocalChanges ? '保存改动' : '已保存'}
          </button>
        </div>
      )}

      {isCompanionMode && (
        <div className="mb-3">
          <button
            type="button"
            onClick={onQuickAdd}
            className="w-full rounded-md border border-emerald-400/50 bg-emerald-500/20 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/30"
          >
            + 快速添加灵感节点
          </button>
        </div>
      )}

      <ul className="max-h-[62vh] space-y-2 overflow-auto pr-1">
        {events.map((event) => {
          const active = event.id === selectedEventId
          return (
            <li key={event.id}>
              <button
                type="button"
                onClick={() => onSelect(event.id)}
                className={`w-full rounded-md border px-3 py-2 text-left transition ${
                  active
                    ? 'border-indigo-400 bg-indigo-500/20'
                    : 'border-slate-700 bg-slate-900/70 hover:border-slate-500'
                }`}
              >
                <div className="text-xs text-indigo-300">{event.date.displayLabel}</div>
                <div className="mt-1 text-sm font-medium text-slate-100">{event.title}</div>
                <div className="mt-1 line-clamp-2 text-xs text-slate-400">{event.summary}</div>
              </button>
            </li>
          )
        })}
      </ul>
    </aside>
  )
}

export default EventListPanel
