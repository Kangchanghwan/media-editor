import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  build: {
    outDir: 'dist',
    target: 'es2022',
    modulePreload: { polyfill: false },
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 2000,
  },
  worker: { format: 'es' },
  resolve: { alias: { 'onnxruntime-web': 'onnxruntime-web/wasm' } },
  optimizeDeps: { exclude: ['@jsquash/jpeg', '@jsquash/webp', '@jsquash/oxipng', '@jsquash/resize'] },
  plugins: [
    vue(),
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
