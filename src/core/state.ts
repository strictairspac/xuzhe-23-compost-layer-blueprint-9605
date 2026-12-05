import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { readState, writeState } from './storage'
import { evaluate } from '../domain/analysis'
import { validateFields } from './validation'
import { ingestFrame } from './handoff'
import { freshVoucherCode } from './voucher'
import type { Item, Parameters, Role, ScanOutcome, Snapshot, State } from './types'

function initialState(): State {
  return { items: structuredClone(seedRecords), runs: [], handoffs: [], receipts: [], scan: [], conflicts: [], role: 'operator' }
}

export function createWorkspace() {
  let current: State = readState() ?? initialState()
  const observers = new Set<() => void>()

  /** 只有写入成功才替换内存状态；失败时保留原状态，调用方可用同一操作重试。 */
  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run: Snapshot = {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          scenario,
          parameters: { ...parameters },
          inputs: items.map(item => item.name + ' · ' + item.id),
          result: evaluate(items, parameters),
        }
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      let code: string
      try {
        code = freshVoucherCode([...current.handoffs.map(item => item.code), ...current.receipts.map(item => item.code)])
      } catch (cause) {
        return cause instanceof Error ? cause.message : '无法生成凭证编号。'
      }
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim(), code }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },
    /** 扫一段交接二维码。整份校验通过才入册；保存失败时状态不变，可重扫同一张。 */
    scan(text: string): ScanOutcome {
      if (current.role !== 'reviewer') return { status: 'invalid', message: '请切换到复核员（接班人）后扫码接收。' }
      const { outcome, next } = ingestFrame(current, text)
      if (next) {
        const error = commit(next)
        if (error) return { status: 'unsaved', message: '本次入册未保存：' + error + ' 可直接重扫同一张，不会重复入册。' }
      }
      return outcome
    },
    clearScan(code: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后操作。'
      return commit({ ...current, scan: current.scan.filter(session => session.code !== code) })
    },
  }
}

export const workspace = createWorkspace()
