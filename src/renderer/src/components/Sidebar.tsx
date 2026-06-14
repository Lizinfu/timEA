import { useRef, useState, useEffect, type RefObject } from 'react'
import type { TimelineProject } from '../../../shared/timeline'

interface ProjectOption {
  id: string
  name: string
}

interface SidebarProps {
  sidebarCollapsed: boolean
  onToggleCollapse: () => void
  projectFilterKeyword: string
  onProjectFilterKeywordChange: (keyword: string) => void
  projectFilterInputRef: RefObject<HTMLInputElement | null>
  projectFilterMatchCount: number
  projectOptions: ProjectOption[]
  project: TimelineProject | null
  expandedProjectId: string | null
  onExpandProject: (id: string | null) => void
  onSwitchProject: (id: string) => void
  onToggleTrackVisibility: (trackId: string, visible: boolean) => void
  onRenameTrack: (trackId: string, currentName: string) => void
  onCreateProject: () => void
  onDuplicateProject: () => void
  onImportProject: () => void
  onDeleteProject: () => void
  onRenameProject: () => void
  renameInputRef: RefObject<HTMLInputElement | null>
  onEnterKeyDown: () => void
}

function AccordionContent({ expanded, children }: { expanded: boolean; children: React.ReactNode }): React.JSX.Element {
  const contentRef = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(0)
  const [shouldRender, setShouldRender] = useState(expanded)

  useEffect(() => {
    if (expanded) {
      setShouldRender(true)
    }
  }, [expanded])

  useEffect(() => {
    if (!contentRef.current) return
    if (expanded) {
      const scrollHeight = contentRef.current.scrollHeight
      setHeight(scrollHeight)
    } else {
      setHeight(0)
    }
  }, [expanded, children])

  const handleTransitionEnd = (): void => {
    if (!expanded) {
      setShouldRender(false)
    }
  }

  if (!shouldRender && !expanded) return <></>

  return (
    <div
      style={{ height: expanded ? height : 0 }}
      className="overflow-hidden transition-[height] duration-200 ease-in-out"
      onTransitionEnd={handleTransitionEnd}
    >
      <div ref={contentRef}>
        {children}
      </div>
    </div>
  )
}

