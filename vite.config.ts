import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

// 배경 지우기 실행 엔진. 원본 wasm(28.7MB)은 Cloudflare Pages 의 파일당 25MiB 를 넘어 gzip 으로 줄여 싣고, 받은 뒤 브라우저가 푼다
const ortVersion = JSON.parse(readFileSync('node_modules/onnxruntime-web/package.json', 'utf8')).version
const ORT_FILE = `models/sam/ort-asyncify-${ortVersion}.bin`
let ortGz: Buffer | null = null
const ortBin = () => (ortGz ??= gzipSync(readFileSync('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm'), { level: 9 }))

/** 압축본(ORT_FILE)을 쓰므로 원본 asyncify wasm 은 싣지 않는다 */
const dropRawOrt = () => ({
  name: 'drop-raw-ort-wasm',
  generateBundle(_o: any, bundle: Record<string, any>) { for (const k of Object.keys(bundle)) if (/ort-wasm-simd-threaded\.asyncify.*\.wasm$/.test(k)) delete bundle[k] },
})

export default defineConfig({
  build: {
    outDir: 'dist',
    target: 'es2022',
    modulePreload: { polyfill: false },
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 2000,
  },
  worker: { format: 'es', plugins: () => [dropRawOrt()] },
  // OCR(paddleocr-js)은 가벼운 wasm 판을, 배경 지우기는 'onnxruntime-web/webgpu' 를 직접 쓴다
  resolve: { alias: [{ find: /^onnxruntime-web$/, replacement: 'onnxruntime-web/wasm' }] },
  define: { __ORT_WASM__: JSON.stringify('/' + ORT_FILE) },
  optimizeDeps: { exclude: ['onnxruntime-web', '@jsquash/jpeg', '@jsquash/webp', '@jsquash/oxipng', '@jsquash/resize'] },
  plugins: [
    vue(),
    dropRawOrt(),
    {
      name: 'ort-webgpu-wasm',
      configureServer(s: any) { s.middlewares.use('/' + ORT_FILE, (_q: any, r: any) => { r.setHeader('Content-Type', 'application/octet-stream'); r.end(ortBin()) }) },
      generateBundle(this: any) { this.emitFile({ type: 'asset', fileName: ORT_FILE, source: ortBin() }) },
    },
    {
      // paddleocr-js 의 내장 worker 번들(약 11MB)은 쓰지 않는다(worker 옵션 미사용). 빈 자산이 배포에 실리지 않게 뺀다.
      name: 'drop-unused-ocr-worker',
      generateBundle(this: any, _o: any, bundle: Record<string, any>) {
        for (const k of Object.keys(bundle)) if (/worker-entry-/.test(k)) delete bundle[k]
      },
    },
    {
      name: 'build-identity',
      generateBundle(this: any) {
        const sha = (process.env.GITHUB_SHA || process.env.CS_BUILD || 'dev').slice(0, 7)
        this.emitFile({ type: 'asset', fileName: 'build-identity.json', source: JSON.stringify({ csBuild: sha }) + '\n' })
      },
    },
  ],
  test: { include: ['tests/**/*.test.ts'], environment: 'node', server: { deps: { inline: [/element-plus/] } } },
} as any)
