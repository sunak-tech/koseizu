// Build Go and its matching JS runtime together. No local path, VCS metadata
// or user configuration goes into either the hosted or the offline package.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { goNotices } from './notices.mjs'

const tmp = mkdtempSync(join(tmpdir(), 'koseizu-build-'))
try {
  const goRoot = execFileSync('go', ['env', 'GOROOT'], { cwd: '..', encoding: 'utf8' }).trim()
  const runtime = ['lib', 'misc'].map((dir) => join(goRoot, dir, 'wasm', 'wasm_exec.js')).find(existsSync)
  if (!runtime) throw Error('No wasm_exec.js in this Go SDK')
  const out = join(tmp, 'generator.wasm')
  execFileSync('go', ['build', '-buildvcs=false', '-trimpath', '-ldflags', '-s -w', '-o', out, '.'], {
    cwd: '..',
    env: { ...process.env, GOOS: 'js', GOARCH: 'wasm', CGO_ENABLED: '0' },
    stdio: 'inherit',
  })
  const data = gzipSync(readFileSync(out), { level: 9 }).toString('base64')
  const source = [
    '/*\n' + goNotices().replaceAll('*/', '* /') + '\n*/',
    readFileSync(runtime, 'utf8'),
    `const koseizuWasm="${data}";`,
    readFileSync('script/generator.worker.js', 'utf8'),
  ].join('\n')
  mkdirSync('client/public', { recursive: true })
  writeFileSync('client/public/koseizu-worker.js', source)
  console.log('Generator Worker: ' + Math.ceil(Buffer.byteLength(source) / 1024) + ' KiB')
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
