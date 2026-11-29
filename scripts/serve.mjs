#!/usr/bin/env node
/** dist 를 서빙하면서 public/_headers 의 헤더(CSP 포함)를 그대로 붙이는 로컬 서버. 사용: node scripts/serve.mjs [포트] */
import { createServer } from 'node:http'
import { createReadStream, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const dist = join(root, 'dist')
const port = Number(process.argv[2] || 4190)

/** _headers: 경로 패턴 줄(들여쓰기 없음) 아래 "  이름: 값" 줄들 */
export function parseHeaders(text) {
  const rules = []
  let cur = null
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue
    if (!/^\s/.test(line)) { cur = { pattern: line.trim(), headers: {} }; rules.push(cur); continue }
    const i = line.indexOf(':')
    if (cur && i > 0) cur.headers[line.slice(0, i).trim()] = line.slice(i + 1).trim()
  }
  return rules
}
export function matches(pattern, path) {
  const re = new RegExp('^' + pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$')
  return re.test(path)
}

const rules = parseHeaders(readFileSync(join(root, 'public/_headers'), 'utf8'))
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.tflite': 'application/octet-stream', '.tar': 'application/x-tar' }

createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  let path = decodeURIComponent(url.pathname)
  let file = normalize(join(dist, path))
  if (!file.startsWith(dist)) { res.writeHead(403); return res.end() }
  try { if (statSync(file).isDirectory()) { path = join(path, 'index.html'); file = join(dist, path) } } catch { /* 아래에서 404 */ }
  let st
  try { st = statSync(file) } catch { res.writeHead(404); return res.end('not found') }
  const headers = { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Content-Length': st.size }
  for (const r of rules) if (matches(r.pattern, path)) Object.assign(headers, r.headers)
  res.writeHead(200, headers)
  createReadStream(file).pipe(res)
}).listen(port, '127.0.0.1', () => console.log(`serving dist on http://127.0.0.1:${port}`))
