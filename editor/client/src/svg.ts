import type { Point, Rect, Arrow, Tile, Item, Wire, Memo, Frame, Tag } from '@shared/schema'
import { point, span, center, segments, union, wireBox } from './geometry'
import glyphs from './samples/glyphs.json'

export const NS = 'http://www.w3.org/2000/svg'
export const MAX_FILE = 4 * 1024 * 1024
export const BLUE = '#087cba'
export const iconNames: Record<string, string> = {
  browser: 'ブラウザ',
  internet: 'インターネット',
  cloud: 'クラウド',
  server: 'サーバー',
  worker: 'コード',
  service: 'サービス',
  gateway: 'ゲートウェイ',
  network: 'ネットワーク',
  database: 'データベース',
  disk: 'ストレージ',
  cache: 'キャッシュ',
  queue: 'キュー',
  room: 'チャット',
}
const markup: Record<string, string> = glyphs
export const icons = Object.keys(iconNames)
export const hasIcon = (s: string) => Object.hasOwn(markup, s)
export function symbolArt(key: string) {
  if (!hasIcon(key)) throw Error('アイコンが見つかりません。')
  return markup[key]
}
export const tx = (x: number, y: number) => `translate(${x} ${y})`
export const attr = (el: Element, name: string) => el.getAttribute(name) ?? ''
export const number = (el: Element, key: string) => Number(attr(el, key))
export const kids = <K extends keyof SVGElementTagNameMap>(el: Element, tag: K) =>
  Array.from(el.children).filter((c) => c.localName === tag) as SVGElementTagNameMap[K][]
export function child<K extends keyof SVGElementTagNameMap>(el: Element, tag: K): SVGElementTagNameMap[K] {
  const first = kids(el, tag)[0]
  if (!first) invalid()
  return first
}
export function set(el: Element, attrs: Record<string, number | string>) {
  for (const [key, v] of Object.entries(attrs)) el.setAttribute(key, String(v))
}
export function make<K extends keyof SVGElementTagNameMap>(
  name: K,
  attrs: Record<string, number | string> = {},
  text?: string,
) {
  const el = document.createElementNS(NS, name)
  set(el, attrs)
  if (text !== undefined) el.textContent = text
  return el
}
export function icon(key: string, x: number, y: number, size: number, color = BLUE) {
  const group = make('g', { transform: tx(x, y) + ' scale(' + (size / 84).toFixed(6) + ')' })
  group.append(make('rect', { width: 84, height: 84, fill: color }))
  const lines = make('g', {
    fill: 'none',
    stroke: '#fff',
    'stroke-width': 2.15,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  })
  // Only the fixed vector library generated from svg.go, never file data.
  const doc = new DOMParser().parseFromString(`<svg xmlns="${NS}">${symbolArt(key)}</svg>`, 'image/svg+xml')
  for (const el of Array.from(doc.documentElement.children)) {
    const piece = document.importNode(el, true)
    if (attr(piece, 'fill') === BLUE) set(piece, { fill: color })
    lines.append(piece)
  }
  group.append(lines)
  return group
}
export function textLine(
  v: string,
  x: number,
  y: number,
  size: number,
  weight: number,
  color: string,
  anchor = 'middle',
) {
  return make(
    'text',
    { x, y, 'font-size': size, 'font-weight': weight, fill: color, 'text-anchor': anchor },
    v,
  )
}

