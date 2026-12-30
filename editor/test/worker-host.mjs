// Test the same script the browser runs, in a fresh Node worker per conversion.
import { parentPort } from 'node:worker_threads'
globalThis.self = globalThis
globalThis.postMessage = (result) => parentPort.postMessage(result)
await import('../client/public/koseizu-worker.js')
parentPort.once('message', (data) => globalThis.onmessage({ data }))
