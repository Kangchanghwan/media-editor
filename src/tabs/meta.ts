import { h } from '../lib/dom'
import { t } from '../lib/i18n'
import { inspectMeta, listMetaRows, stripMeta } from '../lib/exif'
import type { TabCtx } from '../tools/photo'
import { icon, type IconName } from '../ui/icons'
import { primaryButton } from '../ui/widgets'

export function mount({ session, shell, host }: TabCtx) {
  let cleared = false
  const wrap = h('div', { class: 'sect' })
  shell.panel.append(wrap)

  const row = (ic: IconName, label: string, value: string) =>
    h('div', { class: 'list-row' }, icon(ic), h('span', { class: 'k' }, label), h('span', { class: 'v' }, value))

  function render() {
    const info = inspectMeta(session.bytes, session.kind)
    const rows = listMetaRows(session.bytes, session.kind)
    shell.setPrimary(null)
    if (!info) {
      wrap.replaceChildren(h('div', { class: 'muted' }, t('metaUnsupported')))
      return
    }
    if (!info.hasMeta) {
      wrap.replaceChildren(h('div', { class: 'state-ok' }, icon('check'), cleared ? t('metaCleared') : t('metaNone')), h('div', { class: 'hint' }, t('metaPixelNote')))
      return
    }
    const list: Node[] = []
    if (rows?.gps || info.hasGps) list.push(row('pin', t('metaGps'), t('metaYes')))
    if (rows?.device) list.push(row('camera', t('metaDevice'), t('metaYes')))
    if (rows?.date) list.push(row('calendar', t('metaDate'), t('metaYes')))
    if (rows && rows.other > 0) list.push(row('more', t('metaOtherN', { n: rows.other }), ''))
    if (!list.length) list.push(row('more', t('metaHasOther'), ''))
    wrap.replaceChildren(h('div', { class: 'list-card' }, ...list), h('div', { class: 'hint' }, t('metaPixelNote')))
    shell.setPrimary(primaryButton(t('metaStrip'), () => {
      session.bytes = stripMeta(session.bytes, session.kind)
      session.bytesChanged = true
      cleared = true
      session.changed()
      host.toast(t('metaDone'))
      render()
    }))
  }
  render()
  return () => { shell.setPrimary(null) }
}
