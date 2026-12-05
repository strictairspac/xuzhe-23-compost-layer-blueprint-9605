<script setup lang="ts">
import { computed } from 'vue'
import type { Conflict, Receipt, ScanSession } from '../core/types'
import { scanProgress } from '../core/voucher'
import { exportVoucher } from '../core/exports'
import { meta, rowTime } from '../core/workspace'
import { useWorkspace, workspace } from '../store'

const props = defineProps<{ sessions: ScanSession[]; receipts: Receipt[]; conflicts: Conflict[]; banner: string }>()
const app = useWorkspace()
const rows = computed(() => props.sessions.map(session => {
  const progress = scanProgress(session)
  return { session, progress, percent: Math.round(progress.received.length / session.total * 100) }
}))
const canClear = computed(() => app.state.role === 'reviewer')
function clearSession(code: string) {
  if (!window.confirm(`清空凭证 ${code} 已收的段？收齐前不会入册，清空后需从第 1 段重扫。`)) return
  const error = workspace.clearScan(code)
  if (error) window.alert(error)
}
</script>

<template>
  <section class="panel">
    <h2>接收进度</h2>
    <p v-if="banner" class="banner">{{ banner }}</p>
    <div v-if="!sessions.length && !receipts.length" class="empty">还没有收到任何段。扫第一张二维码开始接收。</div>

    <section v-if="sessions.length" class="progress-stack" aria-label="在收凭证">
      <article v-for="row in rows" :key="row.session.code" class="progress-card" :data-testid="'session-' + row.session.code">
        <header class="progress-head">
          <div><strong>凭证 {{ row.session.code }}</strong><small>{{ row.session.total }} 段 · 摘要 {{ row.session.digest }}</small></div>
          <StatusPill :tone="row.progress.bad.length ? 'warn' : 'neutral'">{{ row.progress.received.length }}/{{ row.session.total }} 段{{ row.progress.bad.length ? ' · 坏 ' + row.progress.bad.length : '' }}</StatusPill>
        </header>
        <div class="progress-track" role="progressbar" :aria-valuemin="0" :aria-valuemax="row.session.total" :aria-valuenow="row.progress.received.length" :aria-label="'凭证 ' + row.session.code + ' 接收进度'">
          <span class="progress-fill" :style="{ width: row.percent + '%' }" />
        </div>
        <ul class="segment-list" :aria-label="'凭证 ' + row.session.code + ' 分段状态'">
          <li v-for="index in row.session.total" :key="index" :data-state="row.session.bad.includes(index) ? 'bad' : row.progress.received.includes(index) ? 'got' : 'wait'">
            <span>{{ index }}</span>
            <small>{{ row.session.bad.includes(index) ? '坏段·补扫' : row.progress.received.includes(index) ? '已收' : '待扫' }}</small>
          </li>
        </ul>
        <p v-if="row.progress.bad.length" class="feedback">第 {{ row.progress.bad.join('、') }} 段校验失败，请单独补扫这些张。</p>
        <p v-else-if="row.progress.missing.length">还差第 {{ row.progress.missing.join('、') }} 段。</p>
        <p v-else>已收齐 {{ row.session.total }} 段，正在核验整份凭证。</p>
        <div class="actions export-row"><AppButton :disabled="!canClear" @click="clearSession(row.session.code)">清空这份在收凭证</AppButton></div>
      </article>
    </section>

    <section v-if="receipts.length" class="receipt-stack" aria-label="已入册凭证">
      <h3>已入册</h3>
      <article v-for="receipt in receipts" :key="receipt.code" class="receipt-card">
        <header class="receipt-head">
          <div><strong>{{ receipt.voucher.run.scenario }}</strong>
            <small>凭证 {{ receipt.code }} · {{ rowTime(receipt.voucher.issuedAt) }} 签发 · {{ rowTime(receipt.receivedAt) }} 入册</small></div>
          <StatusPill tone="good">已入册</StatusPill>
        </header>
        <dl class="receipt-facts">
          <div><dt>原签发时间</dt><dd>{{ rowTime(receipt.voucher.issuedAt) }}</dd></div>
          <div><dt>总湿重</dt><dd>{{ receipt.voucher.run.result.metrics.find(metric => metric.label === '总湿重')?.value ?? '—' }}</dd></div>
          <div><dt>碳氮比</dt><dd>{{ receipt.voucher.run.result.metrics.find(metric => metric.label === '干基碳氮比')?.value ?? '—' }}</dd></div>
        </dl>
        <p class="receipt-note">{{ receipt.voucher.note }}</p>
        <div class="actions export-row">
          <AppButton @click="exportVoucher(receipt.voucher)">导出凭证 JSON</AppButton>
        </div>
      </article>
    </section>

    <section v-if="conflicts.length" class="conflict-stack" aria-label="凭证冲突">
      <h3>冲突挂起</h3>
      <p class="feedback">同号内容对不上，已暂存为冲突；原凭证与在收段都保留，可对照后继续补扫或缺段。</p>
      <article v-for="conflict in conflicts" :key="conflict.code + conflict.digest" class="conflict-card" :data-testid="'conflict-' + conflict.code">
        <header class="conflict-head">
          <div><strong>凭证 {{ conflict.code }}</strong><small>摘要 {{ conflict.digest }} · {{ rowTime(conflict.at) }} 挂起</small></div>
          <StatusPill tone="warn">冲突</StatusPill>
        </header>
      </article>
    </section>
    <p v-if="receipts.length" class="muted small-note">已入册凭证保留原签发时间与称量快照，可在{{ meta.modules[0] }}回查原记录。</p>
  </section>
</template>
