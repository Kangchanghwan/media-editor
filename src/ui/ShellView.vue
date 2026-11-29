<script setup lang="ts">
import { ElAlert, ElButton, ElIcon, ElMenu, ElMenuItem } from './epCore'
import { EP_ICONS } from './epIcons'
import { t } from '../lib/i18n'
import type { ShellState } from './shell'

const props = defineProps<{ state: ShellState; showDownload: boolean }>()
const emit = defineEmits<{ (e: 'select', id: string): void; (e: 'undo'): void; (e: 'redo'): void; (e: 'download'): void; (e: 'zoom', d: 'in' | 'out' | 'fit'): void; (e: 'closeNote'): void }>()
</script>

<template>
  <div class="shell" :class="{ 'no-rail': state.items.length === 0, 'panel-desktop-only': state.panelDesktopOnly }">
    <div class="topbar">
      <div class="tb-file">
        <span class="fname" :title="state.name">{{ state.name }}</span>
        <span class="fsize muted">{{ state.size }}</span>
      </div>
      <div class="tb-actions">
        <el-button circle text :disabled="!state.canUndo" :aria-label="t('undo')" :title="t('undo')" @click="emit('undo')"><el-icon><component :is="EP_ICONS.undo" /></el-icon></el-button>
        <el-button circle text :disabled="!state.canRedo" :aria-label="t('redo')" :title="t('redo')" @click="emit('redo')"><el-icon><component :is="EP_ICONS.redo" /></el-icon></el-button>
        <el-button v-if="showDownload && state.hasDownload" type="primary" @click="emit('download')">{{ t('download') }}</el-button>
      </div>
    </div>
    <el-alert v-if="state.note" class="note" type="info" :title="state.note" show-icon closable @close="emit('closeNote')" />
    <div class="shell-body">
      <el-menu v-show="state.items.length > 0" class="rail" :default-active="state.active" role="tablist" @select="(id: string) => emit('select', id)">
        <el-menu-item v-for="i in state.items" :key="i.id" :index="i.id" role="tab" :aria-selected="state.active === i.id">
          <el-icon :size="22"><component :is="EP_ICONS[i.icon]" /></el-icon>
          <span>{{ i.label }}</span>
        </el-menu-item>
      </el-menu>
      <div class="center-col">
        <div class="stagewrap">
          <div class="preview" :class="{ busy: state.busy }" data-slot="stage"></div>
          <div v-show="state.zoomOn" class="zoombar">
            <el-button circle text size="small" :aria-label="t('zoomOut')" :title="t('zoomOut')" @click="emit('zoom', 'out')"><el-icon><component :is="EP_ICONS.minus" /></el-icon></el-button>
            <span class="zoom-label">{{ state.zoom }}%</span>
            <el-button circle text size="small" :aria-label="t('zoomIn')" :title="t('zoomIn')" @click="emit('zoom', 'in')"><el-icon><component :is="EP_ICONS.plus" /></el-icon></el-button>
            <el-button circle text size="small" :aria-label="t('zoomFit')" :title="t('zoomFit')" @click="emit('zoom', 'fit')"><el-icon><component :is="EP_ICONS.fit" /></el-icon></el-button>
          </div>
        </div>
        <div class="strip" data-slot="strip" hidden></div>
      </div>
      <aside class="panel">
        <div v-show="state.title" class="ptitle">{{ state.title }}</div>
        <div class="pbody" data-slot="pbody"></div>
        <div v-if="state.summary" class="psummary">
          <div class="big" :class="{ warn: state.summary.warn }">{{ state.summary.main }}</div>
          <div v-if="state.summary.sub" class="sub muted">{{ state.summary.sub }}</div>
        </div>
        <div class="pfoot" data-slot="pfoot"></div>
      </aside>
    </div>
  </div>
</template>
