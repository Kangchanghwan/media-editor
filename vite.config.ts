import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    outDir: 'dist',
    target: 'es2022',
    modulePreload: { polyfill: false },
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 2000,
  },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@jsquash/jpeg', '@jsquash/webp', '@jsquash/oxipng', '@jsquash/resize'] },
  plugins: [
    {
      name: 'build-identity',
      generateBundle(this: any) {
        const sha = (process.env.GITHUB_SHA || process.env.CS_BUILD || 'dev').slice(0, 7)
        this.emitFile({ type: 'asset', fileName: 'build-identity.json', source: JSON.stringify({ csBuild: sha }) + '\n' })
      },
    },
  ],
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
} as any)
