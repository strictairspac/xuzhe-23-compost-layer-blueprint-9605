import qrcode from 'qrcode-generator'

/**
 * 交接帧内容只含 ASCII（编号、摘要、段号、CRC 与 base64url），
 * 因此按 Byte 模式编码即可，扫描端还原文字不会走样。
 */
export function frameSvg(text: string, cellSize = 4): string {
  const qr = qrcode(0, 'M')
  qr.addData(text, 'Byte')
  qr.make()
  return qr.createSvgTag({ cellSize, margin: 2, scalable: true })
}
