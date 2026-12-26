/** 1.75px 선 아이콘 (인라인 SVG, 외부 리소스 없음) */
const P: Record<string, string> = {
  resize: '<path d="M4 14v6h6M20 10V4h-6M4 20l7-7M20 4l-7 7"/>',
  crop: '<path d="M7 2v15h15M2 7h15v15"/>',
  arrow: '<path d="M5 19L18.5 5.5M9.5 5H19v9.5"/>',
  object: '<circle cx="12" cy="10" r="3.2"/><path d="M6.5 19c.6-3 2.8-4.6 5.5-4.6s4.900 1.600 5.500 4.600"/><path d="M3 7V4a1 1 0 0 1 1-1h3M17 3h3a1 1 0 0 1 1 1v3M3 17v3a1 1 0 0 0 1 1h3M17 21h3a1 1 0 0 0 1-1v-3"/>',
  rotateL: '<path d="M4 4v5h5"/><path d="M4.600 9A8 8 0 1 1 4 13"/>',
  rotateR: '<path d="M20 4v5h-5"/><path d="M19.400 9A8 8 0 1 0 20 13"/>',
  pin: '<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  face: '<circle cx="12" cy="12" r="9"/><path d="M9 10v.01M15 10v.01M8.5 15c1.8 1.8 5.2 1.8 7 0"/>',
  text: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M8.5 9V8h7v1M12 8v8M10.5 16h3"/>',
  doc: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
  sign: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4M12 20h8"/>',
  video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.500 4.500"/>',
  undo: '<path d="M3 8h11a6 6 0 0 1 0 12H8M7 4L3 8l4 4"/>',
  redo: '<path d="M21 8H10a6 6 0 0 0 0 12h6M17 4l4 4-4 4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  play: '<path d="M7 5l12 7-12 7z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5h10"/>',
  cover: '<path d="M5 5h14v14H5zM5 12h14"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  more: '<path d="M5 12h.01M12 12h.01M19 12h.01"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  mosaic: '<path d="M4 4h16v16H4z"/><path d="M4 9.33h16M4 14.67h16M9.33 4v16M14.67 4v16"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  chevronLeft: '<path d="M15 6l-6 6 6 6"/>',
}
export type IconName = keyof typeof P

export function svgString(name: IconName, size = 20): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${P[name]}</svg>`
}

export function icon(name: IconName, size = 20): SVGElement {
  const d = document.createElement('div')
  d.innerHTML = svgString(name, size)
  return d.firstElementChild as SVGElement
}
