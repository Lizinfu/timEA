import { useEffect, useRef } from 'react'

interface RichTextEditorProps {
  value: string
  onChange: (html: string) => void
  placeholder?: string
}

function RichTextEditor(props: RichTextEditorProps): React.JSX.Element {
  const { value, onChange, placeholder } = props
  const editorRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!editorRef.current) return
    if (editorRef.current.innerHTML !== value) {
      editorRef.current.innerHTML = value || ''
    }
  }, [value])

  const emitChange = (): void => {
    const html = editorRef.current?.innerHTML ?? ''
    onChange(html)
  }

  const runCommand = (command: string, commandValue?: string): void => {
    if (!editorRef.current) return
    editorRef.current.focus()
    document.execCommand(command, false, commandValue)
    emitChange()
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2 rounded-md border border-slate-700 bg-slate-900/80 p-2">
        <button
          type="button"
          onClick={() => runCommand('bold')}
          className="rounded border border-slate-600 px-2 py-1 text-xs text-slate-200 hover:bg-slate-700"
        >
          加粗
        </button>
        <button
          type="button"
          onClick={() => runCommand('italic')}
          className="rounded border border-slate-600 px-2 py-1 text-xs text-slate-200 hover:bg-slate-700"
        >
          斜体
        </button>
        <button
          type="button"
          onClick={() => runCommand('insertUnorderedList')}
          className="rounded border border-slate-600 px-2 py-1 text-xs text-slate-200 hover:bg-slate-700"
        >
          无序列表
        </button>
        <button
          type="button"
          onClick={() => runCommand('insertOrderedList')}
          className="rounded border border-slate-600 px-2 py-1 text-xs text-slate-200 hover:bg-slate-700"
        >
          有序列表
        </button>
        <button
          type="button"
          onClick={() => runCommand('formatBlock', 'h2')}
          className="rounded border border-slate-600 px-2 py-1 text-xs text-slate-200 hover:bg-slate-700"
        >
          二级标题
        </button>
        <button
          type="button"
          onClick={() => runCommand('formatBlock', 'p')}
          className="rounded border border-slate-600 px-2 py-1 text-xs text-slate-200 hover:bg-slate-700"
        >
          正文
        </button>
      </div>

      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onInput={emitChange}
        className="min-h-[220px] w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-400"
        data-placeholder={placeholder}
      />
    </div>
  )
}

export default RichTextEditor
