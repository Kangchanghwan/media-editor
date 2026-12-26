import { CompareView } from '../photo/compare'
import { h, fmtBytes } from '../lib/dom'
import { t } from '../lib/i18n'
import { FORMAT_LABEL, formatsFor, isDefaultOutput, isLossless, resolveFormat, type OutFormat } from '../photo/settings'
import type { TabCtx } from '../tools/photo'
import { chip, collapse, numberInput, section, slider, type SliderEl } from '../ui/widgets'

export function mount({ session, shell, preview }: TabCtx) {
  let alive = true
  let timer: number | undefined
  let customOn = false
  let lastQuality = 92
  let advOpen = false
  let qSlider: SliderEl | null = null
  let qHint: HTMLElement | null = null
  let url = ''

  // ---- 캔버스: 전후 비교
  const orig = document.createElement('canvas')
  orig.width = session.canvas.width; orig.height = session.canvas.height
  let drawn = -1
  const drawOrig = () => { const x = orig.getContext('2d')!; x.clearRect(0, 0, orig.width, orig.height); x.drawImage(session.canvas, 0, 0); drawn = session.version }
  drawOrig()
  const resImg = h('img', { alt: '', draggable: false }) as HTMLImageElement
  const view = new CompareView(orig, resImg)
  const cmp = view.el
  session.canvas.style.display = 'none'
  preview.append(cmp)
  shell.setZoomTarget(cmp, session.canvas.width, session.canvas.height)

  function showResult(blob: Blob | null) {
    if (url) URL.revokeObjectURL(url)
    url = ''
    const on = !!blob
    view.setResultVisible(on)
    if (blob) { url = URL.createObjectURL(blob); resImg.src = url }
  }

  // ---- 패널
  const body = section(null)
  shell.panel.append(body)
  // 목표 크기: 원본 대비 비율(실제 용량 같이 표시) + 업로드 제한용 고정값(원본보다 작을 때만)
  const MiB = 1024 * 1024
  const origB = session.originalSize
  type SizeOpt = { id: string; label: string; mb: number | null }
  const SIZES: SizeOpt[] = [
    { id: 'orig', label: t('chipOriginal'), mb: null },
    ...[50, 30].map((p) => ({ id: 'p' + p, label: t('chipPct', { p, size: fmtBytes(origB * p / 100).replace(' ', '') }), mb: (origB * p / 100) / MiB })),
    ...[{ id: '1mb', b: MiB, label: '1MB' }, { id: '500kb', b: 500 * 1024, label: '500KB' }].filter((x) => origB > x.b * 1.1).map((x) => ({ id: x.id, label: t('chipUnder', { s: x.label }), mb: x.b / MiB })),
  ]
  let sizeSel = 'orig'
  let unit: 'KB' | 'MB' = origB >= MiB ? 'MB' : 'KB'
  const SIDES = [{ label: t('sideOriginal'), v: null }, { label: '2048px', v: 2048 }, { label: '1280px', v: 1280 }]
  let customVal: number | null = null

  function render() {
    const o = session.output
    const manual = o.quality != null
    const fmts = formatsFor(session.kind)
    const cur = resolveFormat(session.outKind, o)
    if (o.targetMB == null && sizeSel !== 'custom') sizeSel = 'orig'
    const sizeRow = h('div', { class: 'chips' },
      ...SIZES.map((s) => chip(s.label, !manual && !customOn && sizeSel === s.id, () => {
        customOn = false; sizeSel = s.id
        session.setOutput({ targetMB: s.mb, quality: null })
        render()
      })),
      chip(t('chipCustomSize'), !manual && customOn, () => { customOn = true; sizeSel = 'custom'; if (customVal && customVal > 0) session.setOutput({ targetMB: customVal, quality: null }); render() }),
    )
    const toMB = (v: number) => unit === 'KB' ? v / 1024 : v
    const customRow = customOn ? h('div', { class: 'row', style: 'gap:8px;align-items:center' },
      numberInput(customVal == null ? null : +(unit === 'KB' ? customVal * 1024 : customVal).toFixed(unit === 'KB' ? 0 : 2), (v) => { customVal = toMB(v); session.setOutput({ targetMB: customVal, quality: null }) }, { min: unit === 'KB' ? 10 : 0.05, step: unit === 'KB' ? 50 : 0.1, placeholder: unit }),
      ...(['KB', 'MB'] as const).map((u) => chip(u, unit === u, () => { unit = u; render() })),
    ) : null
    const qLabel = h('div', { class: 'hint' }, `${t('quality')} ${Math.round(manual ? o.quality! : lastQuality)} · ${manual ? t('qualityManual') : t('qualityAuto')}`)
    // 끄는 동안에는 값과 글자만 바꾸고, 놓으면 목표 크기 칩 눌림 상태까지 다시 그린다(고급은 열린 채로)
    const q: SliderEl = slider(1, 100, manual ? o.quality! : lastQuality, (v) => { customOn = false; session.setOutput({ targetMB: null, quality: v }); qLabel.textContent = `${t('quality')} ${Math.round(v)} · ${t('qualityManual')}` }, 1, manual ? undefined : () => {
      // 자동→직접으로 바뀔 때 한 번만 다시 그려 칩 눌림을 푼다. 키보드로 조작 중이면 포커스를 새 슬라이더로 옮긴다
      const kb = q.contains(document.activeElement)
      render()
      if (kb) (qSlider?.querySelector('[role=slider]') as HTMLElement | null)?.focus()
    })
    qSlider = q; qHint = qLabel
    body.replaceChildren(...([
      section(t('outFormat'), h('div', { class: 'chips' }, ...fmts.map((f: OutFormat) => chip(FORMAT_LABEL[f], cur === f, () => { session.setOutput({ format: f }); render() }))), cur === 'ico' ? h('div', { class: 'hint' }, t('hintIco')) : cur === 'gif' ? h('div', { class: 'hint' }, t('hintGif')) : cur === 'bmp' || cur === 'tiff' ? h('div', { class: 'hint' }, t('hintBig')) : null),
      section(t('targetSize'), sizeRow, customRow),
      section(t('longSide'), h('div', { class: 'chips' }, ...SIDES.map((s) => chip(s.label, o.maxSide === s.v, () => { session.setOutput({ maxSide: s.v }); render() })))),
      isLossless(cur) ? null : collapse(t('advanced'), [qLabel, q], advOpen, (v) => { advOpen = v }),
    ] as (Node | null)[]).filter(Boolean) as Node[])
  }

  async function estimate() {
    const orig0 = session.bytes.byteLength
    if (isDefaultOutput(session.output) && !session.pixelsEdited) {
      showResult(null)
      shell.setSummary(fmtBytes(orig0), t('original'))
      shell.busy(false)
      return
    }
    const fmtName = FORMAT_LABEL[resolveFormat(session.outKind, session.output)]
    shell.busy(true, t('convertingTo', { f: fmtName }))
    shell.setSummary(t('converting'), null, false, true)
    const key = session.version
    try {
      const enc = await session.encode()
      if (!alive || key !== session.version) return
      lastQuality = enc.quality
      // 자동일 때는 실제로 고른 품질을 슬라이더와 글자에 보여 준다
      if (session.output.quality == null && qSlider && qHint) { qSlider.setValue(enc.quality); qHint.textContent = `${t('quality')} ${Math.round(enc.quality)} · ${t('qualityAuto')}` }
      showResult(new Blob([enc.bytes.slice(0)], { type: enc.mime }))
      const pct = Math.round((enc.size / orig0 - 1) * 100)
      shell.setSummary(`${fmtBytes(orig0)} → ${fmtBytes(enc.size)}`, `${pct > 0 ? '+' : pct < 0 ? '-' : ''}${Math.abs(pct)}%${enc.fits ? '' : ' · ' + t('tooBig')}`, !enc.fits)
    } catch (e: any) {
      shell.setSummary(String(e?.message || e), null, true)
    } finally { if (alive) shell.busy(false) }
  }
  // 바꾸는 즉시 '변환 중'을 보여 주고(이전 숫자를 남기지 않음), 0.3초 모았다가 계산한다
  const off = session.onChange(() => {
    clearTimeout(timer)
    if (drawn !== session.version) { drawOrig(); showResult(null); render() } // 이 탭에서 되돌리기·다시하기
    if (!(isDefaultOutput(session.output) && !session.pixelsEdited)) { shell.setSummary(t('converting'), null, false, true); shell.busy(true, t('convertingTo', { f: FORMAT_LABEL[resolveFormat(session.outKind, session.output)] })) }
    timer = window.setTimeout(estimate, 300)
  })
  render()
  void estimate()
  return () => {
    alive = false; off(); clearTimeout(timer)
    if (url) URL.revokeObjectURL(url)
    cmp.remove()
    session.canvas.style.display = ''
  }
}
