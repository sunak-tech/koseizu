import type { Arrow, FileData, Item, Point, Rect, Snapshot, Tool, View } from '@shared/schema'
import { Drawing, recolor, shiftLabel } from './drawing'
import {
  clamp,
  center,
  inside,
  minus,
  overlaps,
  pad,
  plus,
  point,
  resizeFrame,
  round,
  span,
  union,
} from './geometry'
import { MAX_FILE } from './svg'
import { nameFor, saveFile, svgFile, toPNG } from './files'
import { generate, readManifests, pastedSource } from './generator'

type Menu = 'files' | 'save' | 'icons' | 'change' | 'color' | 'arrows' | 'zoom' | 'size' | null
type Modal = 'help' | 'replace' | 'source' | 'rename' | 'png' | 'generate' | null
export type Drag = {
  pointer: number
  start: Point
  screen: Point
  last: Point
  moved: boolean
  kind: 'pan' | 'move' | 'resize' | 'bend' | 'link' | 'marquee' | 'frame' | 'label'
  target?: string
  handle?: string
  box?: Rect
  ids?: string[]
  snapshot?: Snapshot
  offset?: Point
  initial?: number
}
type Pinch = { distance: number; world: Point; zoom: number }
type Clipboard = { svg: string; ids: string[]; count: number }
type Edit = { id: string; detail: boolean; fresh: boolean }
type Notice = { message: string; error: boolean }
const historyLimit = 60
function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}
function restrictHistory(h: Snapshot[]) {
  let size = 0
  for (let i = h.length - 1; i >= 0; i--) {
    size += h[i].svg.length
    if (h.length - i > historyLimit || (size > 12582912 && i < h.length - 1)) {
      h.splice(0, i + 1)
      break
    }
  }
}

