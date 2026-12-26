// photo 도구 + 탭 등록. 탭 본체는 처음 열 때만 dynamic import 된다.
import factory, { registerTab } from './photo'
import { canCutObject } from '../photo/objectSupport'

registerTab({ id: 'resize', label: 'tabResize', icon: 'resize', pcOnly: false, load: () => import('../tabs/resize') })
registerTab({ id: 'crop', label: 'tabCrop', icon: 'crop', pcOnly: false, load: () => import('../tabs/crop') })
registerTab({ id: 'draw', label: 'tabDraw', icon: 'arrow', pcOnly: false, load: () => import('../tabs/draw') })
registerTab({ id: 'object', label: 'tabObject', icon: 'object', pcOnly: true, available: canCutObject, load: () => import('../tabs/object') })
registerTab({ id: 'meta', label: 'tabMeta', icon: 'pin', pcOnly: false, load: () => import('../tabs/meta') })
registerTab({ id: 'face', label: 'tabMosaic', icon: 'mosaic', pcOnly: false, load: () => import('../tabs/mosaic') })
registerTab({ id: 'text', label: 'tabText', icon: 'text', pcOnly: false, load: () => import('../tabs/text') })
registerTab({ id: 'pdf', label: 'tabPdf', icon: 'doc', pcOnly: true, load: () => import('../tabs/pdf') })

export default factory
