import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate'

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

function rotate(value: number, bits: number) {
  return (value >>> bits) | (value << (32 - bits))
}

/** 同步 SHA-256，用于对凭证正文做稳定摘要（离线站点无需异步加密接口）。 */
export function sha256(text: string): string {
  const source = new TextEncoder().encode(text)
  const width = ((source.length + 9 + 63) >> 6) << 6
  const padded = new Uint8Array(width)
  padded.set(source)
  padded[source.length] = 0x80
  const view = new DataView(padded.buffer)
  const bits = source.length * 8
  view.setUint32(width - 8, Math.floor(bits / 0x100000000), false)
  view.setUint32(width - 4, bits >>> 0, false)

  let [a, b, c, d, e, f, g, h] = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]
  const words = new Uint32Array(64)
  for (let offset = 0; offset < width; offset += 64) {
    for (let i = 0; i < 16; i++) words[i] = view.getUint32(offset + i * 4, false)
    for (let i = 16; i < 64; i++) {
      const s0 = rotate(words[i - 15], 7) ^ rotate(words[i - 15], 18) ^ (words[i - 15] >>> 3)
      const s1 = rotate(words[i - 2], 17) ^ rotate(words[i - 2], 19) ^ (words[i - 2] >>> 10)
      words[i] = (words[i - 16] + s0 + words[i - 7] + s1) >>> 0
    }
    let [aa, bb, cc, dd, ee, ff, gg, hh] = [a, b, c, d, e, f, g, h]
    for (let i = 0; i < 64; i++) {
      const s1 = rotate(ee, 6) ^ rotate(ee, 11) ^ rotate(ee, 25)
      const choose = (ee & ff) ^ (~ee & gg)
      const t1 = (hh + s1 + choose + K[i] + words[i]) >>> 0
      const s0 = rotate(aa, 2) ^ rotate(aa, 13) ^ rotate(aa, 22)
      const majority = (aa & bb) ^ (aa & cc) ^ (bb & cc)
      const t2 = (s0 + majority) >>> 0
      hh = gg; gg = ff; ff = ee; ee = (dd + t1) >>> 0
      dd = cc; cc = bb; bb = aa; aa = (t1 + t2) >>> 0
    }
    a = (a + aa) >>> 0; b = (b + bb) >>> 0; c = (c + cc) >>> 0; d = (d + dd) >>> 0
    e = (e + ee) >>> 0; f = (f + ff) >>> 0; g = (g + gg) >>> 0; h = (h + hh) >>> 0
  }
  return [a, b, c, d, e, f, g, h].map(value => value.toString(16).padStart(8, '0')).join('')
}

let crcTable: Uint32Array | undefined

function crcLookup(): Uint32Array {
  if (crcTable) return crcTable
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let value = n
    for (let k = 0; k < 8; k++) value = value & 1 ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1)
    table[n] = value >>> 0
  }
  crcTable = table
  return table
}

/** 每段单独做 CRC32，扫描时就可定位坏段，不必等整份校验。 */
export function crc32(bytes: Uint8Array): string {
  const table = crcLookup()
  let value = 0xffffffff
  for (const byte of bytes) value = table[(value ^ byte) & 0xff] ^ (value >>> 8)
  return ((value ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0')
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function base64UrlToBytes(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) throw new Error('不是合法的 base64url 片段。')
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** 固定 gzip 头时间，同样的凭证总能得到同样的分片。 */
export function gzipText(text: string): Uint8Array {
  return gzipSync(strToU8(text), { mtime: 0 })
}

export function gunzipText(bytes: Uint8Array): string {
  return strFromU8(gunzipSync(bytes))
}
