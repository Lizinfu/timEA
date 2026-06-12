import { useEffect, useRef, useState } from 'react'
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
  pendingRangeStartEventId?: string | null
  onMarkRangeStart?: (eventId: string) => void
  onCreateRangeTo?: (eventId: string) => void
  onCompanionEventClick?: (eventId: string) => void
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
    onSave,
    pendingRangeStartEventId,
    onMarkRangeStart,
    onCreateRangeTo,
    onCompanionEventClick
  } = props

  const hasSelection = Boolean(selectedEventId)
  const listRef = useRef<HTMLUListElement>(null)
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
      className={`rounded-2xl border border-white/60 bg-white/70 backdrop-blur-md ${
        isCompanionMode
          ? 'p-2 shadow-[0_4px_14px_rgb(0,0,0,0.04)]'
          : 'p-3 shadow-[0_8px_30px_rgb(0,0,0,0.04)]'
      }`}
    >
      <div className={isCompanionMode ? 'mb-1.5' : 'mb-3'}>
        <h2 className={`${isCompanionMode ? 'text-[13px]' : 'text-lg'} font-semibold text-[#2C2E33]`}>
          {projectName}
        </h2>
        <p className="text-xs text-[#8B8D98]">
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
            className="rounded-md border border-[#A5B4CD] bg-[#EEF2F8] px-3 py-1.5 text-xs font-medium text-[#44506A] hover:bg-[#E5ECF6] disabled:opacity-50"
          >
            {saving ? '保存中...' : hasLocalChanges ? '保存改动' : '已保存'}
          </button>
        </div>
      )}

      {!isCompanionMode && onMarkRangeStart && onCreateRangeTo && (
        <div className="mb-3 rounded-md border border-[#E6E0D4] bg-[#FFFEFB]/80 p-2">
          <p className="mb-1 text-[11px] text-[#8B8D98]">区段创建</p>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (selectedEventId) onMarkRangeStart(selectedEventId)
              }}
              disabled={!selectedEventId}
              className="rounded border border-[#DED8CD] bg-[#FAF8F3] px-2 py-0.5 text-[10px] text-[#5F6470] hover:bg-white disabled:opacity-40"
            >
              设为起点
            </button>
            <button
              type="button"
              onClick={() => {
                if (selectedEventId) onCreateRangeTo(selectedEventId)
              }}
              disabled={!selectedEventId || !pendingRangeStartEventId}
              className="rounded border border-[#DED8CD] bg-[#FAF8F3] px-2 py-0.5 text-[10px] text-[#5F6470] hover:bg-white disabled:opacity-40"
            >
              设为终点
            </button>
          </div>
          {pendingRangeStartEventId && (
            <p className="mt-1 text-[10px] text-[#8B8D98]">已选起点，请选择终点事件后点击"设为终点"。</p>
          )}
        </div>
      )}

      {!isCompanionMode && availableTags.length > 0 && (
        <div className="mb-3 rounded-md border border-[#E6E0D4] bg-[#FFFEFB]/80 p-2">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[11px] text-[#8B8D98]">标签筛选</p>
            <button
              type="button"
              onClick={onClearTags}
              disabled={activeTags.length === 0}
              className="text-[11px] text-[#8B8D98] hover:text-[#5F6470] disabled:opacity-40"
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
                      ? 'border-[#A5B4CD] bg-[#EEF2F8] text-[#44506A]'
                      : 'border-[#DED8CD] bg-[#FAF8F3] text-[#5F6470] hover:bg-white'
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
        <div className="mb-2 rounded-md border border-[#A3BCA9] bg-[#ECF3ED] p-1.5">
          <button
            type="button"
            onClick={onQuickAdd}
            className="w-full rounded-md border border-[#A3BCA9] bg-[#DCEFD9] px-2.5 py-1.5 text-[11px] font-medium text-[#2C5F3A] hover:bg-[#D0E8CF]"
          >
            + 快速添加灵感节点
          </button>
        </div>
      )}

      <ul
        ref={listRef}
        className={`${isCompanionMode ? 'max-h-[68vh] space-y-1.5' : 'max-h-[62vh] space-y-2'} overflow-auto pr-1 scroll-smooth`}
        onWheel={isCompanionMode ? (e) => {
          // Ensure smooth wheel scrolling works in companion mode
          const list = listRef.current
          if (list) {
            list.scrollTop += e.deltaY
          }
        } : undefined}
      >
        {events.length === 0 && (
          <li className="rounded-lg border border-[#E6E0D4] bg-[#FFFEFB]/80 px-3 py-3 text-xs text-[#6B7280]">
            {isCompanionMode
              ? '暂无可显示的时间线节点，试试"快速添加灵感节点"。'
              : activeTags.length > 0
                ? '当前筛选条件下暂无事件，建议清空筛选。'
                : '当前没有事件，点击"新增事件"开始构建时间线。'}
          </li>
        )}

        {events.map((event) => {
          const active = event.id === selectedEventId
          return (
            <li key={event.id}>
              <button
                type="button"
                onClick={() => {
                  onSelect(event.id)
                  if (isCompanionMode) onCompanionEventClick?.(event.id)
                }}
                className={`group relative w-full rounded-lg border text-left transition ${
                  active
                    ? 'border-[#A5B4CD] bg-[#EEF2F8] shadow-[inset_0_0_0_1px_rgba(165,180,205,0.35)]'
                    : 'border-[#E6E0D4] bg-[#FFFEFB]/80 hover:border-[#C8CAD0] hover:bg-white'
                } ${isCompanionMode ? 'px-2 py-1.5' : 'px-3 py-2'}`}
              >
                {active && (
                  <span
                    className="absolute inset-y-1 left-0 w-1 rounded-r bg-[#A5B4CD]"
                    aria-hidden="true"
                  />
                )}
                <div className={`${isCompanionMode ? 'text-[10px]' : 'text-xs'} text-[#6B7280]`}>
                  {event.date.displayLabel}
                </div>
                <div
                  className={`${isCompanionMode ? 'mt-0.5 text-xs' : 'mt-1 text-sm'} font-medium text-[#2C2E33] group-hover:text-[#1A1B1E]`}
                >
                  {event.title}
                </div>
                {!isCompanionMode && (
                  <div className="line-clamp-2 mt-1 text-xs text-[#8B8D98]">
                    {event.summary}
                  </div>
                )}
                {!isCompanionMode && event.tags.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {event.tags.slice(0, 4).map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-[#DED8CD] bg-[#FAF8F3] px-1.5 py-0.5 text-[10px] text-[#5F6470]"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
                {isCompanionMode && event.tags.length > 0 && (
                  <div className="mt-1 text-[10px] text-[#8B8D98]">#{event.tags[0]}</div>
                )}
                {!isCompanionMode && event.coverImagePath && coverThumbMap[event.id] && (
                  <div className="mt-2 overflow-hidden rounded border border-[#E6E0D4]">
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
