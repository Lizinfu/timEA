import type { TimelineEvent, TimelineProject, TimelineRangeSegment } from '../../../shared/timeline'

interface TickMark {
  id: string
  ratio: number
  label: string
}

interface VisibleRangeSegment extends TimelineRangeSegment {
  left: number
  width: number
}

interface TimelineCanvasProps {
  project: TimelineProject
  filteredEvents: TimelineEvent[]
  sortedTracks: TimelineProject['tracks']
  trackEventCountMap: Map<string, number>
  collapsedTrackIds: Set<string>
  onToggleTrackCollapsed: (trackId: string) => void
  onSetAllTrackCollapsed: (collapsed: boolean) => void
  timelineTicks: TickMark[]
  toTimelinePercent: (ratio: number) => string
  mapSortValueToAxisRatio: (sortValue: number) => number
  visibleRangeSegments: VisibleRangeSegment[]
  coverThumbMap: Record<string, string>
  selectedEvent: TimelineEvent | null
  selectedRangeSegmentId: string | null
  onSelectRangeSegment: (id: string | null) => void
  rangeCreateMode: boolean
  onToggleRangeCreateMode: () => void
  dragState: { startX: number; currentX: number } | null
  eventDragState: { eventId: string; moved: boolean } | null
  // Zoom/Pan
  timelineZoom: number
  timelinePan: number
  onSetTimelineZoom: (zoom: number) => void
  onSetTimelinePan: (pan: number) => void
  onResetView: () => void
  // Event interactions
  onSelectEvent: (id: string) => void
  onOpenEditor: () => void
  onEventDragStart: (e: React.MouseEvent, eventId: string) => void
  // Canvas interactions
  onCanvasMouseDown: (e: React.MouseEvent, trackId: string) => void
  onCanvasMouseMove: (e: React.MouseEvent) => void
  onCanvasMouseUp: (e: React.MouseEvent, trackId: string) => void
  // Wheel/pan
  onWheel: (e: React.WheelEvent) => void
  onPanMouseDown: (e: React.MouseEvent) => void
  onPanMouseMove: (e: React.MouseEvent) => void
  onPanMouseUp: () => void
  onEventDragMove: (e: React.MouseEvent) => void
  onEventDragEnd: (e: React.MouseEvent) => void
  // Range segments
  rangeSegments: TimelineRangeSegment[]
  onRemoveRangeSegment: (id: string) => void
}

