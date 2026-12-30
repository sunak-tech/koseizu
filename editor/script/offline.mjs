// Inline Vite's static output. file:// needs neither a dev server nor CORS.
import { readFileSync, writeFileSync, readdirSync, unlinkSync, rmdirSync } from 'node:fs'
import { licenseNotices } from './notices.mjs'
const out = 'dist/public/'
const read = (path) => readFileSync(out + path, 'utf8')
const html = read('index.html')
const jsPath = html.match(/<script type="module"[^>]*src="\.\/(assets\/[^"]+\.js)"/)?.[1]
const cssPath = html.match(/<link rel="stylesheet"[^>]*href="\.\/(assets\/[^"]+\.css)"/)?.[1]
if (!jsPath || !cssPath) throw Error('Unexpected bundle layout')
const js = read(jsPath).replace(/<\/script/gi, '<\\/script')
const css = read(cssPath).replace(
  /url\((["']?)(?:\.\/)?([^/()'"]+\.woff2)\1\)/g,
  (_, q, file) =>
    'url(data:font/woff2;base64,' + readFileSync(out + 'assets/' + file).toString('base64') + ')',
)
if (/url\([^)]*\.woff2/.test(css)) throw Error('Missing font in static bundle')
const licenses = licenseNotices().replaceAll('--', '- -')
const single = html
  .replace(/<script type="module"[^>]*src=[^>]*><\/script>/, '')
  .replace(/<link rel="stylesheet"[^>]*>/, () => '<style>' + css + '</style>')
  .replace('</body>', () => '<script type="module">' + js + '</script>\n<!--\n' + licenses + '\n-->\n</body>')
if (
  !single.includes('<script type="application/json" id="koseizu-document">null</script>') ||
  /<(?:link|script)\b[^>]+(?:href|src)="(?!data:)/.test(single)
)
  throw Error('Not a standalone page')
writeFileSync(out + 'index.html', single)
// Hosted pages only load the compiled generator on demand. The standalone
// version carries the very same Worker code as inert script text.
const worker = read('koseizu-worker.js')
if (/<\/script/i.test(worker)) throw Error('Cannot inline the worker safely')
const standalone = single.replace(
  '<body>',
  () => '<body>\n<script type="text/plain" id="koseizu-engine">' + worker + '</script>',
)
writeFileSync('index.html', standalone)
for (const file of readdirSync(out + 'assets')) unlinkSync(out + 'assets/' + file)
rmdirSync(out + 'assets')
console.log('Standalone editor: ' + Math.ceil(Buffer.byteLength(standalone) / 1024) + ' KiB')
console.log('Hosted shell: ' + Math.ceil(Buffer.byteLength(single) / 1024) + ' KiB')
