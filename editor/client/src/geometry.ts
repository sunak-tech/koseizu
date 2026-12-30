import type { Point, Rect, Tile, Wire } from '@shared/schema'

export const point = (x: number, y: number): Point => ({ x, y })
export const plus = (p: Point, d: Point): Point => point(p.x + d.x, p.y + d.y)
export const minus = (p: Point, q: Point): Point => point(p.x - q.x, p.y - q.y)
export const center = (r: Rect) => point(r.x + r.w / 2, r.y + r.h / 2)
export const pad = (r: Rect, n: number): Rect => ({ x: r.x - n, y: r.y - n, w: r.w + 2 * n, h: r.h + 2 * n })
export const clamp = (a: number, low: number, high: number) => Math.max(low, Math.min(high, a))
export const round = (p: Point) => point(Math.round(p.x), Math.round(p.y))
export const inside = (p: Point, r: Rect) => p.x >= r.x && p.y >= r.y && p.x <= r.x + r.w && p.y <= r.y + r.h
export const contains = (r: Rect, b: Rect) => inside(b, r) && inside(point(b.x + b.w, b.y + b.h), r)
export const overlaps = (r: Rect, b: Rect) =>
  r.x < b.x + b.w && r.x + r.w > b.x && r.y < b.y + b.h && r.y + r.h > b.y
export const span = (p: Point, q: Point): Rect => ({
  x: Math.min(p.x, q.x),
  y: Math.min(p.y, q.y),
  w: Math.abs(p.x - q.x),
  h: Math.abs(p.y - q.y),
})
export function union(rs: Rect[]): Rect {
  if (!rs.length) return { x: 0, y: 0, w: 0, h: 0 }
  let x = Infinity,
    y = Infinity,
    r = -Infinity,
    b = -Infinity
  for (const a of rs) {
    x = Math.min(x, a.x)
    y = Math.min(y, a.y)
    r = Math.max(r, a.x + a.w)
    b = Math.max(b, a.y + a.h)
  }
  return { x, y, w: r - x, h: b - y }
}
export const pathData = (ps: Point[]) => ps.map((v, i) => (i ? 'L' : 'M') + v.x + ' ' + v.y).join('')
export const segments = (ps: Point[]) => ps.slice(1).map((p, i) => pad(span(ps[i], p), 2))
export const tagBox = (at: Point, width: number) => ({
  x: at.x - Math.floor(width / 2),
  y: at.y - 10,
  w: width,
  h: 20,
})
export const wireBox = (e: Wire) =>
  union([...segments(e.points), ...(e.tag ? [tagBox(e.tag, e.tag.width)] : [])])
export const mean = (ps: Point[]) => center(span(ps[0], ps[ps.length - 1]))
export const tileBox = (n: Tile) => ({ x: n.x - n.size / 2, y: n.y - n.size / 2, w: n.size, h: n.size })

// Match the CLI's left/right ports, so captions always remain below the wire.
type Port = Point & { side: number }
type Pins = { start: Port; end: Port }
export function ports(nodes: Tile[], wires: Wire[]) {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const pins = new Map<Wire, Pins>()
  const faces = new Map<string, { port: Port; otherY: number; half: number }[]>()
  function add(n: Tile, side: number, other: Tile) {
    const port = { x: n.x + (side * n.size) / 2, y: n.y, side }
    const key = n.id + ':' + side
    if (!faces.has(key)) faces.set(key, [])
    faces.get(key)!.push({ port, otherY: other.y, half: n.size / 2 })
    return port
  }
  for (const w of wires) {
    const a = byId.get(w.from)!,
      b = byId.get(w.to)!
    const close = Math.abs(a.x - b.x) < (a.size + b.size) / 2 + 36
    const s = close || a.x < b.x ? 1 : -1
    pins.set(w, { start: add(a, s, b), end: add(b, close ? 1 : -s, a) })
  }
  for (const face of faces.values()) {
    face.sort((a, b) => a.otherY - b.otherY)
    const n = face.length - 1
    face.forEach(
      ({ port, half }, i) => (port.y += Math.round((2 * i - n) * Math.min(14, (half - 9) / Math.max(n, 1)))),
    )
  }
  return pins
}

function simplify(ps: Point[]) {
  const result: Point[] = []
  for (const p of ps) {
    const a = result.at(-2),
      b = result.at(-1)
    if (b && p.x === b.x && p.y === b.y) continue
    if (
      a &&
      b &&
      ((p.y === b.y && a.y === b.y && (p.x - b.x) * (b.x - a.x) >= 0) ||
        (p.x === b.x && a.x === b.x && (p.y - b.y) * (b.y - a.y) >= 0))
    )
      result.pop()
    result.push(point(p.x, p.y))
  }
  return result
}

