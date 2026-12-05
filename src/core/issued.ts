import type { State, Voucher } from './types'
import { createVoucher } from './voucher'

/** 持证端：从已签发的交接记录还原凭证；旧数据没有编号时按 runId 派生。 */
export function handoffVoucher(state: State, runId: string): Voucher | undefined {
  const handoff = state.handoffs.find(item => item.runId === runId)
  const run = state.runs.find(item => item.id === runId)
  if (!handoff || !run) return undefined
  return createVoucher(run, handoff)
}
