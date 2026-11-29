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
