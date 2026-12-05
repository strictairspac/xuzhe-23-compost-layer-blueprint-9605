<script setup lang="ts">
import { computed } from 'vue'
import type { EncodedVoucher } from '../core/voucher'
import { frameText } from '../core/voucher'
import { frameSvg } from '../core/qr'

const props = defineProps<{ encoded: EncodedVoucher }>()
const cards = computed(() => props.encoded.frames.map(frame => ({ frame, svg: frameSvg(frameText(frame)) })))
</script>

<template>
  <div class="qr-sheet" :data-total="encoded.total">
    <header class="qr-sheet-head">
      <div><strong>凭证 {{ encoded.code }}</strong><small>共 {{ encoded.total }} 张，顺序可打乱出示 · 扫码端会按段号自动归位</small></div>
      <code>{{ encoded.digest.slice(0, 16) }}</code>
    </header>
    <ol class="qr-grid">
      <li v-for="card in cards" :key="card.frame.index" class="qr-card" :data-testid="'qr-' + card.frame.index">
        <span class="qr-index">{{ card.frame.index }}<i>/{{ encoded.total }}</i></span>
        <div class="qr-image" v-html="card.svg" />
        <code class="qr-crc">{{ card.frame.crc }}</code>
      </li>
    </ol>
    <p class="qr-hint">接班人按任意顺序扫；某张扫不出来就跳过，共享状态里会标出缺段或坏段，再单独补扫。</p>
  </div>
</template>
