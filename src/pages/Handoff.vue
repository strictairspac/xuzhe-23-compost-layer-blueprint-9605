<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { meta, rowTime } from '../core/workspace'
import { exportVoucher } from '../core/exports'
import { handoffVoucher } from '../core/issued'
import { encodeVoucher } from '../core/voucher'
import { useWorkspace, workspace } from '../store'
import type { ScanOutcome } from '../core/types'
import ResultPanel from '../components/ResultPanel.vue'
import SectionHead from '../components/SectionHead.vue'
import VoucherSheet from '../components/VoucherSheet.vue'
import ScanPanel from '../components/ScanPanel.vue'
import ReceiptList from '../components/ReceiptList.vue'

const app = useWorkspace()
const tab = ref<'issue' | 'receive'>('issue')
const selected = ref('')
const note = ref('')
const error = ref('')
const banner = ref('')
const outcome = ref<ScanOutcome>()

const run = computed(() => app.state.runs.find(row => row.id === selected.value) ?? app.state.runs.find(row => !signedFor(row.id)) ?? app.state.runs[0])
const signed = computed(() => app.state.handoffs.find(item => item.runId === run.value?.id))

function signedFor(runId: string) {
  return app.state.handoffs.some(handoff => handoff.runId === runId)
}

const voucher = computed(() => run.value && signed.value ? handoffVoucher(app.state, run.value.id) : undefined)
const encoded = computed(() => {
  if (!voucher.value) return undefined
  try {
    return encodeVoucher(voucher.value)
  } catch {
    return undefined
  }
})

watch(run, () => { note.value = ''; error.value = '' })
watch(signed, () => { if (signed.value) tab.value = 'issue' })

function choose(id: string) {
  selected.value = id
  note.value = ''
  error.value = ''
  outcome.value = undefined
}

function sign() {
  if (!run.value) return
  error.value = workspace.sign(run.value.id, note.value)
  note.value = ''
}

function receive(text: string) {
  const result = workspace.scan(text)
  outcome.value = result
  banner.value = result.message
  if (result.status !== 'invalid') tab.value = 'receive'
}

const sessions = computed(() => app.state.scan)
const receipts = computed(() => app.state.receipts)
const conflicts = computed(() => app.state.conflicts)
const receiving = computed(() => sessions.value.length + receipts.value.length + conflicts.value.length)
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[3]" hint="复核员签发后拆成二维码当面出示；接班人逐张扫码，收齐并验过整份才入册。" />

    <nav class="handoff-tabs" aria-label="交接方式">
      <button type="button" :aria-pressed="tab === 'issue'" @click="tab = 'issue'">签发与出示</button>
      <button type="button" :aria-pressed="tab === 'receive'" @click="tab = 'receive'">扫码接收<span v-if="receiving" class="tab-badge">{{ receiving }}</span></button>
    </nav>

    <template v-if="tab === 'issue'">
      <div v-if="run" class="work-grid">
        <div class="result-stack">
          <section class="panel"><h2>演算历史</h2><div class="run-list">
            <button v-for="row in app.state.runs" :key="row.id" class="run-choice" :aria-pressed="run.id === row.id" @click="choose(row.id)">
              <strong>{{ row.scenario }}</strong><small>{{ rowTime(row.at) }} · {{ row.inputs.length }} 条输入 · {{ signedFor(row.id) ? '已签发' : '待签发' }}</small>
            </button>
          </div></section>

          <section class="panel">
            <div class="actions"><h2>交接凭证</h2><StatusPill :tone="signed ? 'good' : 'neutral'">{{ signed ? '已签发' : '待签发' }}</StatusPill></div>
            <p v-if="signed" class="signed-note">{{ signed.note }}<br /><small>凭证 {{ signed.code }} · 签发于 {{ rowTime(signed.at) }}</small></p>
            <label v-else class="field"><span>交接说明</span><textarea v-model="note" rows="3" :disabled="app.state.role !== 'reviewer'" /></label>
            <div class="actions action-row">
              <AppButton v-if="!signed" primary :disabled="app.state.role !== 'reviewer'" @click="sign">{{ meta.handoff }}</AppButton>
              <AppButton v-if="voucher" :disabled="app.state.role === 'reader'" @click="exportVoucher(voucher)">导出凭证</AppButton>
            </div>
            <p v-if="error" class="feedback" role="alert">{{ error }}</p>
            <p v-if="!signed && app.state.role !== 'reviewer'">请切换到复核员签发。</p>
          </section>

          <section v-if="voucher && encoded" class="panel">
            <div class="actions"><h2>二维码出示</h2><StatusPill tone="good">{{ encoded.total }} 张</StatusPill></div>
            <VoucherSheet :encoded="encoded" />
          </section>
          <section v-else-if="voucher" class="panel"><p class="feedback">凭证内容过长，暂时无法拆成二维码；可先导出 JSON 交给接班人。</p></section>
        </div>
        <ResultPanel :result="run.result" />
      </div>
      <section v-else class="empty">暂无结果。<RouterLink class="app-link" to="/workbench">前往{{ meta.modules[2] }}</RouterLink></section>
    </template>

    <div v-else class="work-grid receive-grid">
      <ScanPanel @scan="receive" @report="outcome = $event; banner = $event.message" />
      <ReceiptList :sessions="sessions" :receipts="receipts" :conflicts="conflicts" :banner="banner" />
    </div>
  </main>
</template>
