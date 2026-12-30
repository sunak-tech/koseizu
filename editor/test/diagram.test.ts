import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { plus, point, contains, tileBox, segments, overlaps } from '../client/src/geometry'

const { window } = new JSDOM('<body></body>')
const { DOMParser, document, XMLSerializer } = window
window.HTMLCanvasElement.prototype.getContext = () => null
Object.assign(globalThis, { DOMParser, document, XMLSerializer })
const { Drawing, shiftLabel, itemColor, recolor } = await import('../client/src/drawing')
const { icons } = await import('../client/src/svg')
const dir = 'client/src/samples/'
const load = (s: string) => readFileSync(dir + s + '.svg', 'utf8')
const source = load('cf-web')
for (const name of readdirSync(dir).filter((f) => f.endsWith('.svg'))) {
  test('Open without moving any marks: ' + name, () => {
    const s = readFileSync(dir + name, 'utf8')
    const doc = new DOMParser().parseFromString(s, 'image/svg+xml')
    const first = new Drawing(s)
    const normalized = first.serialize()
    const reopened = new Drawing(normalized)
    assert.equal(reopened.serialize(), normalized)
    assert.equal(reopened.nodes.length, doc.querySelectorAll('#resources > g').length)
    assert.equal(reopened.edges.length, doc.querySelectorAll('#connections > g').length)
    assert.equal(reopened.frames.length, doc.querySelectorAll('#boundaries > g').length)
    for (const tag of ['rect', 'circle', 'ellipse', 'path', 'text', 'g', 'title']) {
      const rows = (r: Element) =>
        [...r.querySelectorAll(tag)].map((el) => [
          el.textContent,
          ...el
            .getAttributeNames()
            .filter((a) => !a.startsWith('data-'))
            .map((a) => [a, el.getAttribute(a)]),
        ])
      assert.deepEqual(rows(reopened.root), rows(doc.documentElement))
    }
    assert.deepEqual(
      reopened.edges
        .filter((e) => !!e.tag)
        .map((e) => e.name)
        .sort(),
      [...doc.querySelectorAll('#edgeLabels > text')].map((t) => t.textContent).sort(),
    )
  })
}
test('Move / annotate / round-trip: endpoints attach, paths stay orthogonal, captions survive', () => {
  const doc = new Drawing(source)
  const api = doc.nodes.find((n) => n.id === 'cf_worker_signup')!
  doc.move([api.id], point(10, -26))
  for (const w of doc.edges) {
    const a = doc.get(w.from),
      b = doc.get(w.to)
    assert.equal(Math.abs(w.points[0].x - a.x), a.size / 2)
    assert.equal(Math.abs(w.points.at(-1).x - b.x), b.size / 2)
    for (const r of segments(w.points)) {
      assert.ok(r.w === 4 || r.h === 4)
      for (const n of doc.nodes.filter((i) => i.id !== a.id && i.id !== b.id))
        assert.equal(overlaps(r, tileBox(n)), false)
    }
  }
  doc.rename(api, '受付 & 予約 <API>', 'Go · API :8080')
  doc.setSymbol(api, 'database', 104)
  recolor(api, '#188374')
  const wire = doc.edges.find((w) => w.name === 'API')!
  const tag = plus(wire.tag!, point(7, 14))
  shiftLabel(wire, tag, true)
  doc.styleWire(wire, '<-->', true)
  doc.rename(wire, 'HTTP / 8080')
  doc.addMemo('note', point(-400, 120), '予定\nREADME に載せる\n<script>idle</script>')
  doc.addMemo('text', point(300, -100), '構成図')
  doc.fitPaper()
  const out = doc.serialize()
  const copy = new Drawing(out)
  assert.equal(copy.serialize(), out)
  const n = copy.get(api.id)
  assert.equal(n.name, '受付 & 予約 <API>')
  assert.equal(n.detail, 'Go · API :8080')
  assert.equal(n.icon, 'database')
  assert.equal(n.size, 104)
  assert.equal(itemColor(n), '#188374')
  assert.equal(copy.root.querySelectorAll('script').length, 0)
  assert.equal(copy.get(wire.id).arrow, '<-->')
  assert.equal(copy.get(wire.id).tag.x, tag.x)
  for (const i of copy.items) assert.ok(contains(copy.page, i.box))
})
test('Nested frame moves contents and inner edges exactly once. Deleting the frame leaves its nodes.', () => {
  const d = new Drawing(source),
    frame = d.get('g_cloud'),
    sub = d.get('g_store')
  const node = d.get('cf_d1_entries'),
    w = d.edges.find((e) => e.to === node.id)!
  const before = { nx: node.x, fx: sub.box.x, points: w.points }
  d.move(d.expand([frame.id, sub.id]), point(42, 6))
  assert.equal(node.x, before.nx + 42)
  assert.equal(sub.box.x, before.fx + 42)
  assert.deepEqual(
    w.points,
    before.points.map((p) => plus(p, point(42, 6))),
  )
  assert.equal(d.get('x_user').x, 96)
  d.remove([frame.id])
  assert.ok(d.get(node.id))
  assert.ok(!d.get(frame.id))
})
test('New nodes, four arrow types and duplicates stay editable; removing nodes removes links', () => {
  const d = new Drawing(source)
  const added = icons.map((key, j) => d.addNode(point(1100 + 200 * j, 200), key))
  for (const [j, style] of ['-->', '<-->', '---', '-.->'].entries()) {
    const w = d.connect(added[j].id, added[j + 1].id, style, 'web')!
    assert.equal(w.arrow, style)
  }
  const copy = d.paste(d, [added[0].id, added[1].id], point(12, 300))
  assert.equal(copy.length, 2)
  const re = new Drawing(d.serialize())
  assert.equal(re.edges.length, 10)
  assert.equal(re.edges.at(-1).from, copy[0])
  re.remove([copy[0]])
  assert.equal(re.edges.length, 9)
  assert.doesNotThrow(() => new Drawing(re.serialize()))
})
test('Only a validated koseizu SVG may enter the board', () => {
  for (const addition of [
    '<script>alert(1)</script>',
    '<g onclick="bad()"/>',
    '<image href="test"/>',
    '<g style="background:none"/>',
    '<use href="#id"/>',
    '<path fill="url(https://example.org/x)"/>',
    '<foreignObject/>',
    '<animate/>',
    '<g id="canvas"/>',
    '<g xmlns="test"/>',
    '<svg/>',
  ]) {
    assert.throws(() => new Drawing(source.replace('</svg>', addition + '</svg>')))
  }
  for (const s of [
    '<svg/>',
    '<!DOCTYPE svg>' + source,
    '<?xml-stylesheet href="test"?>' + source,
    source.replace('id="resources"', 'id="broken"'),
    source.replace('x_user --', 'missing --'),
  ])
    assert.throws(() => new Drawing(s))
})
