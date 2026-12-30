import type { Rect } from '@shared/schema'
export const nameFor = (file: string) =>
  (file
    .replace(/\.svg$/i, '')
    .replace(/[\x00-\x1f\\/:*?"<>|]/g, '_')
    .trim()
    .slice(0, 120) || '構成図') + '.svg'
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.download = name
  a.href = url
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
export function svgFile(source: string) {
  return new Blob([source], { type: 'image/svg+xml;charset=utf-8' })
}
export async function toPNG(source: string, page: Rect) {
  // No server roundtrip. Limit bitmap allocation on very large manifests.
  const scale = Math.min(2, 8192 / page.w, 8192 / page.h, Math.sqrt(24000000 / (page.w * page.h)))
  const c = document.createElement('canvas')
  c.width = Math.ceil(page.w * scale)
  c.height = Math.ceil(page.h * scale)
  const ctx = c.getContext('2d')
  if (!ctx) throw Error('PNG の変換に失敗しました。')
  const img = new Image()
  img.crossOrigin = 'anonymous'
  // A data image also works inside an opaque-origin iframe and in file://.
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(source)
  await img.decode()
  ctx.drawImage(img, 0, 0, c.width, c.height)
  return await new Promise<Blob>((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(Error('画像を作成できません。'))), 'image/png'),
  )
}
