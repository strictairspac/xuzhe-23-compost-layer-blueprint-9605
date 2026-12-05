import type { Receipt, ScanOutcome, ScanSession, State } from './types'
import { assembleVoucher, chunkCrc, parseFrame, scanProgress } from './voucher'

export type Ingest = { outcome: ScanOutcome; next?: State }

/**
 * 接收一段二维码。纯函数：只有调用方成功提交 next 才算真正收下，
 * 因此保存失败时原状态不变，重扫刚扫过的那张即可继续，不会重复入册。
 */
export function ingestFrame(state: State, text: string, now = new Date().toISOString()): Ingest {
  const frame = parseFrame(text)
  if ('error' in frame) return { outcome: { status: 'invalid', message: frame.error } }

  const receipt = state.receipts.find(item => item.code === frame.code)
  const session = state.scan.find(item => item.code === frame.code)
  const conflict = (existing: string, message: string): Ingest => state.conflicts.some(
    item => item.code === frame.code && item.digest === frame.digest,
  )
    ? { outcome: { status: 'conflict', message } }
    : {
      outcome: { status: 'conflict', message },
      next: { ...state, conflicts: [{ code: frame.code, digest: frame.digest, existing, at: now }, ...state.conflicts] },
    }

  if (receipt) {
    if (receipt.digest.slice(0, 16) === frame.digest) {
      return { outcome: { status: 'duplicate', message: `凭证 ${frame.code} 已入册，本次未重复记录。` } }
    }
    return conflict(receipt.digest, `凭证号 ${frame.code} 与已入册内容不一致，按冲突挂起；原凭证照常可查。`)
  }
  if (session && session.digest !== frame.digest) {
    return conflict(session.digest, `凭证号 ${frame.code} 已有一份内容不同的在收凭证，请先核对来源。`)
  }
  if (session && session.total !== frame.total) {
    return conflict(session.digest, `凭证号 ${frame.code} 的段数对不上，先核对再扫。`)
  }

  const current: ScanSession = session ?? {
    code: frame.code, digest: frame.digest, total: frame.total, chunks: {}, bad: [], updatedAt: now,
  }
  const next: ScanSession = {
    ...current,
    total: frame.total,
    chunks: { ...current.chunks },
    bad: current.bad.filter(index => index !== frame.index),
    updatedAt: now,
  }

  if (chunkCrc(frame.data) !== frame.crc) {
    delete next.chunks[frame.index]
    if (!next.bad.includes(frame.index)) next.bad.push(frame.index)
    return {
      outcome: { status: 'bad', message: `第 ${frame.index} 段校验失败，已丢弃，请单独补扫这一张。` },
      next: replaceSession(state, next),
    }
  }

  next.chunks[frame.index] = frame.data
  const progress = scanProgress(next)
  if (progress.missing.length || progress.bad.length) {
    const parts: string[] = []
    if (progress.bad.length) parts.push(`第 ${progress.bad.join('、')} 段校验失败，请补扫`)
    if (progress.missing.length) parts.push(`还差第 ${progress.missing.join('、')} 段`)
    return {
      outcome: { status: 'partial', message: `已收 ${progress.received.length}/${next.total} 段，${parts.join('；')}。` },
      next: replaceSession(state, next),
    }
  }

  const verified = assembleVoucher(next, next.chunks)
  if (!verified.voucher) {
    return {
      outcome: { status: 'invalid', message: `${verified.error ?? '整份凭证未通过校验。'} 已收的段仍保留，可清空后重扫。` },
      next: replaceSession(state, next),
    }
  }
  const entry: Receipt = { code: verified.voucher.code, digest: verified.digest!, receivedAt: now, voucher: verified.voucher }
  return {
    outcome: { status: 'complete', message: `凭证 ${entry.code} 已收齐并通过整份校验，入册成功。` },
    next: {
      ...state,
      scan: state.scan.filter(item => item.code !== entry.code),
      receipts: [entry, ...state.receipts],
    },
  }
}

function replaceSession(state: State, session: ScanSession): State {
  const exists = state.scan.some(item => item.code === session.code)
  return {
    ...state,
    scan: exists ? state.scan.map(item => item.code === session.code ? session : item) : [session, ...state.scan],
  }
}
