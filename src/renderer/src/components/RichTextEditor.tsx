import { useEffect } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Link from '@tiptap/extension-link'
import Placeholder from '@tiptap/extension-placeholder'
import Image from '@tiptap/extension-image'
import { Table } from '@tiptap/extension-table'
import TableRow from '@tiptap/extension-table-row'
import TableCell from '@tiptap/extension-table-cell'
import TableHeader from '@tiptap/extension-table-header'

interface InlineImagePayload {
  src: string
  localPath?: string
}

interface RichTextEditorProps {
  value: string
  onChange: (html: string) => void
  placeholder?: string
  onRequestInsertImage?: () => Promise<InlineImagePayload | null>
}

function RichTextEditor(props: RichTextEditorProps): React.JSX.Element {
  const { value, onChange, placeholder, onRequestInsertImage } = props
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: {
          levels: [2]
        }
      }),
      Link.configure({
        openOnClick: false,
        autolink: true,
        linkOnPaste: true
      }),
      Placeholder.configure({
        placeholder: placeholder || '请在这里填写详细内容...'
      }),
      Image.configure({
        allowBase64: true
      }),
      Table.configure({
        resizable: true
      }),
      TableRow,
      TableHeader,
      TableCell
    ],
    content: value || '<p></p>',
    editorProps: {
      attributes: {
        class:
          'tiptap-content min-h-[220px] w-full rounded-md border border-[#DED8CD] bg-[#FFFEFB] px-3 py-2 text-[#2C2E33] focus:outline-none focus:ring-2 focus:ring-[#A5B4CD]/35'
      }
    },
    onUpdate: ({ editor }) => {
      onChange(editor.getHTML())
    }
  })

  useEffect(() => {
    if (!editor) return
    const incoming = value || '<p></p>'
    if (editor.getHTML() !== incoming) {
      editor.commands.setContent(incoming, { emitUpdate: false })
    }
  }, [editor, value])

  const runIfReady = (command: () => void): void => {
    if (!editor) return
    command()
  }

  const applyLink = (): void => {
    if (!editor) return
    const previousUrl = editor.getAttributes('link').href as string | undefined
    const nextUrl = window.prompt('请输入链接地址（留空将移除链接）：', previousUrl ?? 'https://')
    if (nextUrl === null) return

    const trimmed = nextUrl.trim()
    if (!trimmed) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run()
      return
    }

    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
    editor.chain().focus().extendMarkRange('link').setLink({ href: normalized }).run()
  }

  const toolbarButtonClass = (active?: boolean): string =>
    `rounded border px-2 py-1 text-xs transition ${
      active
        ? 'border-[#A5B4CD] bg-[#EDF1F8] text-[#44506A]'
        : 'border-[#DED8CD] bg-[#FAF8F3] text-[#5F6470] hover:bg-white'
    } disabled:cursor-not-allowed disabled:opacity-50`

  const groupTitleClass = 'text-[10px] font-semibold uppercase tracking-[0.08em] text-[#8B8D98]'

  const clearFormatting = (): void => {
    if (!editor) return
    editor.chain().focus().unsetAllMarks().clearNodes().run()
  }

  const insertInlineImage = async (): Promise<void> => {
    if (!editor || !onRequestInsertImage) return
    const payload = await onRequestInsertImage()
    if (!payload?.src) return

    editor
      .chain()
      .focus()
      .setImage({
        src: payload.src,
        alt: '正文内嵌图片',
        ...(payload.localPath ? { 'data-local-path': payload.localPath } : {})
      })
      .run()
  }

  return (
    <div className="space-y-2">
      <div className="rounded-lg border border-[#E4DED2] bg-[#FFFEFB]/90 p-2">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className={groupTitleClass}>文本</span>
            <button
              type="button"
              onClick={() => runIfReady(() => editor.chain().focus().toggleBold().run())}
              disabled={!editor?.can().chain().focus().toggleBold().run()}
              className={toolbarButtonClass(editor?.isActive('bold'))}
            >
              加粗
            </button>
            <button
              type="button"
              onClick={() => runIfReady(() => editor.chain().focus().toggleItalic().run())}
              disabled={!editor?.can().chain().focus().toggleItalic().run()}
              className={toolbarButtonClass(editor?.isActive('italic'))}
            >
              斜体
            </button>
            <button
              type="button"
              onClick={() =>
                runIfReady(() => editor.chain().focus().toggleHeading({ level: 2 }).run())
              }
              disabled={!editor?.can().chain().focus().toggleHeading({ level: 2 }).run()}
              className={toolbarButtonClass(editor?.isActive('heading', { level: 2 }))}
            >
              二级标题
            </button>
            <button
              type="button"
              onClick={() => runIfReady(() => editor.chain().focus().setParagraph().run())}
              disabled={!editor?.can().chain().focus().setParagraph().run()}
              className={toolbarButtonClass(editor?.isActive('paragraph'))}
            >
              正文
            </button>
            <button
              type="button"
              onClick={applyLink}
              title="Ctrl/Cmd + K"
              className={toolbarButtonClass(editor?.isActive('link'))}
            >
              链接
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className={groupTitleClass}>结构</span>
            <button
              type="button"
              onClick={() => runIfReady(() => editor.chain().focus().toggleBulletList().run())}
              disabled={!editor?.can().chain().focus().toggleBulletList().run()}
              className={toolbarButtonClass(editor?.isActive('bulletList'))}
            >
              无序列表
            </button>
            <button
              type="button"
              onClick={() => runIfReady(() => editor.chain().focus().toggleOrderedList().run())}
              disabled={!editor?.can().chain().focus().toggleOrderedList().run()}
              className={toolbarButtonClass(editor?.isActive('orderedList'))}
            >
              有序列表
            </button>
            <button
              type="button"
              onClick={() => runIfReady(() => editor.chain().focus().toggleBlockquote().run())}
              disabled={!editor?.can().chain().focus().toggleBlockquote().run()}
              className={toolbarButtonClass(editor?.isActive('blockquote'))}
            >
              引用
            </button>
            <button
              type="button"
              onClick={() => runIfReady(() => editor.chain().focus().toggleCodeBlock().run())}
              disabled={!editor?.can().chain().focus().toggleCodeBlock().run()}
              className={toolbarButtonClass(editor?.isActive('codeBlock'))}
            >
              代码块
            </button>
            <button
              type="button"
              onClick={() => runIfReady(() => editor.chain().focus().setHorizontalRule().run())}
              disabled={!editor?.can().chain().focus().setHorizontalRule().run()}
              className={toolbarButtonClass(false)}
            >
              分割线
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className={groupTitleClass}>媒体/表格</span>
            <button
              type="button"
              onClick={() => {
                void insertInlineImage()
              }}
              className={toolbarButtonClass(false)}
            >
              正文插图
            </button>
            <button
              type="button"
              onClick={() =>
                runIfReady(() =>
                  editor
                    .chain()
                    .focus()
                    .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                    .run()
                )
              }
              className={toolbarButtonClass(false)}
            >
              插入表格
            </button>
            <button
              type="button"
              onClick={() => runIfReady(() => editor.chain().focus().addColumnBefore().run())}
              disabled={!editor?.can().chain().focus().addColumnBefore().run()}
              className={toolbarButtonClass(false)}
            >
              左加列
            </button>
            <button
              type="button"
              onClick={() => runIfReady(() => editor.chain().focus().addColumnAfter().run())}
              disabled={!editor?.can().chain().focus().addColumnAfter().run()}
              className={toolbarButtonClass(false)}
            >
              右加列
            </button>
            <button
              type="button"
              onClick={() => runIfReady(() => editor.chain().focus().deleteColumn().run())}
              disabled={!editor?.can().chain().focus().deleteColumn().run()}
              className={toolbarButtonClass(false)}
            >
              删列
            </button>
            <button
              type="button"
              onClick={() => runIfReady(() => editor.chain().focus().addRowBefore().run())}
              disabled={!editor?.can().chain().focus().addRowBefore().run()}
              className={toolbarButtonClass(false)}
            >
              上加行
            </button>
            <button
              type="button"
              onClick={() => runIfReady(() => editor.chain().focus().addRowAfter().run())}
              disabled={!editor?.can().chain().focus().addRowAfter().run()}
              className={toolbarButtonClass(false)}
            >
              下加行
            </button>
            <button
              type="button"
              onClick={() => runIfReady(() => editor.chain().focus().deleteRow().run())}
              disabled={!editor?.can().chain().focus().deleteRow().run()}
              className={toolbarButtonClass(false)}
            >
              删行
            </button>
            <button
              type="button"
              onClick={() => runIfReady(() => editor.chain().focus().toggleHeaderRow().run())}
              disabled={!editor?.can().chain().focus().toggleHeaderRow().run()}
              className={toolbarButtonClass(false)}
            >
              表头切换
            </button>
            <button
              type="button"
              onClick={() => runIfReady(() => editor.chain().focus().deleteTable().run())}
              disabled={!editor?.can().chain().focus().deleteTable().run()}
              className={toolbarButtonClass(false)}
            >
              删除表格
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className={groupTitleClass}>编辑</span>
            <button
              type="button"
              onClick={() => runIfReady(() => editor.chain().focus().undo().run())}
              disabled={!editor?.can().chain().focus().undo().run()}
              title="Ctrl/Cmd + Z"
              className={toolbarButtonClass(false)}
            >
              撤销
            </button>
            <button
              type="button"
              onClick={() => runIfReady(() => editor.chain().focus().redo().run())}
              disabled={!editor?.can().chain().focus().redo().run()}
              title="Ctrl/Cmd + Shift + Z"
              className={toolbarButtonClass(false)}
            >
              重做
            </button>
            <button type="button" onClick={clearFormatting} className={toolbarButtonClass(false)}>
              清除格式
            </button>
          </div>
        </div>
      </div>

      <EditorContent
        editor={editor}
        data-placeholder={placeholder}
        onKeyDown={(event) => {
          if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
            event.preventDefault()
            applyLink()
          }
        }}
      />

      <p className="text-[11px] text-[#8B8D98]">
        快捷键：Ctrl/Cmd + B 加粗，Ctrl/Cmd + I 斜体，Ctrl/Cmd + K 链接，Ctrl/Cmd + Z 撤销。
      </p>
    </div>
  )
}

export default RichTextEditor
