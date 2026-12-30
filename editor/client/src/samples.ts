import type { FileData } from '@shared/schema'

const sources = import.meta.glob<string>('./samples/*.svg', { query: '?raw', import: 'default', eager: true })
export const samples = [
  ['cf-web', 'Cloudflare', '申込フォーム'],
  ['cf-live', 'Cloudflare', 'ライブクイズ'],
  ['cf-photos', 'Cloudflare', '写真投稿'],
  ['k3s-signup', 'k3s', '申込フォーム'],
  ['hackathon', 'k3s', 'ハッカソン'],
  ['compose', 'Docker Compose', 'Web・API・DB'],
  ['k8s', 'Kubernetes', '最小構成'],
  ['talk', 'Kubernetes', 'イベントアプリ'],
].map(([id, stack, title]) => ({ name: id + '.svg', stack, title, svg: sources['./samples/' + id + '.svg'] }))
export const blank: FileData = {
  name: '無題の構成図.svg',
  svg: `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="600" viewBox="0 0 960 600" font-family="Arial, 'Noto Sans CJK JP', sans-serif">
<title>構成図</title><rect id="canvas" width="960" height="600" fill="#fff"/>
<g id="boundaries"/><g id="connections"/><g id="edgeLabels"/><g id="resources"/>
</svg>`,
}
export function initialFile(): FileData {
  const payload = document.getElementById('koseizu-document')?.textContent
  return (payload && JSON.parse(payload)) || samples[0]
}