export default function Sidebar({
  sidebarCollapsed,
  onToggleCollapse,
  projectFilterKeyword,
  onProjectFilterKeywordChange,
  projectFilterInputRef,
  projectFilterMatchCount,
  projectOptions,
  project,
  expandedProjectId,
  onExpandProject,
  onSwitchProject,
  onToggleTrackVisibility,
  onRenameTrack,
  onCreateProject,
  onDuplicateProject,
  onImportProject,
  onDeleteProject,
  onRenameProject,
  renameInputRef,
  onEnterKeyDown
}: SidebarProps): React.JSX.Element {
  return (
    <aside
      className={`shrink-0 bg-[#F0EFEA] text-[#4C505B] transition-all duration-300 ${
        sidebarCollapsed ? 'w-16' : 'w-64'
      }`}
    >
      <div className="flex h-full flex-col p-3">
        <div className="mb-3 flex items-center justify-between">
          <div className={`${sidebarCollapsed ? 'hidden' : 'block'}`}>
            <p className="text-[11px] uppercase tracking-[0.12em] text-[#8B8D98]">Timeline</p>
            <h2 className="text-sm font-semibold text-[#2C2E33]">Workspace</h2>
          </div>
          <button
            type="button"
            onClick={onToggleCollapse}
            className="rounded-md border border-[#DED8CD] bg-white/65 px-2 py-1 text-xs text-[#5F6470] hover:bg-white transition-colors"
          >
            {sidebarCollapsed ? '→' : '←'}
          </button>
        </div>

        {!sidebarCollapsed && (
          <>
            {/* Project Filter */}
            <div className="mb-3 space-y-2 rounded-2xl border border-white/60 bg-white/65 p-2.5 backdrop-blur-md">
              <p className="text-[11px] text-[#8B8D98]">项目筛选</p>
              <input
                ref={projectFilterInputRef as React.Ref<HTMLInputElement>}
                value={projectFilterKeyword}
                onChange={(event) => onProjectFilterKeywordChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && projectOptions.length > 0) {
                    event.preventDefault()
                    onEnterKeyDown()
                    return
                  }
                  if (event.key === 'Escape') {
                    event.preventDefault()
                    onProjectFilterKeywordChange('')
                  }
                }}
                placeholder="筛选项目..."
                className="w-full rounded-md border border-[#DED8CD] bg-[#FFFEFB] px-2 py-1.5 text-xs text-[#2C2E33] placeholder:text-[#A0A3AE]"
              />
              <p className="text-[10px] text-[#8B8D98]">匹配 {projectFilterMatchCount} 项 · Ctrl/Cmd+K</p>
            </div>

            {/* Project Accordion List */}
            <div className="flex-1 space-y-1 overflow-auto pr-1">
              {projectOptions.map((item) => {
                const isCurrent = item.id === project?.id
                const isExpanded = expandedProjectId === item.id || isCurrent
                return (
                  <div key={item.id} className="rounded-lg border border-[#E6E0D4] bg-white/60 overflow-hidden">
                    {/* Project Header */}
                    <button
                      type="button"
                      onClick={() => {
                        if (!isCurrent) onSwitchProject(item.id)
                        onExpandProject(isExpanded ? null : item.id)
                      }}
                      className={`flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs transition-colors ${
                        isCurrent
                          ? 'bg-[#EEF2F8] text-[#44506A]'
                          : 'text-[#4C505B] hover:bg-[#F5F2EB]'
                      }`}
                    >
                      <span
                        className={`text-[10px] transition-transform duration-200 ${
                          isExpanded ? 'rotate-0' : '-rotate-90'
                        }`}
                      >
                        ▾
                      </span>
                      <span className="flex-1 truncate font-medium">{item.name}</span>
                    </button>

                    {/* Track List (animated accordion) */}
                    <AccordionContent expanded={isExpanded && !!isCurrent && !!project}>
                      <div className="border-t border-[#E6E0D4] px-2 py-1.5">
                        <p className="mb-1 text-[10px] text-[#8B8D98]">轨道</p>
                        <div className="space-y-0.5">
                          {(project?.tracks ?? [])
                            .slice()
                            .sort((a, b) => a.order - b.order)
                            .map((track) => (
                              <div
                                key={track.id}
                                className="group/track flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] transition-colors hover:bg-[#EBE9E3]"
                              >
                                {/* Active track indicator */}
                                <div className={`w-0.5 h-3 rounded-full flex-shrink-0 transition-colors ${
                                  track.visible ? 'bg-[#A5B4CD]' : 'bg-transparent'
                                }`} />
                                {/* Visibility toggle */}
                                <button
                                  type="button"
                                  onClick={() => onToggleTrackVisibility(track.id, !track.visible)}
                                  className={`flex-shrink-0 text-[11px] transition-colors ${
                                    track.visible ? 'text-[#6B8E7B]' : 'text-[#C8CAD0]'
                                  }`}
                                  title={track.visible ? '隐藏轨道' : '显示轨道'}
                                >
                                  {track.visible ? '◉' : '○'}
                                </button>
                                {/* Track name */}
                                <span className={`flex-1 truncate transition-colors ${
                                  track.visible ? 'text-[#4C505B]' : 'text-[#A0A3AE]'
                                }`}>
                                  {track.name}
                                </span>
                                {/* Rename button - visible on hover */}
                                <button
                                  type="button"
                                  onClick={() => onRenameTrack(track.id, track.name)}
                                  className="flex-shrink-0 text-[10px] text-transparent group-hover/track:text-[#8B8D98] hover:!text-[#5F6470] transition-colors"
                                  title="重命名轨道"
                                >
                                  ✎
                                </button>
                              </div>
                            ))}
                        </div>
                      </div>
                    </AccordionContent>
                  </div>
                )
              })}
            </div>

            {/* Project Actions */}
            <div className="mt-2 space-y-1.5 rounded-2xl border border-white/60 bg-white/65 p-2.5 backdrop-blur-md">
              <div className="grid grid-cols-2 gap-1.5">
                <button type="button" onClick={onCreateProject} className="btn-primary text-[11px]">新建</button>
                <button type="button" onClick={onDuplicateProject} className="btn-secondary text-[11px]">复制</button>
                <button type="button" onClick={onImportProject} className="btn-secondary text-[11px]">导入</button>
                <button type="button" onClick={onDeleteProject} className="btn-danger text-[11px]">删除</button>
              </div>
              <input
                key={project?.id ?? 'rename-project-input'}
                defaultValue={project?.name ?? ''}
                ref={renameInputRef as React.Ref<HTMLInputElement>}
                placeholder="输入新项目名"
                className="w-full rounded-md border border-[#DED8CD] bg-[#FFFEFB] px-2 py-1 text-[11px] text-[#2C2E33] placeholder:text-[#A0A3AE]"
              />
              <button type="button" onClick={onRenameProject} className="w-full btn-secondary text-[11px]">
                重命名项目
              </button>
            </div>
          </>
        )}

        {sidebarCollapsed && (
          <div className="mt-3 flex flex-1 flex-col items-center gap-2">
            <button
              type="button"
              onClick={onCreateProject}
              className="h-8 w-8 rounded-md border border-[#DED8CD] bg-white/70 text-xs text-[#5F6470] hover:bg-white transition-colors"
              title="新建项目"
            >+</button>
            <button
              type="button"
              onClick={() => projectFilterInputRef.current?.focus()}
              className="h-8 w-8 rounded-md border border-[#DED8CD] bg-white/70 text-xs text-[#5F6470] hover:bg-white transition-colors"
              title="筛选项目"
            >⌕</button>
          </div>
        )}
      </div>
    </aside>
  )
}
