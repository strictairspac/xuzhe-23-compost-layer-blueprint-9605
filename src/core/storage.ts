import { meta } from './workspace'
import type { State } from './types'

const key = meta.slug + ':workspace:v1'

/** 兼容旧快照：缺的新集合补空数组；旧签发凭证按 runId 派生展示编号。 */
function normalize(data: State): State {
  return {
    items: data.items,
    runs: data.runs,
    handoffs: data.handoffs.map(handoff => ({
      ...handoff,
      code: handoff.code && /^[A-Z0-9]{8}$/.test(handoff.code) ? handoff.code : handoff.runId.slice(0, 8).toUpperCase(),
    })),
    receipts: Array.isArray(data.receipts) ? data.receipts.filter(receipt => receipt && typeof receipt.code === 'string') : [],
    scan: Array.isArray(data.scan)
      ? data.scan
        .filter(session => session && typeof session.code === 'string' && Number.isInteger(session.total) && session.chunks)
        .map(session => ({ ...session, bad: Array.isArray(session.bad) ? session.bad : [] }))
      : [],
    conflicts: Array.isArray(data.conflicts) ? data.conflicts.filter(conflict => conflict && typeof conflict.code === 'string') : [],
    role: data.role,
  }
}

export function readState(): State | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!data || !Array.isArray(data.items) || !Array.isArray(data.runs) || !Array.isArray(data.handoffs)) return
    if (!['operator', 'reviewer', 'reader'].includes(data.role)) return
    return normalize(data)
  } catch {
    return undefined
  }
}

export function writeState(state: State) {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存本次更改，请释放存储空间后重试，或先导出交接凭证。'
  }
}
