import type { Item, Tile, Frame, Memo, Point, Rect, Shape, Wire, Arrow } from '@shared/schema'
import {
  point,
  plus,
  minus,
  pathData,
  mean,
  pad,
  inside,
  union,
  contains,
  overlaps,
  segments,
  ports,
  route,
  labelLocation,
  tagBox,
  wireBox,
} from './geometry'
import {
  readSVG,
  attr,
  number,
  set,
  make,
  icon,
  textLine,
  textWidth,
  wrap,
  tx,
  kids,
  child,
  iconNames,
  hasIcon,
  nodeBounds,
  headingBox,
} from './svg'

const xml = new XMLSerializer()
const isNode = (i: Item): i is Tile => i.kind === 'node'
const isEdge = (i: Item): i is Wire => i.kind === 'edge'
const isFrame = (i: Item): i is Frame => i.kind === 'frame'
const isShape = (i: Item): i is Shape => i.kind !== 'edge'
export const edgeTypes: Record<Arrow, string> = {
  '-->': '片方向',
  '<-->': '双方向',
  '-.->': '破線',
  '---': '矢印なし',
}
export const edgeStyle = (arrow: Arrow) => (arrow === '---' ? '#576c7e' : '#17212b')
export const textColor = '#172634'
function setRect(rect: Element, b: Rect) {
  set(rect, { x: b.x, y: b.y, width: b.w, height: b.h })
}
function lineTitle(e: Wire) {
  return [e.from, e.arrow, e.to, e.name].join(' ').trim()
}
function setPosition(i: Shape, dx: number, dy: number) {
  i.box = { ...i.box, x: i.box.x + dx, y: i.box.y + dy }
  if (i.kind === 'frame') {
    const { x, y } = i.box
    setRect(child(i.el, 'rect'), i.box)
    set(child(i.el, 'g'), { transform: tx(x, y) + ' scale(0.404762)' })
    set(child(i.el, 'text'), { x: x + 43, y: y + 23 })
  } else if (i.kind === 'node') {
    i.x += dx
    i.y += dy
    set(i.el, { transform: tx(i.x, i.y) })
  } else {
    set(i.el, { transform: tx(i.box.x, i.box.y) })
  }
}
function lineHead(p: Point, next: Point, color: string) {
  const dir = next.x < p.x ? -12 : 12
  return make('path', { d: `M${p.x} ${p.y} l${dir} -6 v12 Z`, fill: color })
}
function renderLine(e: Wire, ps: Point[], color = attr(child(e.el, 'path'), 'stroke') || edgeStyle(e.arrow)) {
  e.points = ps
  const line = make('path', { d: pathData(ps), fill: 'none', stroke: color, 'stroke-width': 2.6 })
  if (e.arrow === '-.->') set(line, { 'stroke-dasharray': '7 5' })
  e.el.replaceChildren(make('title', {}, lineTitle(e)), line)
  if (e.arrow !== '---') e.el.append(lineHead(ps.at(-1)!, ps.at(-2)!, color))
  if (e.arrow === '<-->') e.el.append(lineHead(ps[0], ps[1], color))
  e.box = wireBox(e)
}
export function shiftLabel(e: Wire, p: Point, pin = false) {
  const t = e.tag
  if (!t) return
  t.x = Math.round(p.x)
  t.y = Math.round(p.y)
  setRect(t.rect, tagBox(t, t.width))
  set(t.text, { x: t.x, y: t.y + 5 })
  if (pin) {
    const offset = minus(t, mean(e.points))
    set(t.rect, { 'data-dx': offset.x, 'data-dy': offset.y })
  }
  e.box = wireBox(e)
}
function offsetFor(e: Wire) {
  if (!e.tag?.rect.hasAttribute('data-dx')) return null
  return point(number(e.tag.rect, 'data-dx'), number(e.tag.rect, 'data-dy'))
}
function setMetadata(edge: Wire) {
  set(edge.el, { 'data-edge': edge.id })
  if (edge.tag) {
    set(edge.tag.rect, { 'data-edge': edge.id })
    set(edge.tag.text, { 'data-edge': edge.id })
  }
}
function memoContent(el: SVGGElement, kind: Memo['kind'], name: string, color: string) {
  const note = kind === 'note',
    size = note ? 17 : 20,
    weight = note ? 500 : 600
  const lines = wrap(name, size, note ? 160 : 440, weight)
  const w = note ? 192 : Math.max(24, ...lines.map((line) => textWidth(line, size, weight)))
  const h = note ? Math.max(120, lines.length * 24 + 31) : lines.length * 26
  el.replaceChildren(make('title', {}, name))
  if (note) el.append(make('rect', { width: w, height: h, rx: 4, fill: color }))
  lines.forEach((line, i) =>
    el.append(
      textLine(
        line,
        note ? 16 : 0,
        note ? 33 + i * 24 : 20 + i * 26,
        size,
        weight,
        note ? '#303442' : color,
        'start',
      ),
    ),
  )
  return { w, h }
}

