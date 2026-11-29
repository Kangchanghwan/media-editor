import { BridgeError } from '../lib/bridge'
import { t } from '../lib/i18n'
import type { ToolFactory } from './types'

const factory: ToolFactory = (host) => {
  host.root.replaceChildren(Object.assign(document.createElement('div'), { className: 'center', textContent: t('loading') }))
  return {
    async export() { throw new BridgeError('NOT_OPENED', 'no video') },
    isDirty: () => false,
    markSaved() {},
    dispose() {},
  }
}
export default factory
