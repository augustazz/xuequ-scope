/**
 * 施教区附件解析：区教育局常把"施教区一览表"作为 .doc / .docx 附件发布。
 *
 * 已核实（2026-12-15）：
 *   - 建邺区 2026 小学：附件1.docx 是「序号 / 学校 / 施教区」三列表格，含小区名；
 *   - 栖霞区 2026 小学/初中：附件 .doc（Word 97）是「学校 / 施教区范围」两列表格；
 *   - 秦淮区 2024 初中：正文 HTML 表格，形如「南京市钟英中学 → 对口小学列表」。
 *
 * 解析只做结构化抽取，不猜测：抽不出的条目一律丢弃并记录原因，
 * 由调用方决定是否标 needsManual。
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { inflateRawSync } from 'node:zlib'

/** 学校名常见结尾。 */
const SCHOOL_SUFFIX = /(小学|中学|学校|校区|分校|小学部|初中部|幼儿园|一贯制)$/

/** 施教区范围的特征词（道路/边界/小区/社区）。 */
const RANGE_HINT = /(以东|以西|以南|以北|路|街|巷|道|号|村|社区|小区|花园|苑|园|广场|公寓|大厦|新村|家园|片区|所辖)/

const isSchoolName = (text) => {
  const value = String(text ?? '').replace(/\s+/g, '').trim()
  if (value.length < 4 || value.length > 40) return false
  if (!SCHOOL_SUFFIX.test(value)) return false
  // 排除明显的非校名
  if (/^(学校|学校名称|施教区|序号|合计)$/.test(value)) return false
  return true
}

const isRangeText = (text) => {
  const value = String(text ?? '').replace(/\s+/g, '').trim()
  if (value.length < 4) return false
  if (isSchoolName(value)) return false
  return RANGE_HINT.test(value)
}

/**
 * 从 .docx 中抽取段落文本（含表格单元格）。
 * @param {string} buffer docx 文件内容
 * @returns {string[]} 段落文本，按文档顺序
 */
export function readDocxParagraphs(buffer) {
  // docx 是 zip；这里用最小实现避免引入依赖：找 word/document.xml 并解压。
  const paragraphs = []
  const xml = unzipEntry(buffer, 'word/document.xml')
  if (!xml) return paragraphs
  for (const match of xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)) {
    const runs = [...match[0].matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)].map((r) => r[1])
    const text = runs.join('').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim()
    if (text) paragraphs.push(text)
  }
  return paragraphs
}

/**
 * 读取 zip 中一个条目（仅支持 stored/deflate，docx 均为此两类）。
 * @param {Buffer} buffer zip 内容
 * @param {string} name 条目名
 */
export function unzipEntry(buffer, name) {
  const buf = Buffer.from(buffer)
  const target = Buffer.from(name)
  // 本地文件头签名 0x04034b50
  let offset = 0
  while (offset + 30 <= buf.length) {
    if (buf.readUInt32LE(offset) !== 0x04034b50) break
    const method = buf.readUInt16LE(offset + 8)
    const compressedSize = buf.readUInt32LE(offset + 18)
    const nameLen = buf.readUInt16LE(offset + 26)
    const extraLen = buf.readUInt16LE(offset + 28)
    const nameStart = offset + 30
    const entryName = buf.subarray(nameStart, nameStart + nameLen).toString('utf8')
    const dataStart = nameStart + nameLen + extraLen
    if (entryName === name) {
      const data = buf.subarray(dataStart, dataStart + compressedSize)
      if (method === 0) return data.toString('utf8')
      if (method === 8) return inflateRawSync(data).toString('utf8')
      return null
    }
    offset = dataStart + compressedSize
  }
  return null
}

/**
 * 把「序号 / 学校 / 施教区」三列或「学校 / 范围」两列的行还原为成对记录。
 *
 * 支持两种输入：
 *   - docx 段落数组（含序号列与表头）；
 *   - 纯文本行（doc 转换后的文本）。
 *
 * @param {string[]} lines
 * @returns {{pairs: Array<{schoolName: string, scopeText: string}>, skipped: string[]}}
 */
