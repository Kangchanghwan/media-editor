import { h } from '../lib/dom'
import { t } from '../lib/i18n'
import { inspectMeta, stripMeta } from '../lib/exif'
import type { TabCtx } from '../tools/photo'

export function mount({ session, panel, host }: TabCtx) {
  const status = h('div', {})
  const btn = h('button', { class: 'primary' }, t('metaStrip')) as HTMLButtonElement
  const note = h('div', { class: 'muted' }, t('metaPixelNote'))

  function render() {
    const info = inspectMeta(session.bytes, session.kind)
    if (!info) {
      status.textContent = session.kind === 'webp' || session.kind === 'gif' || session.kind === 'bmp' ? t('metaUnsupported') : t('metaNone')
      btn.disabled = true
      return
    }
    status.textContent = info.hasGps ? t('metaHas') : info.hasMeta ? t('metaHasOther') : t('metaNone')
    btn.disabled = !info.hasMeta
  }
  btn.addEventListener('click', () => {
    session.bytes = stripMeta(session.bytes, session.kind)
    session.bytesChanged = true
    session.changed()
    host.toast(t('metaDone'))
    render()
  })
  render()
  panel.append(status, btn, note)
}
