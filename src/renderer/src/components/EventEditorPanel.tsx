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
  const [coverPreviewMessage, setCoverPreviewMessage] = useState<string | null>(null)
  const inputClassName =
    'w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-400/70 focus:outline-none focus:ring-2 focus:ring-indigo-500/30'

  useEffect(() => {
    let active = true

    const run = async (): Promise<void> => {
      if (!event?.coverImagePath) {
        setCoverPreviewSrc(null)
        setCoverPreviewMessage(null)
        return
      }

      try {
        const exists = await window.api.checkFileExists(event.coverImagePath)
        if (!exists) {
          if (active) {
            setCoverPreviewSrc(null)
            setCoverPreviewMessage('当前封面路径已失效（文件不存在），请重新选择图片。')
          }
          return
        }

        const resolved = await window.api.resolveCoverImage(event.coverImagePath)
        if (active) {
          if (resolved) {
            setCoverPreviewSrc(resolved)
            setCoverPreviewMessage(null)
          } else {
            setCoverPreviewSrc(null)
            setCoverPreviewMessage('图片解析失败，请重新选择图片。')
          }
        }
      } catch {
        if (active) {
          setCoverPreviewSrc(null)
          setCoverPreviewMessage('图片读取失败，请重新选择图片。')
        }
      }
    }

    void run()

    return () => {
      active = false
    }
  }, [event?.coverImagePath, event?.id])

  if (!event) {
    return (
      <section className="rounded-xl border border-slate-700/80 bg-slate-950/75 p-4 shadow-[0_8px_24px_rgba(2,6,23,0.35)]">
        <p className="text-sm text-slate-400">请先在左侧选择或新增事件。</p>
      </section>
    )
  }

  return (
    <section className="rounded-xl border border-slate-700/80 bg-slate-950/75 p-4 shadow-[0_8px_24px_rgba(2,6,23,0.35)]">
      <div className="space-y-4">
        <div className="ui-panel !bg-slate-900/45 !p-3">
          <p className="ui-panel-title">事件基础信息</p>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-sm">
              <span className="mb-1 block text-slate-300">显示时间</span>
              <input
                value={event.date.displayLabel}
                onChange={(e) =>
                  onUpdate((target) => ({
                    ...target,
                    date: { ...target.date, displayLabel: e.target.value },
                    updatedAt: Date.now()
                  }))
                }
                className={inputClassName}
              />
            </label>

            <label className="text-sm">
              <span className="mb-1 block text-slate-300">排序值 sortValue</span>
              <input
                type="number"
                value={event.date.sortValue}
                onChange={(e) => {
                  const nextValue = Number.parseFloat(e.target.value)
                  onUpdate((target) => ({
                    ...target,
                    date: {
                      ...target.date,
                      sortValue: Number.isFinite(nextValue) ? nextValue : target.date.sortValue
                    },
                    updatedAt: Date.now()
                  }))
                }}
                className={inputClassName}
              />
            </label>
          </div>

          <label className="block text-sm">
            <span className="mb-1 block text-slate-300">标题</span>
            <input
              value={event.title}
              onChange={(e) =>
                onUpdate((target) => ({
                  ...target,
                  title: e.target.value,
                  updatedAt: Date.now()
                }))
              }
              className={inputClassName}
            />
          </label>

          <label className="block text-sm">
            <span className="mb-1 block text-slate-300">一句话概述</span>
            <input
              value={event.summary}
              onChange={(e) =>
                onUpdate((target) => ({
                  ...target,
                  summary: e.target.value,
                  updatedAt: Date.now()
                }))
              }
              className={inputClassName}
            />
          </label>

          <label className="block text-sm">
            <span className="mb-1 block text-slate-300">标签（逗号分隔）</span>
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
              className={inputClassName}
            />
          </label>
        </div>

        <div className="ui-panel !bg-slate-900/45 !p-3 text-sm">
          <p className="ui-panel-title">详细内容</p>
          <span className="mb-1 block text-slate-300">详细内容（阶段四：基础富文本）</span>
          <RichTextEditor
            value={event.content}
            placeholder="请在这里填写详细内容..."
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

        <div className="ui-panel !bg-slate-900/45 !p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm text-slate-200">封面图（阶段四：本地路径挂载）</span>
            <button
              type="button"
              onClick={() => {
                void onSelectCoverImage()
              }}
              className="btn-secondary border-indigo-400/60 bg-indigo-500/20 text-indigo-200 hover:bg-indigo-500/30"
            >
              选择图片
            </button>
          </div>

          {event.coverImagePath ? (
            <div className="space-y-2">
              <p className="break-all text-xs text-slate-400">{event.coverImagePath}</p>
              {coverPreviewSrc ? (
                <img
                  src={coverPreviewSrc}
                  alt="封面图预览"
                  className="max-h-48 w-full rounded-md border border-slate-700 object-cover"
                />
              ) : (
                <div className="space-y-2">
                  <p className="text-xs text-amber-300">
                    {coverPreviewMessage ?? '图片暂不可预览（路径不可访问或格式不支持）。'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      void onSelectCoverImage()
                    }}
                    className="rounded-md border border-amber-400/60 bg-amber-500/20 px-2 py-1 text-xs text-amber-200 hover:bg-amber-500/30"
                  >
                    重新选择图片
                  </button>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500">尚未选择封面图。</p>
          )}
        </div>
      </div>
    </section>
  )
}

export default EventEditorPanel
