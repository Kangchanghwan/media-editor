/** el 을 미리보기 안의 캔버스와 늘 같은 자리·크기로 맞춘다 (확대·창 크기 변경을 따라간다) */
export function followCanvas(preview: HTMLElement, canvas: HTMLElement, el: HTMLElement, onLayout: (w: number, h: number) => void) {
  const layout = () => {
    const p = preview.getBoundingClientRect(), c = canvas.getBoundingClientRect()
    Object.assign(el.style, { position: 'absolute', left: c.left - p.left + preview.scrollLeft + 'px', top: c.top - p.top + preview.scrollTop + 'px', width: c.width + 'px', height: c.height + 'px' })
    onLayout(c.width, c.height)
  }
  const ro = new ResizeObserver(layout)
  ro.observe(preview); ro.observe(canvas)
  layout()
  return () => ro.disconnect()
}
