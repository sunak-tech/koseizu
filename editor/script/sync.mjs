// Run explicitly in the koseizu source tree. Never glob user diagrams.
import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs'
const dest = 'client/src/samples'
mkdirSync(dest, { recursive: true })
for (const id of ['cf-web', 'cf-live', 'cf-photos', 'k3s-signup', 'hackathon', 'compose', 'k8s', 'talk']) {
  copyFileSync(`../examples/rendered/${id}.svg`, `${dest}/${id}.svg`)
}
const go = readFileSync('../svg.go', 'utf8')
const pairs = [...go.matchAll(/^\s*"([a-z]+)":\s*`([^`]+)`,/gm)].map(([, key, markup]) => [key, markup])
if (
  pairs.length !== 13 ||
  !pairs.every(([, v]) => /^(?:<(?:path|ellipse|circle|rect) [^<>]*\/>)+$/.test(v))
) {
  throw Error('Check the list of supported symbols in svg.go before refreshing.')
}
writeFileSync(`${dest}/glyphs.json`, JSON.stringify(Object.fromEntries(pairs), null, 2) + '\n')
