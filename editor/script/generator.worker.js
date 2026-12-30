// Executed in a dedicated browser Web Worker, not a Cloudflare Worker.
// wasm_exec.js and a compressed Go binary are prepended at build time.
self.onmessage = async ({ data }) => {
  try {
    if (!self.DecompressionStream || !self.WebAssembly) {
      self.postMessage({
        error: 'このブラウザは生成機能に対応していません。新しいブラウザか CLI をお使いください。',
      })
      return
    }
    const binary = Uint8Array.from(atob(koseizuWasm), (c) => c.charCodeAt(0))
    const stream = new Blob([binary]).stream().pipeThrough(new DecompressionStream('gzip'))
    const go = new Go()
    const wasm = await WebAssembly.instantiate(await new Response(stream).arrayBuffer(), go.importObject)
    void go.run(wasm.instance)
    self.postMessage(JSON.parse(self.koseizuGenerate(JSON.stringify(data))))
  } catch {
    self.postMessage({
      error: '構成図を生成できませんでした。入力を確認するか、小さなファイルに分けてください。',
    })
  }
}