export function itemColor(i: Item) {
  switch (i.kind) {
    case 'node':
      return attr(child(child(i.el, 'g'), 'rect'), 'fill')
    case 'frame':
      return attr(child(i.el, 'rect'), 'stroke')
    case 'edge':
      return attr(child(i.el, 'path'), 'stroke')
    case 'note':
      return attr(child(i.el, 'rect'), 'fill')
    case 'text':
      return attr(child(i.el, 'text'), 'fill')
  }
}
export function recolor(i: Item, color: string) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return
  switch (i.kind) {
    case 'node': {
      const art = child(i.el, 'g')
      const old = itemColor(i)
      for (const tile of art.querySelectorAll('[fill]'))
        if (attr(tile, 'fill') === old) set(tile, { fill: color })
      break
    }
    case 'edge': {
      kids(i.el, 'path').forEach((p, j) => set(p, j === 0 ? { stroke: color } : { fill: color }))
      break
    }
    case 'frame':
      set(child(i.el, 'rect'), { stroke: color })
      break
    case 'text':
      kids(i.el, 'text').forEach((t) => set(t, { fill: color }))
      break
    case 'note':
      set(child(i.el, 'rect'), { fill: color })
      break
  }
}

export class Drawing {
  readonly data: ReturnType<typeof readSVG>
  private seq = 0
  constructor(source: string) {
    this.data = readSVG(source)
    for (const e of this.edges) setMetadata(e)
  }
  get root() {
    return this.data.svg
  }
  get page() {
    return this.data.page
  }
  get items() {
    return this.data.list
  }
  get shapes() {
    return this.items.filter(isShape)
  }
  get nodes() {
    return this.items.filter(isNode)
  }
  get frames() {
    return this.items.filter(isFrame)
  }
  get edges() {
    return this.items.filter(isEdge)
  }
  get(id: string) {
    return this.items.find((i) => i.id === id)
  }
  selected(ids: string[]) {
    const s = new Set(ids)
    return this.items.filter((i) => s.has(i.id))
  }
  serialize() {
    return xml.serializeToString(this.root)
  }
  private id(prefix: string) {
    let id
    do {
      id = prefix + '_' + ++this.seq
    } while (this.get(id))
    return id
  }
  private insert<T extends Item>(item: T) {
    const l = this.data.layers
    const target =
      item.kind === 'edge'
        ? l.edges
        : item.kind === 'node'
          ? l.nodes
          : item.kind === 'frame'
            ? l.frames
            : l.notes
    if (!target.parentNode) this.root.append(target)
    target.append(item.el)
    this.items.push(item)
    return item
  }
  // Frame membership follows geometry, including for older diagrams with
  // no parent attributes. Freeze this set at the start of a drag.
  expand(ids: string[]) {
    const result = new Set(ids)
    const regions = this.frames.filter((f) => result.has(f.id))
    for (const item of this.shapes) {
      if (regions.some((r) => (item.kind === 'node' ? inside(item, r.box) : contains(r.box, item.box))))
        result.add(item.id)
    }
    return [...result]
  }
  private walls() {
    return this.shapes.map((i) => pad(i.kind === 'frame' ? headingBox(i) : i.box, 4))
  }
  private placeLabel(e: Wire, walls = this.walls(), busy?: Rect[]) {
    if (!e.tag) return
    const offset = offsetFor(e)
    const occupied =
      busy ??
      this.edges.flatMap((other) => [
        ...segments(other.points),
        ...(other !== e && other.tag ? [tagBox(other.tag, other.tag.width)] : []),
      ])
    const p = offset ? plus(mean(e.points), offset) : labelLocation(e.points, e.tag.width, walls, occupied)
    shiftLabel(e, p)
  }
  private rewire(changed: Set<string>, delta?: Point, forced?: Wire) {
    const edges = this.edges
    if (!edges.length) return
    const nodes = this.nodes
    const pins = ports(nodes, edges)
    const walls = this.walls()
    const moved = nodes.filter((n) => changed.has(n.id)).map((n) => pad(n.box, 2))
    const dirty: Wire[] = [],
      used: Rect[] = []
    for (const e of edges) {
      const a = changed.has(e.from),
        b = changed.has(e.to)
      if (delta && a && b) {
        renderLine(
          e,
          e.points.map((p) => plus(p, delta)),
        )
        if (e.tag) shiftLabel(e, plus(e.tag, delta))
      } else if (
        e === forced ||
        a ||
        b ||
        (moved.length && segments(e.points).some((s) => moved.some((w) => overlaps(w, s))))
      ) {
        dirty.push(e)
        continue
      }
      used.push(...segments(e.points))
      if (e.tag) used.push(tagBox(e.tag, e.tag.width))
    }
    for (const e of dirty) {
      renderLine(e, route(pins.get(e)!, walls, used))
      used.push(...segments(e.points))
    }
    for (const e of dirty) {
      this.placeLabel(e, walls, used)
      if (e.tag) used.push(tagBox(e.tag, e.tag.width))
    }
  }
  move(ids: string[], d: Point) {
    if (!d.x && !d.y) return
    const picked = this.selected(ids)
    const moving = new Set(picked.filter(isShape).map((i) => i.id))
    for (const i of picked) {
      if (i.kind === 'edge') {
        if (i.tag && !moving.has(i.from) && !moving.has(i.to)) shiftLabel(i, plus(i.tag, d), true)
      } else setPosition(i, d.x, d.y)
    }
    if (moving.size) this.rewire(moving, d)
  }
  resize(f: Frame, r: Rect) {
    f.box = r
    setPosition(f, 0, 0)
  }
  setSymbol(n: Tile, key: string, size = n.size) {
    if (!hasIcon(key)) return
    size = Math.round(Math.max(40, Math.min(192, size)) / 2) * 2
    const dy = (size - n.size) / 2
    child(n.el, 'g').replaceWith(icon(key, -size / 2, -size / 2, size, itemColor(n)))
    n.icon = key
    n.size = size
    set(n.el, { 'data-symbol': key, 'data-size': size })
    if (!dy) return
    for (const t of kids(n.el, 'text')) set(t, { y: number(t, 'y') + dy })
    n.box = nodeBounds(n.el, n, size)
    this.rewire(new Set([n.id]))
  }
  addNode(p: Point, key = 'server', name = iconNames[key], detail = '') {
    const id = this.id('x_node'),
      size = 84
    const el = make('g', { id, transform: tx(p.x, p.y), 'data-symbol': key })
    el.append(make('title'), icon(key, -42, -42, size))
    const n = this.insert<Tile>({
      el,
      id,
      kind: 'node',
      x: p.x,
      y: p.y,
      size,
      name,
      detail,
      icon: key,
      box: { ...p, w: 0, h: 0 },
    })
    this.caption(n, name, detail)
    return n
  }
  private caption(n: Tile, name: string, detail: string) {
    n.name = name
    n.detail = detail
    set(n.el, { 'data-name': name, 'data-detail': detail })
    child(n.el, 'title').textContent = detail ? name + ' · ' + detail : name
    for (const t of kids(n.el, 'text')) t.remove()
    let y = n.size / 2 + 8
    for (const line of wrap(name, 18, 186, 600)) {
      y += 18
      n.el.append(textLine(line, 0, y, 18, 600, textColor))
      y += 4
    }
    if (detail)
      for (const line of wrap(detail, 14, 194, 400)) {
        y += 14
        n.el.append(textLine(line, 0, y, 14, 400, '#526479'))
        y += 4
      }
    n.box = nodeBounds(n.el, n, n.size)
    // A rename should not disturb the user's connector bends.
  }
  addFrame(box: Rect, name = 'グループ') {
    const id = this.id('g_frame')
    const el = make('g', { id })
    const rect = make('rect', {
      stroke: '#a7b1bb',
      'stroke-width': 1.8,
      'stroke-dasharray': '9 7',
      fill: 'none',
    })
    setRect(rect, box)
    el.append(
      rect,
      icon('cloud', box.x, box.y, 34),
      textLine(name, box.x + 43, box.y + 23, 17, 500, '#253441', 'start'),
    )
    return this.insert<Frame>({ kind: 'frame', name, el, id, box })
  }
  addMemo(kind: Memo['kind'], p: Point, name = kind === 'note' ? 'メモ' : 'テキスト') {
    const id = this.id('x_' + kind)
    const el = make('g', { id, transform: tx(p.x, p.y), 'data-kind': kind })
    const box = { ...p, ...memoContent(el, kind, name, kind === 'note' ? '#fff0a6' : textColor) }
    return this.insert<Memo>({ kind, name, el, id, box })
  }
  connect(from: string, to: string, arrow: Arrow = '-->', name = '') {
    if (from === to || this.get(from)?.kind !== 'node' || this.get(to)?.kind !== 'node') return
    const id = this.id('edge'),
      el = make('g', { 'data-edge': id })
    el.append(make('path', { stroke: edgeStyle(arrow) }))
    const e = this.insert<Wire>({
      id,
      el,
      kind: 'edge',
      from,
      to,
      arrow,
      name,
      points: [],
      box: { x: 0, y: 0, w: 0, h: 0 },
    })
    this.rewire(new Set([from, to]))
    if (name) this.label(e, name)
    return e
  }
  private label(e: Wire, name: string) {
    e.name = name
    child(e.el, 'title').textContent = lineTitle(e)
    const oldPos = e.tag ? point(e.tag.x, e.tag.y) : null
    if (e.tag && !name) {
      e.tag.text.remove()
      e.tag.rect.remove()
      delete e.tag
    }
    if (name) {
      const width = Math.ceil(textWidth(name, 14, 500)) + 10
      if (!e.tag) {
        const rect = make('rect', { fill: '#fff' })
        const text = textLine(name, 0, 0, 14, 500, '#354959')
        this.data.layers.labels.append(rect, text)
        e.tag = { x: 0, y: 0, rect, text, width }
        setMetadata(e)
      }
      e.tag.text.textContent = name
      e.tag.width = width
      if (oldPos && (offsetFor(e) || !this.walls().some((w) => overlaps(w, tagBox(oldPos, width)))))
        shiftLabel(e, oldPos)
      else this.placeLabel(e)
    }
    e.box = wireBox(e)
  }
  rename(i: Item, label: string, detail = '') {
    const name = label.trim()
    if (!name && i.kind !== 'edge') return
    switch (i.kind) {
      case 'node':
        this.caption(i, name, detail.trim())
        break
      case 'edge':
        this.label(i, name)
        break
      case 'frame':
        child(i.el, 'text').textContent = name
        i.name = name
        break
      default:
        i.name = name
        i.box = { ...i.box, ...memoContent(i.el, i.kind, name, itemColor(i)) }
    }
  }
  styleWire(e: Wire, arrow: Arrow, reverse = false) {
    const color = itemColor(e) === edgeStyle(e.arrow) ? edgeStyle(arrow) : itemColor(e)
    if (reverse) {
      const from = e.from
      e.from = e.to
      e.to = from
      e.points.reverse()
    }
    e.arrow = arrow
    renderLine(e, e.points, color)
  }
  bend(e: Wire, index: number, coordinate: number) {
    if (index < 1 || index >= e.points.length - 2) return
    const ps = e.points.map((p) => ({ ...p }))
    const a = ps[index],
      b = ps[index + 1]
    if (a.x === b.x) a.x = b.x = coordinate
    else a.y = b.y = coordinate
    renderLine(e, ps)
    this.placeLabel(e)
  }
  resetWire(e: Wire) {
    e.tag?.rect.removeAttribute('data-dx')
    e.tag?.rect.removeAttribute('data-dy')
    this.rewire(new Set(), undefined, e)
    if (e.name && !e.tag) this.label(e, e.name)
  }
  remove(ids: string[]) {
    const removed = new Set(ids)
    this.data.list = this.items.filter((i) => {
      if (!removed.has(i.id) && !(isEdge(i) && (removed.has(i.from) || removed.has(i.to)))) return true
      i.el.remove()
      if (isEdge(i)) {
        i.tag?.text.remove()
        i.tag?.rect.remove()
      }
      return false
    })
  }
  // Duplicate the actual SVG groups, not just their captions or defaults.
  paste(source: Drawing, ids: string[], d: Point) {
    const original = source.selected(source.expand(ids)).filter(isShape)
    const selected = new Set(ids),
      result: string[] = []
    const renamed = new Map<string, string>()
    for (const item of original) {
      const id = this.id(item.kind === 'frame' ? 'g_frame' : 'x_' + item.kind)
      const el = item.el.cloneNode(true) as SVGGElement
      el.id = id
      el.removeAttribute('data-parent')
      const copy = { ...item, el, id, box: { ...item.box } }
      setPosition(copy, d.x, d.y)
      this.insert(copy)
      renamed.set(item.id, id)
      if (selected.has(item.id)) result.push(id)
    }
    for (const w of source.edges) {
      const from = renamed.get(w.from),
        to = renamed.get(w.to)
      if (!from || !to) continue
      const id = this.id('edge'),
        el = w.el.cloneNode(true) as SVGGElement
      el.removeAttribute('id')
      const copy: Wire = { ...w, id, el, from, to, tag: undefined }
      renderLine(
        copy,
        w.points.map((p) => plus(p, d)),
      )
      if (w.tag) {
        const rect = w.tag.rect.cloneNode(true) as SVGRectElement
        const text = w.tag.text.cloneNode(true) as SVGTextElement
        copy.tag = { ...w.tag, rect, text }
        this.data.layers.labels.append(rect, text)
        shiftLabel(copy, plus(w.tag, d))
      }
      setMetadata(copy)
      this.insert(copy)
    }
    return result
  }
  // Preserve the original viewBox while possible. Enlarge the white sheet
  // only when content would clip, even for moves into negative coordinates.
  fitPaper(trim = false) {
    if (!this.items.length) return
    const all = union([...this.items.map((i) => i.box), ...this.frames.map(headingBox)])
    if (!trim && contains(pad(this.page, -8), all)) return
    const r = trim ? pad(all, 34) : union([this.page, pad(all, 24)])
    const x = Math.floor(r.x),
      y = Math.floor(r.y),
      w = Math.ceil(r.x + r.w) - x,
      h = Math.ceil(r.y + r.h) - y
    this.data.page = { x, y, w, h }
    set(this.root, { width: w, height: h, viewBox: [x, y, w, h].join(' ') })
    setRect(this.data.canvas, this.page)
  }
}