export function pairSchoolsWithRanges(lines) {
  const cleaned = []
  for (const raw of lines ?? []) {
    const line = String(raw ?? '').replace(/\s+/g, ' ').trim()
    if (!line) continue
    // 表头、附件声明、纯序号
    if (/^(附件\d*[:：]?|序号|学\s*校|学 校|施\s*教\s*区|施教区范围|施 教 区 范 围)$/.test(line)) continue
    if (/^\d{1,3}$/.test(line)) continue
    cleaned.push(line)
  }

  const pairs = []
  const skipped = []
  let pendingSchool = null
  let pendingRange = null

  /** 把待定的学校名与范围收尾成一条记录。 */
  const flush = () => {
    if (pendingSchool && pendingRange) {
      pairs.push({ schoolName: pendingSchool, scopeText: pendingRange })
    } else if (pendingSchool) {
      skipped.push(`${pendingSchool}（无可识别的施教区范围）`)
    } else if (pendingRange) {
      skipped.push(`（范围无对应学校）${pendingRange.slice(0, 30)}`)
    }
    pendingSchool = null
    pendingRange = null
  }

  const isNameFragment = (line) => (
    line.length >= 2 && line.length <= 12
    && /^[\u4e00-\u9fa5（）()]+$/.test(line)
    && !RANGE_HINT.test(line)
  )

  for (const line of cleaned) {
    // 学校名（含"（小学部）""校区"这类后缀行）
    if (isSchoolName(line)) {
      if (pendingSchool && pendingRange) flush()
      else if (pendingSchool) {
        // 连续两行学校名：前一个没有范围，记为跳过
        skipped.push(`${pendingSchool}（无可识别的施教区范围）`)
      }
      pendingSchool = line
      continue
    }

    // 校名后缀行：（小学部）、高庙路校区、亚东校区…
    if (pendingSchool && !pendingRange && isNameFragment(line) && /（|）|校区|部/.test(line)) {
      pendingSchool += line
      continue
    }

    if (pendingSchool && !pendingRange && isRangeText(line)) {
      pendingRange = line
      flush()
      continue
    }

    // 校名被拆成两行（如"南京市" + "太阳城小学"）：先存片段，遇到学校名再拼接
    if (!pendingSchool && isNameFragment(line)) {
      pendingSchool = line
      continue
    }
    if (pendingSchool && !pendingRange && isNameFragment(line)) {
      pendingSchool += line
      continue
    }

    // 其它内容（政策句子等）：结束当前记录
    if (pendingSchool || pendingRange) flush()
  }
  flush()

  return { pairs, skipped }
}

/**
 * 用 macOS 的 textutil 把 .doc（Word 97）转成文本。
 * 非 macOS 或转换失败时返回 null，由调用方标记 needsManual。
 * @param {Buffer} buffer doc 文件内容
 */
export function readDocViaTextutil(buffer) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zone-doc-'))
  const docPath = path.join(tmpDir, 'in.doc')
  const txtPath = path.join(tmpDir, 'out.txt')
  try {
    fs.writeFileSync(docPath, buffer)
    execFileSync('/usr/bin/textutil', ['-convert', 'txt', docPath, '-output', txtPath], { stdio: 'ignore' })
    const text = fs.readFileSync(txtPath, 'utf8')
    return text.split('\n').map((line) => line.trim()).filter(Boolean)
  } catch {
    return null
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

/**
 * 从一段公告正文里找出施教区附件链接。
 * @param {string} html
 * @param {string} baseUrl 公告页地址，用于解析相对路径
 * @returns {Array<{url: string, label: string}>}
 */
export function findZoneAttachments(html, baseUrl) {
  const result = []
  const seen = new Set()
  // 有些区把附件命名成"附件1.docx"，名字里不含"施教区"，
  // 因此这里收集全部文档附件，由调用方解析后按内容判断是否为施教区表。
  for (const match of String(html ?? '').matchAll(/href="([^"]+\.(?:doc|docx|pdf|xls|xlsx))"[^>]*>([^<]{0,120})/gi)) {
    const href = match[1]
    const label = match[2].replace(/\s+/g, ' ').trim()
    const url = new URL(href, baseUrl).toString()
    if (seen.has(url)) continue
    seen.add(url)
    result.push({ url, label })
  }
  return result
}
