import type { Voucher } from './types'
import { meta } from './workspace'

/** 手上有整份凭证时，仍可导出 JSON 作备份；册内记录也可随时导出。 */
export function exportVoucher(voucher: Voucher) {
  const text = JSON.stringify({ workspace: meta.title, voucher }, null, 2)
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }))
  const anchor = Object.assign(document.createElement('a'), {
    href: url,
    download: meta.slug + '-' + voucher.code + '.json',
  })
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
