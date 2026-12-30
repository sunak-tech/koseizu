import { useLayoutEffect, useRef } from 'react'
import type { Item, Rect, Wire } from '@shared/schema'
import { center, pathData, point, span, tagBox, pad } from './geometry'
import { headingBox } from './svg'
import type { Studio } from './studio'

const boxAttrs = ({ x, y, w, h }: Rect) => ({ x, y, width: w, height: h })
function knobs(c: Studio, id: string, b: Rect) {
  const size = 10 / c.view.z
  return ['nw', 'ne', 'se', 'sw'].map((handle) => {
    const x = handle.includes('w') ? b.x : b.x + b.w
    const y = handle.includes('n') ? b.y : b.y + b.h
    return (
      <g
        key={handle}
        data-part={id}
        data-handle={'size-' + handle}
        className="resize-handle"
        style={{ cursor: handle + '-resize' }}
        data-testid={'resize-' + id + '-' + handle}
      >
        <rect x={x - size} y={y - size} width={size * 2} height={size * 2} fill="transparent" />
        <rect
          x={x - size / 2}
          y={y - size / 2}
          width={size}
          height={size}
          rx={1 / c.view.z}
          className="knob"
        />
      </g>
    )
  })
}
function bends(c: Studio, e: Wire) {
  return e.points.slice(1, -2).map((a, idx) => {
    const b = e.points[idx + 2],
      mid = center(span(a, b))
    if (Math.hypot(a.x - b.x, a.y - b.y) * c.view.z < 18) return null
    return (
      <g
        key={idx}
        data-part={e.id}
        data-handle={'bend-' + (idx + 1)}
        data-testid={'bend-' + e.id + '-' + idx}
        style={{ cursor: a.x === b.x ? 'ew-resize' : 'ns-resize' }}
      >
        <circle cx={mid.x} cy={mid.y} r={11 / c.view.z} fill="transparent" />
        <circle cx={mid.x} cy={mid.y} r={5 / c.view.z} className="knob" />
      </g>
    )
  })
}
function ItemHit({ c, i, selected }: { c: Studio; i: Item; selected: boolean }) {
  const u = 1 / c.view.z
  const hot = c.source === i.id || c.target === i.id
  const title = i.name || (i.kind === 'edge' ? '接続線' : '要素')
  return (
    <g
      data-part={i.id}
      role="button"
      tabIndex={0}
      className={`item-hit ${i.kind}-hit ${selected ? 'chosen' : ''} ${hot ? 'linking' : ''}`}
      data-testid={'item-' + i.id}
      aria-label={title}
      aria-pressed={selected}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          e.stopPropagation()
          if (c.tool === 'link' && i.kind === 'node') {
            if (c.source) c.linkTo(i.id)
            else {
              c.source = i.id
              c.draw()
            }
          } else if (e.key === 'Enter') c.startEdit(i)
          else c.select(e.shiftKey ? [...c.selection, i.id] : [i.id])
        }
      }}
    >
      {i.kind === 'frame' ? (
        <>
          <rect
            {...boxAttrs(i.box)}
            className="frame-stroke"
            stroke="transparent"
            fill="none"
            strokeWidth={14 * u}
          />
          <rect {...boxAttrs(headingBox(i))} fill="transparent" />
          <rect {...boxAttrs(i.box)} className="outline" fill="none" pointerEvents="none" />
        </>
      ) : i.kind === 'edge' ? (
        <>
          <path d={pathData(i.points)} className="wire-outline" pointerEvents="none" fill="none" />
          <path d={pathData(i.points)} stroke="transparent" strokeWidth={Math.max(12, 15 * u)} fill="none" />
          {i.tag && (
            <rect
              {...boxAttrs(pad(tagBox(i.tag, i.tag.width), 2 * u))}
              rx={3 * u}
              className="outline"
              fill="transparent"
              data-testid={'label-' + i.id}
            />
          )}
        </>
      ) : (
        <>
          <rect {...boxAttrs(pad(i.box, 4 * u))} className="outline" fill="transparent" rx={2 * u} />
        </>
      )}
    </g>
  )
}
function Handles({ c }: { c: Studio }) {
  const item = c.single
  if (!item || c.edit || c.tool !== 'select') return null
  if (item.kind === 'edge') return <>{bends(c, item)}</>
  if (item.kind === 'frame') return <>{knobs(c, item.id, item.box)}</>
  if (item.kind !== 'node') return null
  const u = 1 / c.view.z,
    b = pad(item.box, 4 * u)
  return (
    <>
      {knobs(c, item.id, b)}
      {!c.drag &&
        [-1, 1].map((dir) => {
          const x = item.x + dir * (item.size / 2 + 19 * u)
          return (
            <g
              key={dir}
              className="port"
              data-part={item.id}
              data-handle="link"
              data-testid={'port-' + item.id + (dir > 0 ? '-right' : '-left')}
            >
              <circle cx={x} cy={item.y} r={12 * u} fill="transparent" />
              <circle cx={x} cy={item.y} r={5 * u} className="port-dot" />
            </g>
          )
        })}
    </>
  )
}
function ConnectionPreview({ c }: { c: Studio }) {
  const a = c.doc.get(c.source)
  if (!a || a.kind !== 'node' || !c.cursor) return null
  const end = c.doc.get(c.target)
  const b = end?.kind === 'node' ? end : c.cursor
  const side = a.x <= b.x ? 1 : -1
  const startX = a.x + (side * a.size) / 2
  const endX = b.x - side * (end?.kind === 'node' ? end.size / 2 : 0)
  const mid = (startX + endX) / 2
  return (
    <g pointerEvents="none" className="link-preview">
      <path
        d={pathData([point(startX, a.y), point(mid, a.y), point(mid, b.y), point(endX, b.y)])}
        fill="none"
        strokeWidth={2.4 / c.view.z}
      />
      <circle cx={endX} cy={b.y} r={4 / c.view.z} />
    </g>
  )
}

