import { base64UrlToBytes, bytesToBase64Url, crc32, gunzipText, gzipText, sha256 } from './codec'
import { strToU8 } from 'fflate'
import type { Handoff, ScanSession, Snapshot, Voucher } from './types'

/** 单张二维码承载的片段长度。240 个 base64url 字符在 M 级纠错下仍留有手机扫描余量。 */
export const CHUNK_SIZE = 240
export const FRAME_PREFIX = 'TLQ1'
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export type Frame = { code: string; digest: string; total: number; index: number; crc: string; data: string }
export type EncodedVoucher = { code: string; digest: string; total: number; frames: Frame[] }
export type VerifyResult = { voucher?: Voucher; digest?: string; error?: string }

const framePattern = /^TLQ1\|([A-Z0-9]{8})\|([0-9a-f]{16})\|(\d{1,2})\|(\d{1,2})\|([0-9a-f]{8})\|([A-Za-z0-9_-]{1,240})$/

/** 凭证正文一律按固定键序序列化，同一份凭证总能得到同一摘要。 */
export function voucherText(voucher: Voucher): string {
  return JSON.stringify({
    schema: voucher.schema,
    code: voucher.code,
    issuedAt: voucher.issuedAt,
    note: voucher.note,
    run: voucher.run,
  })
}

export function voucherDigest(voucher: Voucher): string {
  return sha256(voucherText(voucher))
}

export function createVoucher(run: Snapshot, handoff: Handoff): Voucher {
  return { schema: 'TLQ/v1', code: handoff.code, issuedAt: handoff.at, note: handoff.note, run }
}

/** 编号只用于现场口头核对，生成时避开已用过的编号。 */
export function freshVoucherCode(taken: string[]): string {
  const used = new Set(taken)
  for (let attempt = 0; attempt < 64; attempt++) {
    const bytes = crypto.getRandomValues(new Uint8Array(8))
    const code = Array.from(bytes, byte => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('')
    if (!used.has(code)) return code
  }
  throw new Error('无法生成新的凭证编号，请重试。')
}

export function frameText(frame: Frame): string {
  return [FRAME_PREFIX, frame.code, frame.digest, frame.total, frame.index, frame.crc, frame.data].join('|')
}

export function parseFrame(text: string): Frame | { error: string } {
  const match = framePattern.exec(text.trim())
  if (!match) return { error: '这不是本系统的交接二维码内容。' }
  const total = Number(match[3])
  const index = Number(match[4])
  if (!(total >= 1 && total <= 60) || !(index >= 1 && index <= total)) {
    return { error: '二维码段号超出范围，可能不是同一份凭证。' }
  }
  return { code: match[1]!, digest: match[2]!, total, index, crc: match[5]!, data: match[6]! }
}

export function chunkCrc(data: string): string {
  return crc32(strToU8(data))
}

export function encodeVoucher(voucher: Voucher): EncodedVoucher {
  const text = voucherText(voucher)
  const digest = sha256(text)
  const payload = bytesToBase64Url(gzipText(text))
  const total = Math.max(1, Math.ceil(payload.length / CHUNK_SIZE))
  if (total > 60) throw new Error('凭证内容过长，无法拆分为二维码。')
  const frames: Frame[] = []
  for (let index = 1; index <= total; index++) {
    const data = payload.slice((index - 1) * CHUNK_SIZE, index * CHUNK_SIZE)
    frames.push({ code: voucher.code, digest: digest.slice(0, 16), total, index, crc: chunkCrc(data), data })
  }
  return { code: voucher.code, digest, total, frames }
}

export function scanProgress(session: ScanSession) {
  const received: number[] = []
  const missing: number[] = []
  for (let index = 1; index <= session.total; index++) {
    if (typeof session.chunks[index] === 'string') received.push(index)
    else if (!session.bad.includes(index)) missing.push(index)
  }
  return { received, missing, bad: [...session.bad].sort((a, b) => a - b) }
}

/** 只有收齐所有段之后才解压并核对整份摘要与结构，确认无误才允许入册。 */
export function assembleVoucher(session: Pick<ScanSession, 'code' | 'digest' | 'total'>, chunks: Record<number, string>): VerifyResult {
  for (let index = 1; index <= session.total; index++) {
    if (typeof chunks[index] !== 'string') return { error: '还有未收到的段，暂不能入册。' }
  }
  let text: string
  try {
    const joined = Array.from({ length: session.total }, (_, i) => chunks[i + 1]).join('')
    text = gunzipText(base64UrlToBytes(joined))
  } catch {
    return { error: '整份凭证解压失败，请补扫校验失败的段。' }
  }
  const digest = sha256(text)
  if (digest.slice(0, 16) !== session.digest) return { error: '整份凭证摘要不一致，内容可能已被改动。' }
  let parsed: Partial<Voucher>
  try {
    parsed = JSON.parse(text) as Partial<Voucher>
  } catch {
    return { error: '整份凭证无法解析，请补扫校验失败的段。' }
  }
  if (parsed.schema !== 'TLQ/v1' || typeof parsed.code !== 'string' || parsed.code !== session.code
    || typeof parsed.issuedAt !== 'string' || typeof parsed.note !== 'string'
    || !parsed.run || typeof parsed.run !== 'object' || typeof parsed.run.id !== 'string'
    || typeof parsed.run.at !== 'string' || typeof parsed.run.scenario !== 'string'
    || !Array.isArray(parsed.run.inputs) || !parsed.run.result) {
    return { error: '凭证结构不完整，无法入册。' }
  }
  const voucher = parsed as Voucher
  if (voucherDigest(voucher) !== digest) return { error: '凭证正文与摘要不一致，内容可能已被改动。' }
  return { voucher, digest }
}
