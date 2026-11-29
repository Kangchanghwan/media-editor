import { defineComponent, h, type PropType } from 'vue'
import { svgString, type IconName } from './icons'

/** 인라인 SVG 선 아이콘 (v-html 로 정적 문자열만 넣는다) */
export default defineComponent({
  props: { name: { type: String as PropType<IconName>, required: true }, size: { type: Number, default: 20 } },
  setup: (p) => () => h('span', { class: 'svg-icon', innerHTML: svgString(p.name, p.size) }),
})
