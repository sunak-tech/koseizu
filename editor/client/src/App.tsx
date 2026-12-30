import { useEffect, useState, useSyncExternalStore } from 'react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Board } from './Board'
import { ContextBar, Header, ToolRail, BottomBar } from './Controls'
import { DropMask, EditBox, Modal } from './Panels'
import { Studio } from './studio'
import { initialFile, samples } from './samples'
import { manifestName } from './generator'
import { point } from './geometry'
import type { Tool } from '@shared/schema'

const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.matches('input, textarea, select') || el.isContentEditable)
function keys(c: Studio, e: KeyboardEvent) {
  if (e.isComposing || c.modal) return
  const mod = e.ctrlKey || e.metaKey
  const key = e.key.toLowerCase()
  const cmd = (fn: () => unknown) => {
    e.preventDefault()
    fn()
  }
  if (key === 'escape') return cmd(() => c.cancel())
  if (mod && key === 's') return cmd(() => c.save())
  if (typing(e.target) || c.edit || c.drag) return
  if (mod) {
    switch (key) {
      case 'o':
        return cmd(() => c.input?.click())
      case 'z':
        return cmd(() => c.undo(e.shiftKey))
      case 'y':
        return cmd(() => c.undo(true))
      case 'a':
        return cmd(() => {
          c.resetTool()
          c.select(c.doc.shapes.map((i) => i.id))
        })
      case 'd':
        return cmd(() => c.duplicate())
      case 'c':
        return cmd(() => c.copy())
    }
    return
  }
  if (e.altKey) return
  const shortcuts: Record<string, Tool> = {
    v: 'select',
    h: 'hand',
    c: 'link',
    t: 'text',
    s: 'note',
    f: 'frame',
  }
  if (shortcuts[key]) return cmd(() => c.choose(shortcuts[key]))
  if (key.startsWith('arrow') && c.selection.length && !c.menu) {
    const step = e.shiftKey ? 10 : 1
    const d = point(
      key === 'arrowleft' ? -step : key === 'arrowright' ? step : 0,
      key === 'arrowup' ? -step : key === 'arrowdown' ? step : 0,
    )
    return cmd(() => c.act(() => c.doc.move(c.doc.expand(c.selection), d)))
  }
  if (e.target instanceof HTMLElement && e.target.closest('button,a') && (key === ' ' || key === 'enter'))
    return
  switch (key) {
    case '?':
      return cmd(() => c.show('help'))
    case 'n':
      return cmd(() => c.toggle('icons'))
    case ' ':
      return cmd(() => {
        c.space = true
        c.draw()
      })
    case '0':
      return cmd(() => c.fit())
    case '1':
      return cmd(() => c.zoom(1))
    case '+':
    case '=':
      return cmd(() => c.zoom(c.view.z * 1.2))
    case '-':
      return cmd(() => c.zoom(c.view.z / 1.2))
    case 'backspace':
    case 'delete':
      return cmd(() => c.delete())
    case 'enter':
      if (c.single) return cmd(() => c.startEdit(c.single!))
  }
}

function useEvents(c: Studio) {
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => keys(c, e)
    const keyup = (e: KeyboardEvent) => {
      if (e.key === ' ') {
        c.space = false
        c.draw()
      }
    }
    const blur = () => {
      c.space = false
      if (c.drag) c.cancel()
      c.pinch = null
      c.touches.clear()
      c.draw()
    }
    const outside = (e: PointerEvent) => {
      const el = e.target as Element
      if (c.edit && !el.closest('[data-edit]')) c.finishEdit?.()
      if (c.menu && !el.closest('[data-pop],.stage')) c.closeMenu()
    }
    const paste = (e: ClipboardEvent) => {
      if (!e.clipboardData || c.modal || c.edit || typing(e.target)) return
      const data = e.clipboardData
      const files = Array.from(data.files).filter(
        (f) => f.type === 'image/svg+xml' || /\.svg$/i.test(f.name) || manifestName(f.name),
      )
      const text = (data.getData('image/svg+xml') || data.getData('text/plain')).trim()
      if (files.length) {
        e.preventDefault()
        void c.importFiles(files)
      } else if (/^(<svg\b|<\?xml\b|<!doctype\s+svg\b)/i.test(text)) {
        e.preventDefault()
        c.open({ svg: text, name: '貼り付けた図.svg' })
      } else if (
        /^(?:services|apiVersion|kind|nodes|groups)\s*:/m.test(text) ||
        (/^\{/.test(text) && /"(?:name|services|apiVersion)"\s*:/.test(text))
      ) {
        e.preventDefault()
        void c.generateFrom(text)
      } else if (c.clipboard) {
        e.preventDefault()
        c.paste()
      }
    }
    const drag = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
      if (!c.draggingFile) {
        c.draggingFile = true
        c.draw()
      }
    }
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) {
        c.draggingFile = false
        c.draw()
      }
    }
    const drop = (e: DragEvent) => {
      e.preventDefault()
      c.draggingFile = false
      c.draw()
      if (!c.modal || c.modal === 'generate') void c.importFiles(Array.from(e.dataTransfer?.files ?? []))
    }
    const unload = (e: BeforeUnloadEvent) => {
      if (c.dirty || c.edit) {
        e.preventDefault()
        e.returnValue = true
      }
    }
    window.addEventListener('keydown', keydown)
    window.addEventListener('keyup', keyup)
    window.addEventListener('blur', blur)
    window.addEventListener('pointerdown', outside, true)
    window.addEventListener('paste', paste)
    window.addEventListener('dragover', drag)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    window.addEventListener('beforeunload', unload)
    return () => {
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('keyup', keyup)
      window.removeEventListener('blur', blur)
      window.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('paste', paste)
      window.removeEventListener('dragover', drag)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
      window.removeEventListener('beforeunload', unload)
    }
  }, [c])
}
export default function App() {
  const [c] = useState(() => {
    try {
      return new Studio(initialFile())
    } catch {
      const editor = new Studio(samples[0])
      editor.notice = { message: '埋め込まれた図を開けませんでした。サンプルを表示しています。', error: true }
      return editor
    }
  })
  useSyncExternalStore(c.subscribe, c.version)
  useEvents(c)
  useEffect(() => {
    document.title = (c.dirty ? '• ' : '') + c.file.name + ' | koseizu'
  }, [c.file.name, c.dirty])
  return (
    <TooltipProvider delayDuration={420} skipDelayDuration={160}>
      <button className="skip" data-testid="skip-to-canvas" onClick={() => c.stage?.focus()}>
        キャンバスへ移動
      </button>
      <Header c={c} />
      <div className="workspace">
        <Board c={c} />
        <ToolRail c={c} />
        <ContextBar c={c} />
        <BottomBar c={c} />
        {c.edit && c.single && <EditBox c={c} i={c.single} key={c.edit.id} />}
        {c.draggingFile && <DropMask />}
      </div>
      {c.modal && <Modal c={c} key={c.modal} />}
    </TooltipProvider>
  )
}
