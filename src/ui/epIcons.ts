import { Aim, Avatar, Check, Close, Document, EditPen, FullScreen, Location, Minus, MoreFilled, Plus, RefreshLeft, RefreshRight, ScaleToOriginal, Camera, Calendar, VideoCamera, Edit } from '@element-plus/icons-vue'
import type { Component } from 'vue'
import type { IconName } from './icons'

export const EP_ICONS: Partial<Record<IconName, Component>> = {
  resize: ScaleToOriginal, pin: Location, face: Avatar, text: Edit, doc: Document, sign: EditPen, video: VideoCamera,
  undo: RefreshLeft, redo: RefreshRight, plus: Plus, minus: Minus, fit: FullScreen, check: Check, x: Close, camera: Camera, calendar: Calendar, more: MoreFilled, cover: Aim,
}
