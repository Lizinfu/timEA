import { useEffect, useState } from 'react'
import type { TimelineEvent } from '../../../shared/timeline'

interface EventListPanelProps {
  projectName: string
  isFictional: boolean
  eventCount: number
  isCompanionMode?: boolean
  events: TimelineEvent[]
  activeTags?: string[]
  availableTags?: string[]
  selectedEventId: string | null
  saving: boolean
  hasLocalChanges: boolean
  onSelect: (eventId: string) => void
  onToggleTag?: (tag: string) => void
  onClearTags?: () => void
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
    activeTags = [],
    availableTags = [],
    selectedEventId,
    saving,
    hasLocalChanges,
    onSelect,
    onToggleTag,
    onClearTags,
    onAdd,
    onQuickAdd,
    onRemove,
    onSave
  } = props

  const hasSelection = Boolean(selectedEventId)
  const [coverThumbMap, setCoverThumbMap] = useState<Record<string, string>>({})

  useEffect(() => {
    let active = true

    const run = async (): Promise<void> => {
      const entries = await Promise.all(
        events
          .filter((event) => Boolean(event.coverImagePath))
          .map(async (event) => {
            const path = event.coverImagePath
            if (!path) return null
            const exists = await window.api.checkFileExists(path)
            if (!exists) return null
            const resolved = await window.api.resolveCoverImage(path)
            if (!resolved) return null
            return [event.id, resolved] as const
          })
      )

      if (!active) return
      const next: Record<string, string> = {}
      for (const item of entries) {
        if (!item) continue
        next[item[0]] = item[1]
      }
      setCoverThumbMap(next)
    }

    void run()

    return () => {
      active = false
    }
  }, [events])

  return (
    <aside
      className={`rounded-xl border bg-slate-950/75 ${
        isCompanionMode
          ? 'border-slate-700/60 p-2 shadow-[0_4px_14px_rgba(2,6,23,0.28)]'
          : 'border-slate-700/80 p-3 shadow-[0_8px_24px_rgba(2,6,23,0.35)]'
      }`}
    >
      <div className={isCompanionMode ? 'mb-1.5' : 'mb-3'}>
        <h2
          className={`${isCompanionMode ? 'text-[13px]' : 'text-lg'} font-semibold text-slate-100`}
        >
          {projectName}
        </h2>
        <p className="text-xs text-slate-400">
          模式：{isFictional ? '架空纪元' : '公历模式'} ｜事件数：{eventCount}
        </p>
      </div>

      {!isCompanionMode && (
        <div className="mb-3 flex gap-2">
          <button type="button" onClick={onAdd} className="btn-primary">
            新增事件
          </button>
          <button
            type="button"
            onClick={onRemove}
            disabled={!hasSelection}
            className="btn-danger disabled:opacity-50"
          >
            删除当前
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={saving || !hasLocalChanges}
            className="btn-secondary border-indigo-400/60 bg-indigo-500/20 text-indigo-200 hover:bg-indigo-500/30 disabled:opacity-50"
          >
            {saving ? '保存中...' : hasLocalChanges ? '保存改动' : '已保存'}
          </button>
        </div>
      )}

      {!isCompanionMode && availableTags.length > 0 && (
        <div className="mb-3 rounded-md border border-slate-700 bg-slate-900/60 p-2">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[11px] text-slate-400">标签筛选</p>
            <button
              type="button"
              onClick={onClearTags}
              disabled={activeTags.length === 0}
              className="text-[11px] text-slate-400 hover:text-slate-200 disabled:opacity-40"
            >
              清空
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {availableTags.map((tag) => {
              const activeTag = activeTags.includes(tag)
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => onToggleTag?.(tag)}
                  className={`rounded-full border px-2 py-0.5 text-[11px] transition ${
                    activeTag
                      ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-600 bg-slate-800/80 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  #{tag}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {isCompanionMode && (
        <div className="mb-2 rounded-md border border-emerald-500/20 bg-emerald-500/5 p-1.5">
          <button
            type="button"
            onClick={onQuickAdd}
            className="w-full rounded-md border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/25"
          >
            + 快速添加灵感节点
          </button>
        </div>
      )}

      <ul
        className={`${isCompanionMode ? 'max-h-[68vh] space-y-1.5' : 'max-h-[62vh] space-y-2'} overflow-auto pr-1`}
      >
        {events.length === 0 && (
          <li className="rounded-lg border border-slate-700/80 bg-slate-900/60 px-3 py-3 text-xs text-slate-300">
            {isCompanionMode
              ? '暂无可显示的时间线节点，试试“快速添加灵感节点”。'
              : activeTags.length > 0
                ? '当前筛选条件下暂无事件，建议清空筛选。'
                : '当前没有事件，点击“新增事件”开始构建时间线。'}
          </li>
        )}

        {events.map((event) => {
          const active = event.id === selectedEventId
          return (
            <li key={event.id}>
              <button
                type="button"
                onClick={() => onSelect(event.id)}
                className={`group relative w-full rounded-lg border text-left transition ${
                  active
                    ? isCompanionMode
                      ? 'border-cyan-400/70 bg-cyan-500/14 shadow-[inset_0_0_0_1px_rgba(34,211,238,0.28)]'
                      : 'border-indigo-400/80 bg-indigo-500/20 shadow-[inset_0_0_0_1px_rgba(129,140,248,0.35)]'
                    : 'border-slate-700 bg-slate-900/70 hover:border-slate-500 hover:bg-slate-900/90'
                } ${isCompanionMode ? 'px-2 py-1.5' : 'px-3 py-2'}`}
              >
                {active && (
                  <span
                    className={`absolute inset-y-1 left-0 w-1 rounded-r ${isCompanionMode ? 'bg-cyan-300/90' : 'bg-indigo-300/90'}`}
                    aria-hidden="true"
                  />
                )}
                <div
                  className={`${isCompanionMode ? 'text-[10px] text-cyan-300/90' : 'text-xs text-indigo-300'}`}
                >
                  {event.date.displayLabel}
                </div>
                <div
                  className={`${isCompanionMode ? 'mt-0.5 text-xs' : 'mt-1 text-sm'} font-medium text-slate-100 group-hover:text-white`}
                >
                  {event.title}
                </div>
                <div
                  className={`${isCompanionMode ? 'line-clamp-1 text-[11px]' : 'line-clamp-2 text-xs'} mt-1 text-slate-400`}
                >
                  {event.summary}
                </div>
                {!isCompanionMode && event.tags.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {event.tags.slice(0, 4).map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-slate-600/80 bg-slate-800/80 px-1.5 py-0.5 text-[10px] text-slate-300"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
                {isCompanionMode && event.tags.length > 0 && (
                  <div className="mt-1 text-[10px] text-slate-500">#{event.tags[0]}</div>
                )}
                {!isCompanionMode && event.coverImagePath && coverThumbMap[event.id] && (
                  <div className="mt-2 overflow-hidden rounded border border-slate-700">
                    <img
                      src={coverThumbMap[event.id]}
                      alt="封面缩略"
                      className="h-14 w-full object-cover opacity-90"
                    />
                  </div>
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </aside>
  )
}

export default EventListPanel
