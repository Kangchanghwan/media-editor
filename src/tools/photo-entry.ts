// photo 도구 + 탭 등록. 탭 본체는 처음 열 때만 dynamic import 된다.
import factory, { registerTab } from './photo'

registerTab({ id: 'resize', label: 'tabResize', pcOnly: false, load: () => import('../tabs/resize') })
registerTab({ id: 'meta', label: 'tabMeta', pcOnly: false, load: () => import('../tabs/meta') })
registerTab({ id: 'face', label: 'tabFace', pcOnly: false, load: () => import('../tabs/face') })
registerTab({ id: 'text', label: 'tabText', pcOnly: true, load: () => import('../tabs/text') })
registerTab({ id: 'pdf', label: 'tabPdf', pcOnly: true, load: () => import('../tabs/pdf') })

export default factory
