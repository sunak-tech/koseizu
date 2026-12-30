export type Source = { name: string; text: string }
type Result = { svg: string; warnings?: string[]; error?: string }
export const allowManifests = '.yml,.yaml,.json,.jsonc'
export const manifestName = (name: string) => /\.(ya?ml|jsonc?)$/i.test(name)
export const limit = 4 * 1024 * 1024

export function pastedSource(text: string) {
  const json = /^(?:\{|\/\/|\/\*)/.test(text) && /"name"\s*:/.test(text) && !/"apiVersion"\s*:/.test(text)
  return { name: json ? 'wrangler.jsonc' : 'manifest.yaml', text }
}

export async function readManifests(files: File[]) {
  if (!files.length || files.length > 64) throw Error('ファイルを1〜64個選択してください。')
  if (!files.every((f) => manifestName(f.name)))
    throw Error('YAML または Wrangler の JSON / JSONC だけを選択してください。')
  if (files.reduce((total, file) => total + file.size, 0) > limit)
    throw Error('合計4 MiB以内のファイルを選択してください。')
  return Promise.all(files.map(async (f) => ({ name: f.name, text: await f.text() })))
}

// No manifest is used to construct a URL or a script. In the offline HTML,
// the compiled generator is inline. A hosted editor loads only the static
// Worker asset from its own directory, once a conversion is requested.
export function generate(sources: Source[], signal: AbortSignal): Promise<Result> {
  if (signal.aborted) return Promise.reject(Error('キャンセルしました。'))
  if (sources.reduce((n, s) => n + new Blob([s.text]).size, 0) > limit)
    return Promise.reject(Error('合計4 MiB以内のマニフェストを指定してください。'))
  return new Promise((resolve, reject) => {
    const code = document.getElementById('koseizu-engine')?.textContent
    const source =
      code || 'importScripts(' + JSON.stringify(new URL('./koseizu-worker.js', document.baseURI).href) + ');'
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
    let worker: Worker | undefined
    const stop = () => {
      window.clearTimeout(timer)
      signal.removeEventListener('abort', abort)
      worker?.terminate()
      URL.revokeObjectURL(url)
    }
    const fail = (message: string) => {
      stop()
      reject(Error(message))
    }
    const abort = () => fail('キャンセルしました。')
    const timer = window.setTimeout(
      () => fail('処理が長いため中断しました。入力を減らすか CLI をお使いください。'),
      20000,
    )
    signal.addEventListener('abort', abort, { once: true })
    try {
      worker = new Worker(url, { name: 'koseizu-generator' })
      worker.onerror = (e) => {
        e.preventDefault()
        fail('生成エンジンを読み込めません。オフライン版の HTML か CLI をお試しください。')
      }
      worker.onmessage = ({ data }: MessageEvent<Result>) => {
        if (!data.svg || data.error) return fail(data.error || '構成図を生成できませんでした。')
        stop()
        resolve(data)
      }
      worker.postMessage(sources)
    } catch {
      fail('このブラウザでは生成機能を起動できません。')
    }
  })
}
