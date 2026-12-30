import { readFileSync, readdirSync } from 'node:fs'
const read = (f) => readFileSync(f, 'utf8').trim()

export function goNotices() {
  return ['Go-LICENSE.txt', 'YAML-LICENSE.txt', 'YAML-NOTICE.txt', 'Apache-2.0.txt']
    .map((file) => file + '\n' + read('licenses/' + file))
    .join('\n\n')
}

export function licenseNotices() {
  const lock = JSON.parse(read('package-lock.json'))
  const grouped = new Map()
  for (const [path, pkg] of Object.entries(lock.packages)) {
    if (
      !path ||
      (pkg.dev && path !== 'node_modules/tailwindcss') ||
      pkg.optional ||
      path.startsWith('node_modules/@types/')
    )
      continue
    const license = readdirSync(path).find((f) => /^licen[cs]e(\.txt|\.md)?$/i.test(f))
    if (!license) throw Error('Missing license for ' + path)
    const content = read(path + '/' + license)
    const names = grouped.get(content) ?? []
    names.push(path.replace(/^node_modules\//, '') + '@' + pkg.version)
    grouped.set(content, names)
  }
  return [
    read('../LICENSE'),
    'shadcn/ui\n' + read('licenses/shadcn-MIT.txt'),
    'Noto Sans CJK JP (subset), © 2014-2021 Adobe (http://www.adobe.com/).\n' +
      read('client/src/fonts/LICENSE'),
    ...[...grouped].map(([license, names]) => names.join(', ') + '\n' + license),
  ].join('\n\n')
}
