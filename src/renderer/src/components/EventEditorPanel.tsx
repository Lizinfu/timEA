import { useEffect, useState } from 'react'
import type { TimelineEvent } from '../../../shared/timeline'
import RichTextEditor from './RichTextEditor'

interface EventEditorPanelProps {
  event: TimelineEvent | null
  onUpdate: (updater: (event: TimelineEvent) => TimelineEvent) => void
  onSelectCoverImage: () => Promise<void>
  onRequestInsertInlineImage?: () => Promise<{ src: string; localPath?: string } | null>
}

function EventEditorPanel(props: EventEditorPanelProps): React.JSX.Element {
  const { event, onUpdate, onSelectCoverImage, onRequestInsertInlineImage } = props
  const [coverPreviewSrc, setCoverPreviewSrc] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    const run = async (): Promise<void> => {
      if (!event?.coverImagePath) {
        setCoverPreviewSrc(null)
        return
      }

      try {
        const exists = await window.api.checkFileExists(event.coverImagePath)
        if (!exists) {
          if (active) setCoverPreviewSrc(null)
          return
        }

        const resolved = await window.api.resolveCoverImage(event.coverImagePath)
        if (active) setCoverPreviewSrc(resolved ?? null)
      } catch {
        if (active) setCoverPreviewSrc(null)
      }
    }

    void run()

    return () => {
      active = false
    }
  }, [event?.coverImagePath, event?.id])

  if (!event) {
    return (
      <section className="rounded-2xl border border-white/60 bg-white/70 p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)] backdrop-blur-md">
        <p className="text-sm text-[#8B8D98]">请先在左侧选择或新增事件。</p>
      </section>
    )
  }

  return (
    <section className="rounded-2xl border border-white/60 bg-white/70 p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)] backdrop-blur-md">
      <div className="mx-auto max-w-3xl space-y-6">
        {/* Cover Image */}
        {coverPreviewSrc && (
          <div className="overflow-hidden rounded-xl border border-[#E6E0D4]">
            <img
              src={coverPreviewSrc}
              alt="封面"
              className="h-48 w-full object-cover opacity-90"
            />
            <div className="h-8 bg-gradient-to-t from-white/80 to-transparent" />
          </div>
        )}

        {/* Title - Large and prominent */}
        <input
          value={event.title}
          onChange={(e) =>
            onUpdate((target) => ({
              ...target,
              title: e.target.value,
              updatedAt: Date.now()
            }))
          }
          placeholder="事件标题"
          className="w-full border-none bg-transparent text-4xl font-bold text-[#2C2E33] placeholder:text-[#C8CAD0] focus:outline-none focus:ring-0"
        />

        {/* Attributes - Lightweight inline */}
        <div className="flex flex-wrap items-center gap-3 text-sm text-[#6B7280]">
          <div className="flex items-center gap-2">
            <span className="text-[#8B8D98]">时间</span>
            <input
              value={event.date.displayLabel}
              onChange={(e) =>
                onUpdate((target) => ({
                  ...target,
                  date: { ...target.date, displayLabel: e.target.value },
                  updatedAt: Date.now()
                }))
              }
              className="rounded-md border border-[#DED8CD] bg-[#FFFEFB] px-2 py-1 text-sm text-[#2C2E33] placeholder:text-[#A0A3AE] focus:border-[#A5B4CD] focus:outline-none focus:ring-1 focus:ring-[#A5B4CD]/30"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[#8B8D98]">标签</span>
            <input
              value={event.tags.join(', ')}
              onChange={(e) =>
                onUpdate((target) => ({
                  ...target,
                  tags: e.target.value
                    .split(/[,，]/)
                    .map((tag) => tag.trim())
                    .filter(Boolean),
                  updatedAt: Date.now()
                }))
              }
              placeholder="用逗号分隔"
              className="rounded-md border border-[#DED8CD] bg-[#FFFEFB] px-2 py-1 text-sm text-[#2C2E33] placeholder:text-[#A0A3AE] focus:border-[#A5B4CD] focus:outline-none focus:ring-1 focus:ring-[#A5B4CD]/30"
            />
          </div>
          <button
            type="button"
            onClick={() => void onSelectCoverImage()}
            className="rounded-md border border-[#DED8CD] bg-[#FAF8F3] px-2 py-1 text-xs text-[#5F6470] hover:bg-white"
          >
            {coverPreviewSrc ? '更换封面' : '添加封面'}
          </button>
        </div>

        {/* Summary */}
        <input
          value={event.summary}
          onChange={(e) =>
            onUpdate((target) => ({
              ...target,
              summary: e.target.value,
              updatedAt: Date.now()
            }))
          }
          placeholder="一句话概述"
          className="w-full border-none bg-transparent text-lg text-[#6B7280] placeholder:text-[#C8CAD0] focus:outline-none focus:ring-0"
        />

        {/* Rich Text Editor */}
        <div className="min-h-[300px] rounded-xl border border-[#E6E0D4] bg-[#FFFEFB]/50 p-4">
          <RichTextEditor
            value={event.content}
            placeholder="在这里填写详细内容..."
            onRequestInsertImage={onRequestInsertInlineImage}
            onChange={(html) =>
              onUpdate((target) => ({
                ...target,
                content: html,
                updatedAt: Date.now()
              }))
            }
          />
        </div>
      </div>
    </section>
  )
}

export default EventEditorPanel