// Search first for a clear three-segment channel, then for a detour above
// or below the obstacles. All tie-breaks are deterministic.
export function route({ start, end }: Pins, walls: Rect[], used: Rect[]) {
  const a = point(start.x + start.side * 18, start.y),
    b = point(end.x + end.side * 18, end.y)
  const same = start.side === end.side
  const mid = same ? Math.max(a.x, b.x) + 22 : Math.round((a.x + b.x) / 2)
  let cost = Infinity
  let best: Point[] = []
  function attempt(...corners: Point[]) {
    const path = simplify([a, ...corners, b])
    let score = path.length * 24
    for (const rect of segments(path)) {
      score += rect.w + rect.h
      if (score >= cost) return
      for (const wall of walls) if (overlaps(wall, rect)) score += 100000
      for (const segment of used)
        if (overlaps(rect, segment)) score += (rect.w === 4) === (segment.w === 4) ? 800 : 70
    }
    if (score < cost) {
      best = path
      cost = score
    }
  }
  for (const dx of [0, 16, -16, 32, -32, 48, 64]) {
    const x = mid + dx
    if ((x - a.x) * start.side < 0 || (x - b.x) * end.side < 0) continue
    attempt(point(x, a.y), point(x, b.y))
  }
  if (cost > Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + 176) {
    const ys = new Set<number>()
    for (const r of walls) {
      if (r.x > Math.max(a.x, b.x) + 40 || r.x + r.w < Math.min(a.x, b.x) - 40) continue
      ys.add(Math.round(r.y - 14))
      ys.add(Math.round(r.y + r.h + 14))
    }
    const candidates = [...ys].sort(
      (u, v) => Math.abs(u - a.y) + Math.abs(u - b.y) - Math.abs(v - a.y) - Math.abs(v - b.y),
    )
    for (const y of candidates.slice(0, 32)) {
      for (const d of [0, 18, 36]) {
        const x1 = a.x + start.side * d,
          x2 = b.x + end.side * d
        if (!same && (x2 - x1) * start.side < 0) continue
        attempt(point(x1, a.y), point(x1, y), point(x2, y), point(x2, b.y))
      }
    }
  }
  const p = simplify([start, ...best, end])
  if (p.length > 1) return p
  // Two tiles can occupy the same location during a drag.
  return [point(start.x, start.y), point(mid, start.y), point(mid, end.y), point(end.x, end.y)]
}

export function labelLocation(ps: Point[], width: number, walls: Rect[], busy: Rect[]) {
  let winner = round(mean(ps)),
    best = Infinity
  function offer(p: Point, score: number) {
    const pos = round(p)
    const box = pad(tagBox(pos, width), 2)
    if (walls.some((w) => overlaps(w, box))) score += 50000
    if (busy.some((w) => overlaps(w, box))) score += 5000
    if (score < best) {
      winner = pos
      best = score
    }
  }
  const lines = ps.slice(1).map((p, i) => span(ps[i], p))
  for (const line of lines) {
    const mid = center(line)
    if (!line.h) {
      for (const dy of [-15, 15, -30, 30]) {
        for (const dx of [0, -12, 12, -24, 24]) {
          const score = Math.max(0, width - line.w + 4) * 5 - Math.min(line.w, 200)
          offer(point(mid.x + dx, mid.y + dy), score + Math.abs(dx) + Math.abs(dy) * 2)
        }
      }
    } else {
      for (const side of [-1, 1]) {
        for (const dy of [0, 16, -16]) {
          offer(point(mid.x + side * (width / 2 + 6), mid.y + dy), 160 - Math.min(line.h, 120) + Math.abs(dy))
        }
      }
    }
  }
  return winner
}

export function resizeFrame(r: Rect, knob: string, delta: Point): Rect {
  const x = knob.includes('w') ? Math.min(r.x + delta.x, r.x + r.w - 100) : r.x
  const y = knob.includes('n') ? Math.min(r.y + delta.y, r.y + r.h - 76) : r.y
  const w = knob.includes('e') ? Math.max(100, r.w + delta.x) : r.x + r.w - x
  const h = knob.includes('s') ? Math.max(76, r.h + delta.y) : r.y + r.h - y
  return { x, y, w, h }
}