let measure: CanvasRenderingContext2D | null | undefined
const widths = new Map<string, number>()
export function textWidth(text: string, size: number, weight = 400) {
  const key = size + ':' + weight + ':' + text
  const known = widths.get(key)
  if (known !== undefined) return known
  if (measure === undefined) measure = document.createElement('canvas').getContext('2d')
  let w = 0
  if (measure) {
    measure.font = weight + ' ' + size + 'px Arial, "Noto Sans CJK JP", sans-serif'
    w = measure.measureText(text).width
  } else {
    for (const c of text) w += c.charCodeAt(0) > 127 ? size : size * 0.6
  }
  if (widths.size > 4096) widths.clear()
  w = Math.ceil(w)
  widths.set(key, w)
  return w
}
export function wrap(text: string, size: number, maxWidth: number, weight: number) {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const c of paragraph) {
      if (line && textWidth(line + c, size, weight) > maxWidth) {
        const last = line.lastIndexOf(' ')
        if (last > line.length * 0.45) {
          lines.push(line.slice(0, last))
          line = line.slice(last + 1)
        } else {
          lines.push(line)
          line = ''
        }
      }
      if (line || c !== ' ') line += c
    }
    lines.push(line)
  }
  return lines
}
export function nodeBounds(el: SVGGElement, p: Point, size: number): Rect {
  let width = size,
    bottom = size / 2
  for (const t of kids(el, 'text')) {
    width = Math.max(width, textWidth(t.textContent ?? '', number(t, 'font-size'), number(t, 'font-weight')))
    bottom = Math.max(bottom, number(t, 'y') + 5)
  }
  return { x: p.x - width / 2, y: p.y - size / 2, w: width, h: size / 2 + bottom }
}
export const headingBox = (f: Frame): Rect => ({
  x: f.box.x,
  y: f.box.y,
  w: Math.max(40, 48 + textWidth(f.name, 17, 500)),
  h: 34,
})

