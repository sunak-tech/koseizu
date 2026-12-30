import assert from 'node:assert/strict'
import test from 'node:test'
import { Worker } from 'node:worker_threads'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { basename } from 'node:path'
import type { Source } from '../client/src/generator'

function convert(sources: Source[]): Promise<{ svg?: string; error?: string }> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./worker-host.mjs', import.meta.url))
    const timer = setTimeout(() => {
      void worker.terminate()
      reject(Error('Wasm timeout'))
    }, 20000)
    worker.once('message', (result) => {
      clearTimeout(timer)
      void worker.terminate()
      resolve(result)
    })
    worker.once('error', (error) => {
      clearTimeout(timer)
      void worker.terminate()
      reject(error)
    })
    worker.postMessage(sources)
  })
}

for (const [name, paths] of Object.entries({
  compose: ['examples/compose.yaml'],
  kubernetes: ['examples/k8s/edge.yaml', 'examples/k8s/api.yaml'],
  wrangler: [
    '-extra',
    'examples/cloudflare/web.yaml',
    'examples/cloudflare/web/form/wrangler.jsonc',
    'examples/cloudflare/web/signup/wrangler.jsonc',
  ],
})) {
  test('compiled Wasm equals the native Go CLI: ' + name, async () => {
    const files = paths
      .filter((s) => s !== '-extra')
      .map((path) => ({ name: basename(path), text: readFileSync('../' + path, 'utf8') }))
    const actual = await convert(files)
    const expected = execFileSync('go', ['run', '.', '-format', 'svg', ...paths], {
      cwd: '..',
      encoding: 'utf8',
    })
    assert.equal(actual.svg, expected)
  })
}
test('invalid input does not escape the worker in diagnostics', async () => {
  const actual = await convert([{ name: 'test.yaml', text: 'services: [EXCLUDED_SAMPLE_VALUE' }])
  assert.ok(actual.error)
  assert.ok(!actual.svg && !actual.error.includes('EXCLUDED_SAMPLE_VALUE'))
})