export default function TimelineCanvas({
  project,
  filteredEvents,
  sortedTracks,
  trackEventCountMap,
  collapsedTrackIds,
  onToggleTrackCollapsed,
  onSetAllTrackCollapsed,
  timelineTicks,
  toTimelinePercent,
  mapSortValueToAxisRatio,
  visibleRangeSegments,
  coverThumbMap,
  selectedEvent,
  selectedRangeSegmentId,
  onSelectRangeSegment,
  rangeCreateMode,
  onToggleRangeCreateMode,
  dragState,
  eventDragState,
  timelineZoom,
  timelinePan,
  onSetTimelineZoom,
  onSetTimelinePan,
  onResetView,
  onSelectEvent,
  onOpenEditor,
  onEventDragStart,
  onCanvasMouseDown,
  onCanvasMouseMove,
  onCanvasMouseUp,
  onWheel,
  onPanMouseDown,
  onPanMouseMove,
  onPanMouseUp,
  onEventDragMove,
  onEventDragEnd,
  rangeSegments,
  onRemoveRangeSegment
}: TimelineCanvasProps): React.JSX.Element {
  void project // reserved for future use
  const hasVisibleEvents = filteredEvents.length > 0
  const collapsedCount = sortedTracks.filter((t) => collapsedTrackIds.has(t.id)).length

  return (
    <section
      className="rounded-2xl border border-white/60 bg-white/70 p-4 shadow-[0_8px_30px_rgb(0,0,0,0.04)] backdrop-blur-md"
      onWheel={onWheel}
      onMouseDown={onPanMouseDown}
      onMouseMove={(e) => { onPanMouseMove(e); onEventDragMove(e) }}
      onMouseUp={(e) => { onPanMouseUp(); onEventDragEnd(e) }}
      onMouseLeave={() => { onPanMouseUp(); onEventDragEnd({} as React.MouseEvent) }}
    >
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[#2C2E33]">多轨时间线画布</h3>
        <span className="text-[11px] text-[#8B8D98]">Ctrl+滚轮缩放 · Shift+拖拽平移</span>
      </div>

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_200px]">
        <div>
          {hasVisibleEvents ? (
            <>
              {/* Master Ruler */}
              <div className="sticky top-0 z-10 mb-3 overflow-hidden rounded-xl border border-white/60 bg-white/70 px-3 py-2 backdrop-blur-md">
                <div className="relative h-8">
                  <div className="absolute inset-x-0 top-3 h-px bg-gradient-to-r from-[#D8D1C5] via-[#CFC7B8] to-[#D8D1C5]" />
                  {timelineTicks.map((tick) => (
                    <div
                      key={tick.id}
                      className="absolute top-0 -translate-x-1/2 text-[10px] text-[#8B8D98]"
                      style={{ left: toTimelinePercent(tick.ratio) }}
                    >
                      <div className="mb-1 h-2 w-px bg-[#CFC7B8]" />
                      {tick.label}
                    </div>
                  ))}
                </div>
              </div>

              {/* Track Rows */}
              <div className="space-y-3">
                {sortedTracks.map((track) => {
                  const count = trackEventCountMap.get(track.id) ?? 0
                  if (count === 0) return null
                  const isCollapsed = collapsedTrackIds.has(track.id)
                  const trackEvents = filteredEvents
                    .filter((e) => e.trackId === track.id)
                    .slice(0, 6)
                    .map((e) => ({ event: e, ratio: mapSortValueToAxisRatio(e.date.sortValue) }))
                    .sort((a, b) => a.ratio - b.ratio)

                  return (
                    <div
                      key={track.id}
                      className="rounded-xl border border-[#E6E0D4] bg-[#FFFEFB]/80 p-3"
                    >
                      <div className="mb-2 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-medium text-[#4F5563]">{track.name}</p>
                          <span className="text-[10px] text-[#8B8D98]">{count} 个事件</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onToggleTrackCollapsed(track.id)}
                          className="rounded border border-[#DED8CD] bg-[#FAF8F3] px-2 py-0.5 text-[10px] text-[#5F6470] hover:bg-white"
                        >
                          {isCollapsed ? '展开' : '折叠'}
                        </button>
                      </div>
                      {isCollapsed ? (
                        <p className="text-[11px] text-[#9AA0AD]">已折叠，包含 {count} 个事件</p>
                      ) : (
                        <div
                          data-track-container
                          className={`relative h-56 overflow-hidden ${rangeCreateMode ? 'cursor-crosshair' : ''}`}
                          onMouseDown={(e) => onCanvasMouseDown(e, track.id)}
                          onMouseMove={onCanvasMouseMove}
                          onMouseUp={(e) => onCanvasMouseUp(e, track.id)}
                        >
                          {/* Silk Thread - gradient with highlight at event positions */}
                          <div className="absolute inset-x-0 top-1/2 h-[1.5px]">
                            <div className="absolute inset-0 bg-gradient-to-r from-[#DCD5C8]/10 via-[#A3BCA9]/40 to-[#DCD5C8]/10" />
                            {trackEvents.map(({ event, ratio }) => (
                              <div
                                key={`glow-${event.id}`}
                                className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#A3BCA9]/25 blur-sm"
                                style={{ left: toTimelinePercent(ratio) }}
                              />
                            ))}
                          </div>
                          {/* Drag Preview */}
                          {dragState && (
                            <div
                              className="absolute top-0 h-full bg-[#A5B4CD]/20 border border-[#A5B4CD]/40"
                              style={{
                                left: `${Math.min(dragState.startX, dragState.currentX)}px`,
                                width: `${Math.abs(dragState.currentX - dragState.startX)}px`
                              }}
                            />
                          )}
                          {/* Range Segments */}
                          {visibleRangeSegments
                            .filter((seg) => seg.trackId === track.id)
                            .map((seg) => (
                              <div
                                key={seg.id}
                                className="absolute rounded border"
                                style={{
                                  left: `${seg.left}%`,
                                  width: `${seg.width}%`,
                                  top: '52px',
                                  height: '10px',
                                  backgroundColor: `${seg.color || '#CFE0FF'}88`,
                                  borderColor: selectedRangeSegmentId === seg.id ? '#6F86BC' : (seg.color || '#CFE0FF')
                                }}
                                title={`${seg.name}${seg.summary ? `：${seg.summary}` : ''}`}
                                onClick={() => onSelectRangeSegment(seg.id === selectedRangeSegmentId ? null : seg.id)}
                              />
                            ))}
                          {trackEvents.map(({ event, ratio }, index) => {
                            const isSelected = selectedEvent?.id === event.id
                            const isDragging = eventDragState?.eventId === event.id
                            const hasCover = Boolean(coverThumbMap[event.id])
                            const isOdd = index % 2 === 0
                            return (
                              <button
                                key={event.id}
                                type="button"
                                onClick={() => {
                                  if (!eventDragState?.moved) onSelectEvent(event.id)
                                }}
                                onDoubleClick={onOpenEditor}
                                onMouseDown={(e) => onEventDragStart(e, event.id)}
                                className={`absolute -translate-x-1/2 group transition-all duration-200 ${
                                  isDragging ? 'opacity-50' : ''
                                } ${isOdd ? 'bottom-[calc(50%+6px)]' : 'top-[calc(50%+6px)]'}`}
                                style={{ left: toTimelinePercent(ratio) }}
                                title={`${event.date.displayLabel} · ${event.title}`}
                              >
                                {/* Connector line from card to silk thread */}
                                <div
                                  className={`absolute left-1/2 w-px -translate-x-1/2 bg-gradient-to-b from-[#A3BCA9]/40 to-transparent ${
                                    isOdd ? 'top-full h-2.5' : 'bottom-full h-2.5'
                                  }`}
                                />
                                <div
                                  className={`rounded-2xl border backdrop-blur-md shadow-[0_4px_16px_rgb(0,0,0,0.06)] transition-all duration-200 overflow-hidden ${
                                    isSelected
                                      ? 'border-[#A5B4CD] bg-white/90 shadow-[0_6px_24px_rgba(165,180,205,0.25)]'
                                      : 'border-[#E6E0D4] bg-white/70 group-hover:shadow-[0_8px_30px_rgba(0,0,0,0.12)] group-hover:scale-[1.02]'
                                  } ${hasCover ? 'w-36' : 'w-26'}`}
                                >
                                  {hasCover && (
                                    <div className="overflow-hidden">
                                      <img
                                        src={coverThumbMap[event.id]}
                                        alt=""
                                        className="aspect-[2/1] w-full object-cover opacity-90"
                                      />
                                    </div>
                                  )}
                                  <div className="px-2.5 py-1.5">
                                    <div className="truncate text-[11px] font-semibold text-[#2C2E33]">
                                      {event.title}
                                    </div>
                                    {event.summary && (
                                      <div className="mt-0.5 line-clamp-2 text-[9px] leading-tight text-[#6B7280]">
                                        {event.summary}
                                      </div>
                                    )}
                                    <div className="mt-0.5 truncate text-[8px] text-[#8B8D98]">
                                      {event.date.displayLabel}
                                    </div>
                                    {event.tags.length > 0 && (
                                      <div className="mt-1 flex flex-wrap gap-0.5">
                                        {event.tags.slice(0, 3).map((tag) => (
                                          <span
                                            key={tag}
                                            className="rounded-full bg-[#EEF2F8] px-1.5 py-0.5 text-[7px] font-medium text-[#5F6470]"
                                          >
                                            {tag}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </>
          ) : (
            <p className="text-xs text-[#8B8D98]">暂无事件，先在左侧新增事件。</p>
          )}
        </div>

        {/* Console Panel */}
        <aside className="xl:sticky xl:top-3 xl:self-start h-fit rounded-2xl border border-white/70 bg-white/78 p-2.5 shadow-[0_10px_28px_rgb(0,0,0,0.08)] backdrop-blur-md">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8B8D98]">控制台</p>
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => onSetTimelineZoom(Math.max(0.3, +(timelineZoom - 0.2).toFixed(2)))} className="rounded border border-[#DED8CD] bg-[#FAF8F3] px-2 py-0.5 text-[11px] text-[#5F6470] hover:bg-white">－</button>
            <button type="button" onClick={() => onSetTimelineZoom(Math.min(4.0, +(timelineZoom + 0.2).toFixed(2)))} className="rounded border border-[#DED8CD] bg-[#FAF8F3] px-2 py-0.5 text-[11px] text-[#5F6470] hover:bg-white">＋</button>
            <button type="button" onClick={() => onSetTimelinePan(Math.max(-0.5, +(timelinePan - 0.06).toFixed(3)))} className="rounded border border-[#DED8CD] bg-[#FAF8F3] px-2 py-0.5 text-[11px] text-[#5F6470] hover:bg-white">←</button>
            <button type="button" onClick={() => onSetTimelinePan(Math.min(0.5, +(timelinePan + 0.06).toFixed(3)))} className="rounded border border-[#DED8CD] bg-[#FAF8F3] px-2 py-0.5 text-[11px] text-[#5F6470] hover:bg-white">→</button>
            <button type="button" onClick={onResetView} className="rounded border border-[#C7CFE0] bg-[#EEF2F8] px-2 py-0.5 text-[11px] text-[#5E6980] hover:bg-[#E5ECF6]">复位</button>
          </div>
          <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[10px] text-[#7E8391]">
            <span className="rounded border border-[#E3DDD2] bg-[#FBF9F4] px-1.5 py-0.5">Zoom {timelineZoom.toFixed(2)}x</span>
            <span className="rounded border border-[#E3DDD2] bg-[#FBF9F4] px-1.5 py-0.5">Pan {timelinePan.toFixed(2)}</span>
          </div>

          {/* Track collapse all */}
          {sortedTracks.length > 1 && (
            <div className="mb-2 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSetAllTrackCollapsed(true)}
                className="rounded border border-[#DED8CD] bg-[#FAF8F3] px-2 py-0.5 text-[10px] text-[#5F6470] hover:bg-white"
              >
                折叠全部
              </button>
              <button
                type="button"
                onClick={() => onSetAllTrackCollapsed(false)}
                className="rounded border border-[#DED8CD] bg-[#FAF8F3] px-2 py-0.5 text-[10px] text-[#5F6470] hover:bg-white"
              >
                展开全部
              </button>
              {collapsedCount > 0 && (
                <span className="text-[10px] text-[#8B8D98]">已折叠 {collapsedCount}</span>
              )}
            </div>
          )}

          {/* Range Create Mode Toggle */}
          <div className="mb-2 rounded-md border border-[#E6E0D4] bg-[#FFFEFB]/80 p-2">
            <div className="mb-1 flex items-center justify-between">
              <p className="text-[11px] text-[#6B7280]">区段创建模式</p>
              <button
                type="button"
                onClick={onToggleRangeCreateMode}
                className={`rounded border px-2 py-0.5 text-[10px] ${
                  rangeCreateMode
                    ? 'border-[#B8D5C1] bg-[#EAF5ED] text-[#45614D]'
                    : 'border-[#D9D4C8] bg-[#F6F2E9] text-[#6D6A63]'
                }`}
              >
                {rangeCreateMode ? '已开启' : '未开启'}
              </button>
            </div>
            <p className="text-[10px] text-[#8B8D98]">
              开启后可在画布上拖拽创建区段，或使用左侧"设起点/设终点"。
            </p>
          </div>

          <div className="max-h-32 space-y-1 overflow-auto pr-1">
            {sortedTracks.map((track) => (
              <div key={track.id} className="flex items-center justify-between rounded-md border border-[#DCD6CA] bg-[#FFFEFB]/92 px-2 py-1 text-[11px] text-[#4F5563]">
                <span className="truncate pr-2">{track.name}</span>
                <span className="text-[10px] text-[#8B8D98]">{trackEventCountMap.get(track.id) ?? 0}</span>
              </div>
            ))}
          </div>

          {/* Range Segment Management */}
          {rangeSegments.length > 0 && (
            <div className="mt-2 rounded-md border border-[#E6E0D4] bg-[#FFFEFB]/80 p-2">
              <p className="mb-1 text-[11px] text-[#6B7280]">区段管理</p>
              <div className="max-h-24 space-y-1 overflow-auto pr-1">
                {rangeSegments.map((seg) => (
                  <div
                    key={seg.id}
                    className={`flex items-center justify-between rounded border px-2 py-1 text-[10px] ${
                      selectedRangeSegmentId === seg.id
                        ? 'border-[#9FB0CC] bg-[#EDF1F8] text-[#4E5A73]'
                        : 'border-[#E4DED2] bg-[#FFFEFB] text-[#6E7482]'
                    }`}
                    onClick={() => onSelectRangeSegment(seg.id === selectedRangeSegmentId ? null : seg.id)}
                  >
                    <span className="truncate pr-2">{seg.name}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onRemoveRangeSegment(seg.id)
                        if (selectedRangeSegmentId === seg.id) onSelectRangeSegment(null)
                      }}
                      className="text-[#8A5A5A] hover:text-[#6B3A3A]"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {selectedRangeSegmentId && (
            <div className="mt-2 rounded-md border border-[#D8D7E8] bg-[#F7F8FC] p-2">
              <p className="text-[11px] font-medium text-[#565E78]">选中区段</p>
              <p className="mt-1 text-[10px] text-[#6E7482]">
                {rangeSegments.find((s) => s.id === selectedRangeSegmentId)?.name ?? '未知'}
              </p>
              <button
                type="button"
                onClick={() => {
                  onRemoveRangeSegment(selectedRangeSegmentId)
                  onSelectRangeSegment(null)
                }}
                className="mt-1 rounded border border-[#E3C8C8] bg-[#FDF3F3] px-2 py-0.5 text-[10px] text-[#8A5A5A] hover:bg-[#F9E9E9]"
              >
                删除区段
              </button>
            </div>
          )}
        </aside>
      </div>
    </section>
  )
}