function invalid(): never {
  throw Error(
    'koseizu が出力した単体の SVG を指定してください。複数の図をまとめた SVG や他の形式は開けません。',
  )
}
function unsafe(): never {
  throw Error('未対応の要素や外部参照が含まれるため、SVG を開きませんでした。')
}
function tooLarge(): never {
  throw Error('図が大きすぎます。4 MB 以内の、より小さな構成に分けてください。')
}
const tags = new Set(['svg', 'title', 'rect', 'g', 'text', 'circle', 'ellipse', 'path'])
const numeric = new Set(
  'x y width height cx cy r rx ry font-size font-weight stroke-width data-size data-dx data-dy'.split(' '),
)
const data = new Set(
  'data-koseizu data-edge data-symbol data-parent data-kind data-name data-detail'.split(' '),
)
const ident = /^[A-Za-z_][A-Za-z0-9_.-]{0,511}$/
const decimal = /^-?(?:\d+(?:\.\d*)?|\.\d+)$/
const validNum = (s: string) => decimal.test(s) && Math.abs(Number(s)) <= 1000000
const color = /^(?:#[0-9a-f]{3}|#[0-9a-f]{6}|none|white|black)$/i
function validateAttribute(key: string, v: string, isRoot: boolean) {
  if (numeric.has(key)) return validNum(v)
  if (data.has(key)) return v.length <= 8192
  switch (key) {
    case 'id':
      return ident.test(v) && !['root', 'koseizu-document', '__proto__', 'constructor'].includes(v)
    case 'xmlns':
      return isRoot && v === NS
    case 'viewBox':
      return isRoot && v.trim().split(/\s+/).length === 4 && v.trim().split(/\s+/).every(validNum)
    case 'fill':
    case 'stroke':
      return color.test(v)
    case 'stroke-linejoin':
    case 'stroke-linecap':
      return /^(round|square|bevel|miter|butt)$/.test(v)
    case 'stroke-dasharray':
      return v.length <= 64 && v.trim().split(/[ ,]+/).every(validNum)
    case 'text-anchor':
      return ['start', 'middle', 'end'].includes(v)
    case 'font-family':
      return /^[A-Za-z0-9, '"_-]{1,150}$/.test(v)
    case 'transform':
      return v.length <= 128 && /^translate\([-0-9.]+[ ,]+[-0-9.]+\)(?: scale\([0-9.]+\))?$/.test(v)
    case 'd':
      return v.length <= 32000 && /^[MLCQAHVZSTmlcqahvzst0-9 .,\n-]+$/.test(v)
    default:
      return false
  }
}

// Parse in an inert XML document. Nothing from a file is installed in the
// live DOM until the complete tree and graph have passed both checks.
function parseSafe(source: string): SVGSVGElement {
  if (source.length > MAX_FILE || new Blob([source]).size > MAX_FILE) tooLarge()
  if (/<!DOCTYPE|<!ENTITY|<\?(?!xml\s+version=)|<!\[CDATA\[/i.test(source)) unsafe()
  const doc = new DOMParser().parseFromString(source.trim(), 'image/svg+xml')
  const svg = doc.documentElement
  if (svg.localName !== 'svg' || svg.namespaceURI !== NS || doc.querySelector('parsererror')) invalid()
  const seen = new Set<string>()
  let count = 0
  function visit(el: Element, depth: number) {
    if (++count > 24000 || depth > 12) tooLarge()
    if (
      el.namespaceURI !== NS ||
      el.prefix ||
      !tags.has(el.localName) ||
      (el !== svg && el.localName === 'svg')
    )
      unsafe()
    if (
      (el.localName === 'title' || el.localName === 'text') &&
      (el.childElementCount || (el.textContent?.length ?? 0) > 8192)
    )
      unsafe()
    for (const a of Array.from(el.attributes)) {
      if (a.prefix || !validateAttribute(a.name, a.value, el === svg)) unsafe()
    }
    if (el.id) {
      if (seen.has(el.id)) invalid()
      seen.add(el.id)
    }
    for (const c of Array.from(el.childNodes)) {
      if (c.nodeType === 1) visit(c as Element, depth + 1)
      else if (c.nodeType === 8) c.remove()
      else if (c.nodeType !== 3) unsafe()
    }
  }
  visit(svg, 0)
  return document.importNode(svg, true) as unknown as SVGSVGElement
}

function position(el: Element) {
  const m = attr(el, 'transform').match(/^translate\(([-0-9.]+)[ ,]+([-0-9.]+)\)$/)
  if (!m || !validNum(m[1]) || !validNum(m[2])) invalid()
  return point(+m[1], +m[2])
}
function readRect(el: Element) {
  const r = { x: number(el, 'x'), y: number(el, 'y'), w: number(el, 'width'), h: number(el, 'height') }
  if (r.w <= 0 || r.h <= 0) invalid()
  return r
}
function detectSymbol(n: SVGGElement) {
  const group = child(n, 'g')
  child(group, 'rect')
  const art = child(group, 'g'),
    name = attr(n, 'data-symbol')
  if (hasIcon(name)) return name
  const first = art.firstElementChild
  if (!first) invalid()
  const path = art.querySelector('path')?.getAttribute('d')
  // A few glyphs share the first primitive; their first path is unique.
  return icons.find((k) => path && markup[k].includes('d="' + path + '"')) ?? 'server'
}
function readNode(el: SVGGElement): Tile {
  const p = position(el),
    size = number(el, 'data-size') || 84
  if (size < 24 || size > 480 || !kids(el, 'text').length) invalid()
  const [title, ...rest] = (child(el, 'title').textContent ?? '').split(' · ')
  const name = el.getAttribute('data-name') ?? title,
    detail = el.getAttribute('data-detail') ?? rest.join(' · ')
  return {
    id: el.id,
    el,
    kind: 'node',
    ...p,
    size,
    name,
    detail,
    icon: detectSymbol(el),
    box: nodeBounds(el, p, size),
  }
}
function readFrame(el: SVGGElement): Frame {
  child(child(el, 'g'), 'rect')
  return {
    id: el.id,
    kind: 'frame',
    el,
    box: readRect(child(el, 'rect')),
    name: child(el, 'text').textContent ?? '',
  }
}
function readMemo(el: SVGGElement): Memo {
  const p = position(el),
    kind = attr(el, 'data-kind')
  const name = child(el, 'title').textContent ?? ''
  if (kind !== 'text' && kind !== 'note') invalid()
  const texts = kids(el, 'text')
  if (!texts.length) invalid()
  const box =
    kind === 'note'
      ? readRect(child(el, 'rect'))
      : {
          w: Math.max(
            24,
            ...texts.map((t) =>
              textWidth(t.textContent ?? '', number(t, 'font-size'), number(t, 'font-weight')),
            ),
          ),
          h: number(texts.at(-1)!, 'y') + 6,
        }
  return { id: el.id, el, kind, name, box: { ...box, ...p } }
}
function readEdge(el: SVGGElement, idx: number, nodes: Set<string>): Wire {
  const m = child(el, 'title')
    .textContent?.trim()
    .match(/^(\S+)\s+(-->|<-->|-\.->|---)\s+(\S+)(?:\s+(.+))?$/s)
  if (!m || !nodes.has(m[1]) || !nodes.has(m[3])) invalid()
  const d = attr(child(el, 'path'), 'd')
  if (!/^M[-0-9.]+[ ,]+[-0-9.]+(?:L[-0-9.]+[ ,]+[-0-9.]+)+$/.test(d)) invalid()
  const points = d
    .slice(1)
    .split('L')
    .map((pair) => {
      const [x, y] = pair.split(/[ ,]+/)
      if (!validNum(x) || !validNum(y)) invalid()
      return point(+x, +y)
    })
  if (points.length > 512) invalid()
  const id = el.id || attr(el, 'data-edge') || 'edge_' + (idx + 1)
  if (!ident.test(id)) invalid()
  return {
    kind: 'edge',
    id,
    el,
    from: m[1],
    to: m[3],
    arrow: m[2] as Arrow,
    name: m[4] ?? '',
    points,
    box: union(segments(points)),
  }
}
function matchLabels(layer: SVGGElement, wires: Wire[]) {
  const labels = Array.from(layer.children)
  if (labels.length % 2) invalid()
  const linked = new Map(wires.map((e) => [e.id, e]))
  for (let i = 0; i < labels.length; i += 2) {
    const rect = labels[i] as SVGRectElement,
      text = labels[i + 1] as SVGTextElement
    if (rect.localName !== 'rect' || text.localName !== 'text') invalid()
    const tag: Tag = {
      rect,
      text,
      width: number(rect, 'width'),
      x: number(text, 'x'),
      y: number(text, 'y') - 5,
    }
    const ref = attr(rect, 'data-edge') || attr(text, 'data-edge')
    let edge = linked.get(ref)
    if (!ref) {
      // Legacy SVGs omit labels that did not fit. Match the text before
      // measuring distance, so omitted and repeated labels don't shift IDs.
      let best = Infinity
      for (const e of wires) {
        if (e.tag || e.name !== text.textContent) continue
        for (let j = 1; j < e.points.length; j++) {
          const r = span(e.points[j - 1], e.points[j]),
            mid = center(r)
          const dx = Math.max(0, Math.abs(tag.x - mid.x) - r.w / 2)
          const dy = Math.max(0, Math.abs(tag.y - mid.y) - r.h / 2)
          const dist = dx + dy + (r.h ? 1 : 0)
          if (dist < best) {
            edge = e
            best = dist
          }
        }
      }
    }
    if (!edge || edge.tag || tag.width <= 0 || edge.name !== text.textContent) invalid()
    edge.tag = tag
    edge.box = wireBox(edge)
  }
}
export function readSVG(source: string) {
  const svg = parseSafe(source)
  const root = Array.from(svg.children)
  function layer(id: string) {
    const found = root.find((e) => e.id === id && e.localName === 'g')
    if (!found) invalid()
    return found as SVGGElement
  }
  const canvas = root.find((e) => e.id === 'canvas' && e.localName === 'rect') as SVGRectElement
  if (
    !canvas ||
    root.some(
      (el) =>
        !(
          el === canvas ||
          el.localName === 'title' ||
          (el.localName === 'g' &&
            ['boundaries', 'resources', 'connections', 'edgeLabels', 'notes'].includes(el.id))
        ),
    )
  )
    invalid()
  const [x, y, w, h] = attr(svg, 'viewBox').trim().split(/\s+/).map(Number)
  if (!(w > 0 && h > 0) || number(svg, 'width') !== w || number(svg, 'height') !== h) invalid()
  const layers = {
    frames: layer('boundaries'),
    nodes: layer('resources'),
    edges: layer('connections'),
    labels: layer('edgeLabels'),
    notes: root.some((c) => c.id === 'notes') ? layer('notes') : make('g', { id: 'notes' }),
  }
  const groups = (g: SVGGElement) => {
    const children = kids(g, 'g')
    if (children.length !== g.childElementCount) invalid()
    return children
  }
  const frames = groups(layers.frames).map(readFrame)
  const nodes = groups(layers.nodes).map(readNode)
  const notes = groups(layers.notes).map(readMemo)
  const ids = new Set(nodes.map((n) => n.id))
  const edges = groups(layers.edges).map((e, i) => readEdge(e, i, ids))
  if (nodes.length + notes.length + frames.length > 1100 || edges.length > 2100) tooLarge()
  matchLabels(layers.labels, edges)
  const list: Item[] = [...frames, ...edges, ...nodes, ...notes]
  if (list.some((item) => !item.id) || new Set(list.map((item) => item.id)).size !== list.length) invalid()
  return { svg, canvas, layers, list, page: { x, y, w, h } }
}
