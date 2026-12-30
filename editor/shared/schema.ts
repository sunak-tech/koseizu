// The SVG DOM is the document. These are references into it, not a second
// scene to render. UI handles and camera coordinates are never exported.
export type Point = { x: number; y: number }
export type Rect = Point & { w: number; h: number }
export type View = Point & { z: number }
export type Arrow = '-->' | '<-->' | '-.->' | '---'
export type Tool = 'select' | 'hand' | 'node' | 'link' | 'text' | 'note' | 'frame'

interface Base {
  id: string
  el: SVGGElement
  box: Rect
}
export interface Tile extends Base, Point {
  kind: 'node'
  size: number
  name: string
  detail: string
  icon: string
}
export interface Frame extends Base {
  kind: 'frame'
  name: string
}
export interface Memo extends Base {
  kind: 'text' | 'note'
  name: string
}
export interface Tag extends Point {
  rect: SVGRectElement
  text: SVGTextElement
  width: number
}
export interface Wire extends Base {
  kind: 'edge'
  from: string
  to: string
  arrow: Arrow
  name: string
  points: Point[]
  tag?: Tag
}
export type Item = Tile | Frame | Memo | Wire
export type Shape = Exclude<Item, Wire>
export type FileData = { name: string; svg: string }
export type Snapshot = { svg: string; selection: string[] }