// Interaction state lives for this tab only. A history entry stores one SVG
// transaction (not one pointer event), making undo independent of zoom.
export class Studio {
  doc: Drawing
  file: FileData
  saved: string
  original: string
  dirty = false
  past: Snapshot[] = []
  future: Snapshot[] = []
  selection: string[] = []
  menu: Menu = null
  modal: Modal = null
  edit: Edit | null = null
  finishEdit?: () => void
  notice: Notice | null = null
  pending: { file: FileData; drawing: Drawing; warnings: string[] } | null = null
  manifestError = ''
  task?: AbortController
  imageURL = ''
  tool: Tool = 'select'
  keyIcon = 'server'
  source = ''
  target = ''
  cursor: Point | null = null
  space = false
  drag?: Drag
  guides: { x?: number; y?: number } = {}
  clipboard: Clipboard | null = null
  view: View = { x: 0, y: 0, z: 1 }
  width = 0
  height = 0
  fitted = true
  input: HTMLInputElement | null = null
  stage: HTMLElement | null = null
  draggingFile = false
  touches = new Map<number, Point>()
  pinch: Pinch | null = null
  private lastClick?: { id: string; at: number; where: Point }
  private noticeTimer?: number
  private serial = 0
  private listeners = new Set<() => void>()
  constructor(file: FileData) {
    this.doc = new Drawing(file.svg)
    this.file = file
    this.original = this.saved = this.doc.serialize()
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  version = () => this.serial
  draw = () => {
    this.serial++
    this.listeners.forEach((f) => f())
  }
  get chosen() {
    return this.doc.selected(this.selection)
  }
  get single() {
    return this.selection.length === 1 ? this.doc.get(this.selection[0]) : undefined
  }
  get small() {
    return this.width <= 740
  }
  get activeDrag() {
    return this.drag?.moved && this.drag.kind !== 'pan'
  }
  get marquee() {
    return this.drag && ['frame', 'marquee'].includes(this.drag.kind) ? this.drag.box : undefined
  }
  get snapshot(): Snapshot {
    return { svg: this.doc.serialize(), selection: this.selection.slice() }
  }
  get output() {
    const value = this.doc.serialize()
    // This also preserves the original XML whitespace for an untouched file.
    return value === this.original ? this.file.svg : value + '\n'
  }
  closeMenu() {
    this.menu = null
    this.draw()
  }
  toggle(menu: Menu) {
    this.menu = this.menu === menu ? null : menu
    this.draw()
  }
  show(modal: Modal) {
    this.menu = null
    if (this.modal === 'generate' && modal !== 'generate') {
      this.task?.abort()
      this.task = undefined
      this.manifestError = ''
    }
    if (this.modal === 'png' && this.imageURL) {
      URL.revokeObjectURL(this.imageURL)
      this.imageURL = ''
    }
    this.modal = modal
    if (modal !== 'replace') this.pending = null
    this.draw()
  }
  tell(message: string, error = false) {
    window.clearTimeout(this.noticeTimer)
    this.notice = message ? { message, error } : null
    if (!error && message)
      this.noticeTimer = window.setTimeout(() => {
        this.notice = null
        this.draw()
      }, 2700)
    this.draw()
  }
  open(file: FileData, warnings: string[] = []) {
    this.menu = null
    this.finishEdit?.()
    try {
      const drawing = new Drawing(file.svg)
      this.pending = { file: { ...file, name: nameFor(file.name) }, drawing, warnings }
      if (this.dirty) this.show('replace')
      else this.replace()
    } catch (e) {
      const message = e instanceof Error ? e.message : 'SVG を読み込めませんでした。'
      if (this.modal === 'generate') {
        this.manifestError = message
        this.draw()
      } else this.tell(message, true)
    }
  }
  async generateFrom(input: File[] | string) {
    if (this.task) return
    this.finishEdit?.()
    this.manifestError = ''
    const task = new AbortController()
    this.task = task
    this.show('generate')
    try {
      const sources = typeof input === 'string' ? [pastedSource(input.trim())] : await readManifests(input)
      const result = await generate(sources, task.signal)
      if (task.signal.aborted) return
      const name = sources.length === 1 ? sources[0].name.replace(/\.[^.]+$/, '') + '.svg' : 'koseizu.svg'
      this.open({ name, svg: result.svg }, result.warnings)
    } catch (e) {
      if (!task.signal.aborted)
        this.manifestError = e instanceof Error ? e.message : 'ファイルを読み込めませんでした。'
    } finally {
      if (this.task === task) {
        this.task = undefined
        this.draw()
      }
    }
  }
  async importFiles(files: File[]) {
    if (!files.length) return
    if (files.length === 1 && (/\.svg$/i.test(files[0].name) || files[0].type === 'image/svg+xml')) {
      if (this.modal === 'generate') this.show(null)
      return this.read(files[0])
    }
    return this.generateFrom(files)
  }
  async read(file?: File) {
    if (!file) return
    if (file.size > MAX_FILE) return this.tell('4 MB 以内の SVG を選んでください。', true)
    try {
      this.open({ name: file.name, svg: await file.text() })
    } catch {
      this.tell('ファイルを読み込めませんでした。SVG を選び直してください。', true)
    }
  }
  replace() {
    if (!this.pending) return
    const { file, drawing, warnings } = this.pending
    this.file = file
    this.doc = drawing
    this.original = this.saved = drawing.serialize()
    this.past = []
    this.future = []
    this.selection = []
    this.modal = this.pending = this.notice = null
    this.dirty = false
    this.resetTool()
    this.fit()
    if (warnings.length) {
      this.tell(
        '生成時の注意：' +
          warnings.slice(0, 2).join(' / ').slice(0, 220) +
          (warnings.length > 2 ? ' ほか' + (warnings.length - 2) + '件' : ''),
        true,
      )
    }
  }
  name(value: string) {
    this.file = { ...this.file, name: nameFor(value) }
    this.show(null)
  }
  save() {
    this.finishEdit?.()
    this.menu = null
    try {
      saveFile(svgFile(this.output), this.file.name)
      this.saved = this.doc.serialize()
      this.dirty = false
      this.tell('SVG のダウンロードを開始しました')
    } catch {
      this.show('source')
    }
  }
  async png() {
    this.menu = null
    this.draw()
    try {
      const png = await toPNG(this.output, this.doc.page)
      this.imageURL = URL.createObjectURL(png)
      this.show('png')
    } catch {
      this.tell('ここでは PNG を作成できません。ローカルのエディタでお試しください。', true)
    }
  }
  async copySource() {
    this.menu = null
    try {
      await navigator.clipboard.writeText(this.output)
      this.tell('SVG コードをコピーしました')
    } catch {
      this.show('source')
    }
  }
  restore(s: Snapshot) {
    this.doc = new Drawing(s.svg)
    this.selection = s.selection.filter((id) => this.doc.get(id))
    this.dirty = s.svg !== this.saved
    this.resetTool()
    this.draw()
  }
  commit(before: Snapshot, expand = true) {
    if (expand) this.doc.fitPaper()
    const after = this.doc.serialize()
    if (after !== before.svg) {
      this.past.push(before)
      restrictHistory(this.past)
      this.future = []
      this.dirty = after !== this.saved
    }
    this.draw()
  }
  act(fn: () => void) {
    const s = this.snapshot
    this.menu = null
    fn()
    this.commit(s)
  }
  undo(forward = false) {
    const from = forward ? this.future : this.past
    const to = forward ? this.past : this.future
    const entry = from.pop()
    if (!entry) return
    to.push(this.snapshot)
    restrictHistory(to)
    this.restore(entry)
  }
  resetTool() {
    this.tool = 'select'
    this.edit = null
    this.source = this.target = ''
    this.cursor = null
    this.menu = null
    this.drag = undefined
    this.guides = {}
    this.lastClick = undefined
  }
  choose(tool: Tool, key = '') {
    const previous = this.single
    this.resetTool()
    if (tool === 'link' && previous?.kind === 'node') this.source = previous.id
    if (tool !== 'select') this.selection = []
    if (key) this.keyIcon = key
    this.tool = tool
    this.notice = null
    this.stage?.focus({ preventScroll: true })
    this.draw()
  }
  select(ids: string[]) {
    this.selection = [...new Set(ids)]
    this.menu = null
    this.draw()
  }
  startEdit(item: Item, detail = false, fresh = false) {
    this.resetTool()
    this.selection = [item.id]
    this.edit = { id: item.id, detail, fresh }
    this.draw()
  }
  applyEdit(name: string, detail: string) {
    if (!this.edit) return
    const i = this.doc.get(this.edit.id)
    const fresh = this.edit.fresh
    this.edit = null
    if (
      !i ||
      (!name.trim() && i.kind !== 'edge') ||
      (i.name === name.trim() &&
        (i.kind !== 'node' || i.detail === detail.trim()) &&
        !(i.kind === 'edge' && i.name && !i.tag))
    ) {
      this.draw()
      return
    }
    if (fresh) {
      this.doc.rename(i, name, detail)
      this.doc.fitPaper()
      this.dirty = this.doc.serialize() !== this.saved
      this.draw()
    } else this.act(() => this.doc.rename(i, name, detail))
  }
  cancel() {
    if (this.modal) return this.show(null)
    if (this.menu) return this.closeMenu()
    if (this.edit) {
      const added = this.edit.fresh
      this.edit = null
      if (added) {
        this.undo()
        this.future = []
      }
    } else if (this.drag?.snapshot) {
      this.restore(this.drag.snapshot)
    } else if (this.notice) {
      this.notice = null
    } else if (this.tool === 'select' && !this.drag) this.selection = []
    this.resetTool()
    this.draw()
  }
  copy() {
    if (!this.chosen.some((i) => i.kind !== 'edge')) return
    this.clipboard = { svg: this.doc.serialize(), ids: this.selection.slice(), count: 0 }
    this.tell('選択した要素をコピーしました')
  }
  paste() {
    const cp = this.clipboard
    if (!cp) return
    this.resetTool()
    this.act(() => {
      const n = ++cp.count
      this.selection = this.doc.paste(new Drawing(cp.svg), cp.ids, point(36 * n, 36 * n))
    })
  }
  duplicate() {
    if (!this.chosen.some((i) => i.kind !== 'edge')) return
    this.act(() => {
      this.selection = this.doc.paste(this.doc, this.selection, point(36, 36))
    })
  }
  delete() {
    if (!this.selection.length) return
    this.act(() => {
      this.doc.remove(this.selection)
      this.selection = []
      this.resetTool()
    })
  }
  paint(color: string) {
    this.act(() => this.chosen.forEach((i) => recolor(i, color)))
  }
  style(arrow: Arrow, reverse = false) {
    const e = this.single
    if (e?.kind === 'edge') this.act(() => this.doc.styleWire(e, arrow, reverse))
  }
  symbol(key: string, size?: number) {
    const n = this.single
    if (n?.kind === 'node') this.act(() => this.doc.setSymbol(n, key, size))
  }
  enclose() {
    const boxes = this.chosen.filter((i) => i.kind !== 'edge').map((i) => i.box)
    if (!boxes.length) return
    const r = pad(union(boxes), 28)
    this.addFrame({
      ...r,
      y: Math.round(r.y - 32),
      x: Math.floor(r.x),
      w: Math.ceil(r.w),
      h: Math.ceil(r.h + 32),
    })
  }
  align(axis: 'x' | 'y') {
    const shapes = this.chosen.filter((i) => i.kind !== 'edge' && i.kind !== 'frame')
    if (shapes.length < 2) return
    this.act(() => {
      const anchor = Math.round(
        shapes.reduce((sum, i) => sum + (i.kind === 'node' ? i : center(i.box))[axis], 0) / shapes.length,
      )
      for (const i of shapes) {
        const delta = point(0, 0)
        delta[axis] = Math.round(anchor - (i.kind === 'node' ? i : center(i.box))[axis])
        this.doc.move([i.id], delta)
      }
    })
  }
  trim() {
    this.act(() => this.doc.fitPaper(true))
    this.fit()
  }
  resize(width: number, height: number) {
    if (width === this.width && height === this.height) return
    const dx = width - this.width,
      dy = height - this.height
    this.width = width
    this.height = height
    if (this.fitted && !this.edit) this.fit()
    else {
      this.view.x += dx / 2
      this.view.y += dy / 2
      this.draw()
    }
  }
  fit() {
    const { width: w, height: h, small } = this
    const r = this.doc.page
    const upper = small ? 74 : 76,
      lower = small ? 142 : 86
    const availH = Math.max(h * 0.42, h - upper - lower)
    const availW = Math.max(w * 0.45, w - (small ? 24 : 192))
    const z = Math.max(0.001, Math.min(1.45, availH / r.h, availW / r.w))
    this.view = {
      x: Math.round((w - r.w * z) / 2 - r.x * z),
      y: Math.round((h - r.h * z) / 2 - r.y * z - (small ? 27 : 2)),
      z,
    }
    this.fitted = true
    this.menu = null
    this.draw()
  }
  screen(client: Point) {
    const box = this.stage!.getBoundingClientRect()
    return point(client.x - box.left, client.y - box.top)
  }
  world(screen: Point) {
    const { x, y, z } = this.view
    return point((screen.x - x) / z, (screen.y - y) / z)
  }
  project(p: Point) {
    const { x, y, z } = this.view
    return point(p.x * z + x, p.y * z + y)
  }
  zoom(z: number, p = point(this.width / 2, this.height / 2), anchor = this.world(p)) {
    const v = clamp(z, Math.min(0.06, this.view.z), 5)
    const origin = point(p.x - anchor.x * v, p.y - anchor.y * v)
    this.view = { ...(v === 1 ? round(origin) : origin), z: v }
    this.fitted = false
    this.menu = null
    this.draw()
  }
  pan(d: Point) {
    this.fitted = false
    this.view = { ...this.view, ...plus(this.view, d) }
    this.draw()
  }
  nearNode(p: Point) {
    return this.doc.nodes.reverse().find((n) => inside(p, pad(n.box, 4 / this.view.z)))
  }
  addAt(p: Point) {
    const { tool, keyIcon } = this
    p = round(p)
    this.resetTool()
    this.act(() => {
      if (tool === 'node') {
        const n = this.doc.addNode(p, keyIcon)
        this.startEdit(n, false, true)
      } else if (tool === 'note' || tool === 'text') {
        const origin = tool === 'note' ? point(p.x - 96, p.y - 60) : point(p.x, p.y - 16)
        this.startEdit(this.doc.addMemo(tool, origin), false, true)
      }
    })
  }
  addFrame(box: Rect) {
    this.resetTool()
    this.act(() => this.startEdit(this.doc.addFrame(box), false, true))
  }
  linkTo(id: string) {
    if (!id || this.source === id) return
    const from = this.source
    this.resetTool()
    this.act(() => {
      const e = this.doc.connect(from, id)
      if (e) this.selection = [e.id]
    })
  }
  private snap(d: Point, drag: Drag, free: boolean) {
    this.guides = {}
    const lead = drag.target && this.doc.get(drag.target)
    if (!lead || lead.kind !== 'node' || free) return d
    const current = minus(lead, drag.offset!)
    const threshold = 5 / this.view.z
    for (const axis of ['x', 'y'] as const) {
      let nearest = threshold
      const next = current[axis] + d[axis]
      for (const n of this.doc.nodes) {
        if (drag.ids?.includes(n.id)) continue
        const delta = Math.abs(n[axis] - next)
        if (delta < nearest) {
          nearest = delta
          d[axis] = n[axis] - current[axis]
          this.guides[axis] = n[axis]
        }
      }
    }
    return d
  }
  pointerDown(ev: PointerEvent) {
    if (ev.button !== 0 && ev.button !== 1) return
    const screen = this.screen(point(ev.clientX, ev.clientY))
    const p = this.world(screen)
    if (ev.pointerType === 'touch') {
      this.touches.set(ev.pointerId, screen)
      if (this.touches.size === 2) {
        if (this.drag?.snapshot && this.drag.moved) this.restore(this.drag.snapshot)
        this.drag = undefined
        const [a, b] = [...this.touches.values()]
        this.pinch = {
          distance: Math.max(1, distance(a, b)),
          zoom: this.view.z,
          world: this.world(center(span(a, b))),
        }
        this.draw()
        return
      }
      if (this.touches.size > 2) return
    }
    if (this.drag || this.pinch) return
    if (this.menu) {
      this.closeMenu()
      return
    }
    this.notice = null
    const target = ev.target as Element
    const id = target.closest('[data-part]')?.getAttribute('data-part') ?? ''
    const handle = target.closest('[data-handle]')?.getAttribute('data-handle') ?? ''
    const item = this.doc.get(id)
    const base = { pointer: ev.pointerId, start: p, screen, last: screen, moved: false, target: id }
    const multi = ev.shiftKey || ev.metaKey || ev.ctrlKey
    if (this.space || this.tool === 'hand' || ev.button === 1) {
      this.drag = { ...base, kind: 'pan' }
    } else if (this.tool === 'link' || handle === 'link') {
      const node = item?.kind === 'node' ? item : this.nearNode(p)
      if (!node && !this.source) return this.tell('はじめに接続元のアイコンを選択してください')
      if (handle === 'link' || !this.source) this.source = node!.id
      this.selection = []
      this.tool = 'link'
      this.cursor = p
      this.drag = { ...base, kind: 'link' }
    } else if (this.tool === 'node' || this.tool === 'note' || this.tool === 'text') {
      this.addAt(p)
      return
    } else if (this.tool === 'frame') {
      this.drag = { ...base, kind: 'frame', box: span(round(p), round(p)) }
    } else if (item) {
      if (handle && handle.startsWith('size-') && (item.kind === 'frame' || item.kind === 'node')) {
        this.drag = {
          ...base,
          kind: 'resize',
          snapshot: this.snapshot,
          box: { ...item.box },
          handle: handle.slice(5),
          initial: item.kind === 'node' ? item.size : 0,
        }
      } else if (item.kind === 'edge' && handle.startsWith('bend-')) {
        this.drag = { ...base, kind: 'bend', snapshot: this.snapshot, handle: handle.slice(5) }
      } else if (multi && this.selection.includes(id)) {
        this.select(this.selection.filter((v) => v !== id))
        return
      } else {
        if (multi) this.selection = [...this.selection, id]
        else if (!this.selection.includes(id)) this.selection = [id]
        const ids = this.doc.expand(this.selection)
        const kind = item.kind === 'edge' && this.selection.length === 1 ? 'label' : 'move'
        this.drag = { ...base, ids, kind, snapshot: this.snapshot, offset: point(0, 0) }
      }
    } else {
      if (!multi) this.selection = []
      if (ev.pointerType === 'touch') this.drag = { ...base, kind: 'pan' }
      else this.drag = { ...base, kind: 'marquee', ids: this.selection.slice(), box: span(p, p) }
    }
    this.draw()
  }
  pointerMove(ev: PointerEvent) {
    const screen = this.screen(point(ev.clientX, ev.clientY))
    const p = this.world(screen)
    if (this.touches.has(ev.pointerId)) this.touches.set(ev.pointerId, screen)
    if (this.pinch) {
      const [a, b] = [...this.touches.values()]
      if (b)
        this.zoom(
          (this.pinch.zoom * distance(a, b)) / this.pinch.distance,
          center(span(a, b)),
          this.pinch.world,
        )
      return
    }
    const drag = this.drag
    if (this.tool === 'link') {
      this.cursor = p
      this.target = this.nearNode(p)?.id ?? ''
      if (!drag) this.draw()
    }
    if (!drag || drag.pointer !== ev.pointerId) return
    if (!drag.moved && distance(drag.screen, screen) < 3) return
    drag.moved = true
    const delta = round(minus(p, drag.start))
    const item = drag.target && this.doc.get(drag.target)
    switch (drag.kind) {
      case 'pan':
        this.pan(minus(screen, drag.last))
        break
      case 'marquee':
      case 'frame': {
        drag.box = span(round(drag.start), round(p))
        if (drag.kind === 'marquee') {
          const hits = this.doc.shapes
            .filter((i) =>
              i.kind === 'frame'
                ? inside(i.box, drag.box!) && inside(point(i.box.x + i.box.w, i.box.y + i.box.h), drag.box!)
                : overlaps(i.box, drag.box!),
            )
            .map((i) => i.id)
          this.selection = [...new Set([...drag.ids!, ...hits])]
        }
        break
      }
      case 'move': {
        const d = this.snap(delta, drag, ev.altKey)
        this.doc.move(drag.ids!, minus(d, drag.offset!))
        drag.offset = d
        break
      }
      case 'resize':
        if (item && item.kind === 'frame') this.doc.resize(item, resizeFrame(drag.box!, drag.handle!, delta))
        if (item && item.kind === 'node') {
          const x = delta.x * (drag.handle!.includes('w') ? -1 : 1),
            y = delta.y * (drag.handle!.includes('n') ? -1 : 1)
          this.doc.setSymbol(item, item.icon, drag.initial! + 2 * (Math.abs(x) > Math.abs(y) ? x : y))
        }
        break
      case 'label':
        if (item && item.kind === 'edge' && item.tag) {
          shiftLabel(item, plus(item.tag, minus(delta, drag.offset!)), true)
          drag.offset = delta
        }
        break
      case 'bend':
        if (item && item.kind === 'edge') {
          const index = Number(drag.handle)
          const a = item.points[index],
            b = item.points[index + 1]
          this.doc.bend(item, index, Math.round(a.x === b.x ? p.x : p.y))
        }
        break
    }
    drag.last = screen
    this.draw()
  }
  pointerUp(ev: PointerEvent, cancelled = false) {
    this.touches.delete(ev.pointerId)
    if (this.pinch && this.touches.size < 2) this.pinch = null
    const d = this.drag
    if (!d || ev.pointerId !== d.pointer) return
    this.drag = undefined
    this.guides = {}
    if (cancelled) {
      if (d.snapshot && d.moved) this.restore(d.snapshot)
      else this.resetTool()
      this.draw()
      return
    }
    const screen = this.screen(point(ev.clientX, ev.clientY))
    const p = this.world(screen)
    if (d.kind === 'link') {
      const n = this.nearNode(p)
      if (n && n.id !== this.source) return this.linkTo(n.id)
      if (!n && !d.moved) this.resetTool()
    } else if (d.kind === 'frame') {
      const r = d.box!
      return this.addFrame(
        r.w < 100 || r.h < 76 ? { x: Math.round(p.x - 140), y: Math.round(p.y - 90), w: 280, h: 180 } : r,
      )
    } else if (d.snapshot && d.moved) {
      this.commit(d.snapshot)
      this.lastClick = undefined
    } else if (d.target && !d.moved && (d.kind === 'move' || d.kind === 'label')) {
      const now = performance.now()
      if (
        this.lastClick &&
        this.lastClick.id === d.target &&
        now - this.lastClick.at < 420 &&
        distance(screen, this.lastClick.where) < 9
      ) {
        const target = this.doc.get(d.target)!
        this.startEdit(target, target.kind === 'node' && p.y > target.y + target.size / 2 + 32)
      } else this.lastClick = { id: d.target, at: now, where: screen }
    } else this.lastClick = undefined
    this.draw()
  }
}
