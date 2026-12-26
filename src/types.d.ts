declare module 'jscanify/client' {
  const jscanify: new () => {
    findPaperContour(img: any): any
    getCornerPoints(contour: any, img?: any): { topLeftCorner?: { x: number; y: number }; topRightCorner?: { x: number; y: number }; bottomLeftCorner?: { x: number; y: number }; bottomRightCorner?: { x: number; y: number } }
    extractPaper(image: any, w: number, h: number, corners?: any): HTMLCanvasElement | null
  }
  export default jscanify
}
declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const c: DefineComponent<object, object, any>
  export default c
}
declare module 'gifenc' {
  export function GIFEncoder(): { writeFrame(index: Uint8Array, w: number, h: number, o?: { palette?: number[][]; transparent?: boolean; transparentIndex?: number }): void; finish(): void; bytes(): Uint8Array }
  export function quantize(data: Uint8Array | Uint8ClampedArray, max: number, o?: { format?: string; oneBitAlpha?: boolean | number }): number[][]
  export function applyPalette(data: Uint8Array | Uint8ClampedArray, palette: number[][], format?: string): Uint8Array
}
/** 배경 지우기 실행 엔진(gzip) 주소. vite.config.ts 가 넣는다 */
declare const __ORT_WASM__: string