export function Board({ c }: { c: Studio }) {
  const stage = useRef<HTMLElement>(null)
  const paper = useRef<HTMLDivElement>(null)
  const { x, y, z } = c.view
  const page = c.doc.page
  const selection = new Set(c.selection)
  const step = (22 * z) / 2 ** Math.floor(Math.log2(z * 1.4))
  const tool = c.space ? 'hand' : c.tool
  const guides = c.guides
  useLayoutEffect(() => {
    const el = paper.current!
    el.replaceChildren(c.doc.root)
    return () => el.replaceChildren()
  }, [c.doc])
  useLayoutEffect(() => {
    const el = stage.current!
    c.stage = el
    const size = () => c.resize(el.clientWidth, el.clientHeight)
    const observer = new ResizeObserver(size)
    size()
    observer.observe(el)
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      if (c.drag || c.edit) return
      const p = c.screen(point(e.clientX, e.clientY))
      if (e.shiftKey || (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY))) {
        c.pan(point(-e.deltaX || -e.deltaY, 0))
      } else
        c.zoom(
          c.view.z *
            Math.exp(
              -Math.min(140, Math.max(-140, e.deltaY * (e.deltaMode ? 16 : 1))) *
                (e.ctrlKey ? 0.008 : 0.0018),
            ),
          p,
        )
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => {
      observer.disconnect()
      el.removeEventListener('wheel', wheel)
    }
  }, [c])
  const lines = c.doc.edges
  return (
    <main
      ref={stage}
      data-testid="editor-canvas"
      className={`stage mode-${tool} ${c.drag?.kind === 'pan' ? 'panning' : ''}`}
      style={{ backgroundPosition: x + 'px ' + y + 'px', backgroundSize: step + 'px ' + step + 'px' }}
      tabIndex={-1}
      aria-label="構成図キャンバス"
      onPointerDown={(e) => {
        if (e.button !== 0 && e.button !== 1) return
        e.preventDefault()
        e.currentTarget.focus({ preventScroll: true })
        e.currentTarget.setPointerCapture(e.pointerId)
        c.pointerDown(e.nativeEvent)
      }}
      onPointerMove={(e) => c.pointerMove(e.nativeEvent)}
      onPointerUp={(e) => c.pointerUp(e.nativeEvent)}
      onPointerCancel={(e) => c.pointerUp(e.nativeEvent, true)}
      onLostPointerCapture={(e) => {
        if (c.drag?.pointer === e.pointerId) c.pointerUp(e.nativeEvent, true)
      }}
      onPointerLeave={() => {
        if (c.tool === 'link' && !c.drag) {
          c.cursor = null
          c.target = ''
          c.draw()
        }
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="world" style={{ transform: `translate(${x}px,${y}px) scale(${z})` }}>
        <div
          data-testid="svg-paper"
          data-native={z === 1}
          className="paper"
          style={{ left: page.x, top: page.y, width: page.w, height: page.h }}
          ref={paper}
          aria-hidden="true"
        />
        <svg
          className="adornments"
          width="1"
          height="1"
          fill="none"
          overflow="visible"
          xmlns="http://www.w3.org/2000/svg"
        >
          {c.doc.frames.map((i) => (
            <ItemHit key={i.id} c={c} i={i} selected={selection.has(i.id)} />
          ))}
          {lines.map((i) => (
            <ItemHit key={i.id} c={c} i={i} selected={selection.has(i.id)} />
          ))}
          {c.doc.shapes
            .filter((i) => i.kind !== 'frame')
            .map((i) => (
              <ItemHit key={i.id} c={c} i={i} selected={selection.has(i.id)} />
            ))}
          <ConnectionPreview c={c} />
          {c.marquee && <rect {...boxAttrs(c.marquee)} className="selection-box" pointerEvents="none" />}
          {guides.x !== undefined && (
            <line className="guide" x1={guides.x} x2={guides.x} y1={-y / z} y2={(c.height - y) / z} />
          )}
          {guides.y !== undefined && (
            <line className="guide" y1={guides.y} y2={guides.y} x1={-x / z} x2={(c.width - x) / z} />
          )}
          <Handles c={c} />
        </svg>
      </div>
    </main>
  )
}
