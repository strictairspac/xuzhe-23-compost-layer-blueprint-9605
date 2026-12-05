<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import jsQR from 'jsqr'
import type { ScanOutcome } from '../core/types'

const emit = defineEmits<{ scan: [text: string]; report: [outcome: ScanOutcome] }>()
const manual = ref('')
const camera = ref(false)
const scanning = ref(false)
const unsupported = ref('')
const lastText = ref('')
let stream: MediaStream | undefined
let video: HTMLVideoElement | undefined
let timer: number | undefined
let lastEmit = 0

function submitManual() {
  const text = manual.value.trim()
  if (!text) {
    emit('report', { status: 'invalid', message: '先粘贴或输入二维码内容。' })
    return
  }
  emit('scan', text)
  manual.value = ''
}

function stopCamera() {
  camera.value = false
  scanning.value = false
  if (timer !== undefined) { clearInterval(timer); timer = undefined }
  stream?.getTracks().forEach(track => track.stop())
  stream = undefined
  video = undefined
}

async function startCamera() {
  unsupported.value = ''
  if (!navigator.mediaDevices?.getUserMedia) {
    unsupported.value = '此浏览器不支持调用摄像头，可改用下方「粘贴二维码内容」。'
    return
  }
  stopCamera()
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false })
    camera.value = true
    scanning.value = true
    video = document.createElement('video')
    video.setAttribute('playsinline', 'true')
    video.muted = true
    video.srcObject = stream
    await video.play()
    timer = window.setInterval(decodeFrame, 400)
  } catch {
    stopCamera()
    unsupported.value = '无法打开摄像头（可能未授权或没有摄像头），可改用下方「粘贴二维码内容」。'
  }
}

function decodeFrame() {
  if (!video || !scanning.value) return
  const width = video.videoWidth
  const height = video.videoHeight
  if (!width || !height) return
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return
  context.drawImage(video, 0, 0, width, height)
  const image = context.getImageData(0, 0, width, height)
  const code = jsQR(image.data, width, height, { inversionAttempts: 'attemptBoth' })
  if (!code) return
  const now = Date.now()
  // 同一张持续停在画面里时只提交一次；换下一张或隔 2 秒再扫同一张才重新提交。
  if (code.data === lastText.value && now - lastEmit < 2000) return
  lastText.value = code.data
  lastEmit = now
  emit('scan', code.data)
}

onBeforeUnmount(stopCamera)
</script>

<template>
  <section class="panel scan-panel">
    <div class="actions"><h2>扫码接收</h2><StatusPill v-if="camera" :tone="scanning ? 'good' : 'neutral'">{{ scanning ? '摄像头连续识别中' : '摄像头已开' }}</StatusPill></div>
    <p class="scan-lead">摄像头对准二维码逐张扫，同一张停在画面里只会收一次。也可把二维码内容粘贴进来。</p>

    <div class="actions action-row">
      <AppButton v-if="!camera" @click="startCamera">打开摄像头</AppButton>
      <AppButton v-else @click="stopCamera">关闭摄像头</AppButton>
      <small v-if="camera" class="muted">扫不出来就拉远、调亮或换一张角度。</small>
    </div>
    <p v-if="unsupported" class="feedback" role="alert">{{ unsupported }}</p>

    <label class="field paste-field"><span>粘贴二维码内容</span>
      <textarea v-model="manual" rows="3" placeholder="TLQ1|凭证编号|摘要|总段|本段|CRC|数据" @keydown.ctrl.enter.prevent="submitManual" />
    </label>
    <div class="actions"><AppButton :disabled="!manual.trim()" @click="submitManual">收下这一段</AppButton></div>
  </section>
</template>
