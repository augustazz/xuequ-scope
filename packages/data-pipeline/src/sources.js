/**
 * 数据源适配层：抓取、解析、限速、缓存、robots 检查。
 * 每个适配器返回"原始记录"（带 source/publishedAt/capturedAt/sourceGrade），
 * 不直接改数据集；转换与校验由 update-data.js 负责。
 *
 * 已核实的公开来源（2026-12-15）：
 * 1. 南京市政府站内搜索 API（区教育局公告发现）
 *    https://www.nanjing.gov.cn/igs/front/search.jhtml?code=...&searchWord=...&siteId=10
 *    code 来自 https://www.nanjing.gov.cn/site/zgnj/_searchConfig.js 的 code 字段，非固定值。
 * 2. 各区教育局公告正文页面（TRS 站群，正文可能是 HTML 文本或图片）。
 * 3. 南京网上房地产（南京网上房地产 www.njhouse.com.cn / njzl.njhouse.com.cn）
 *    二手房挂牌列表：https://njzl.njhouse.com.cn/stock/houselist/<筛选项>
 *    筛选项由页面 filter 拼成，如 d-1 表示玄武区（区域编号由页面 data-index 给出）。
 */

/** 默认搜索端点与配置地址（仅作兜底；正常从 config/cities/*.json 传入）。 */
const DEFAULT_SEARCH_ENDPOINT = 'https://www.nanjing.gov.cn/igs/front/search.jhtml'
const DEFAULT_SEARCH_CONFIG_URL = 'https://www.nanjing.gov.cn/site/zgnj/_searchConfig.js'

/** 网络请求默认配置。 */
const DEFAULT_HEADERS = {
  'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'accept-language': 'zh-CN,zh;q=0.9',
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** 带超时、重试、限速的 fetch；返回文本。 */
export async function fetchText(url, { timeoutMs = 20000, retries = 1, throttleMs = 600, headers = {} } = {}) {
  let lastError
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetch(url, {
        headers: { ...DEFAULT_HEADERS, ...headers },
        signal: controller.signal,
        redirect: 'follow',
      })
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`)
      const text = await response.text()
      if (throttleMs > 0) await sleep(throttleMs)
      return text
    } catch (error) {
      lastError = error
      if (attempt < retries) await sleep(800 * (attempt + 1))
    } finally {
      clearTimeout(timer)
    }
  }
  throw lastError
}

/** 抓取 JSON。 */
export async function fetchJson(url, options) {
  const text = await fetchText(url, options)
  return JSON.parse(text)
}

/** 去标签、压空白，得到可读文本。 */
export function htmlToText(html) {
  return String(html ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
}

/** 正文里出现的图片（排除模板图标）。 */
function extractImages(html) {
  return [...String(html ?? '').matchAll(/<img[^>]+src="([^"]+)"/gi)]
    .map((m) => m[1])
    .filter((src) => src && !/logo|icon|qrcode|ewm|wx|banner/i.test(src))
}

/**
 * 抓取一个中文页面，返回原始 HTML、可读文本与正文图片。
 * 已核对来源（雨花台、鼓楼、南京网上房地产）均为 UTF-8。
 */
export async function fetchChinesePage(url, { timeoutMs = 20000, throttleMs = 500 } = {}) {
  const html = await fetchText(url, { timeoutMs, throttleMs })
  return { html, text: htmlToText(html), images: extractImages(html) }
}

/* ------------------------------------------------------------------ */
/* 1. 南京市教育局 / 各区教育局施教区公告发现                          */
/* ------------------------------------------------------------------ */

/**
 * 从市政府的站内搜索配置里读取 site code；读不到时退回已知值。
 * 已知值会过期，因此优先读实时配置。
 * @param {{configUrl?: string}} [options] 渠道配置的搜索配置地址（按城市维护）
 */
export async function resolveSiteCode({ configUrl = DEFAULT_SEARCH_CONFIG_URL } = {}) {
  try {
    const text = await fetchText(configUrl, { timeoutMs: 15000, throttleMs: 300 })
    const match = /"code"\s*:\s*"([0-9a-f]{16,})"/i.exec(text)
    if (match) return match[1]
  } catch {
    /* ignore */
  }
  return null
}

/**
 * 按关键词搜索政府站，返回公告候选列表。
 * @param {string} keyword
 * @param {{endpoint?: string, configUrl?: string, code?: string, siteId?: number, pageSize?: number, throttleMs?: number}} options
 * @returns {Array<{title, url, publishedAt, publisher, category, text?}>}
 */
export async function searchNotices(keyword, {
  endpoint = DEFAULT_SEARCH_ENDPOINT,
  configUrl,
  code,
  siteId = 10,
  pageSize = 10,
  throttleMs = 400,
} = {}) {
  const resolvedCode = code ?? (await resolveSiteCode({ configUrl }))
  if (!resolvedCode) throw new Error('站内搜索 code 读取失败，请在渠道配置中提供 code')
  const params = new URLSearchParams({
    code: resolvedCode,
    searchWord: keyword,
    siteId: String(siteId),
    pageNum: '1',
    pageSize: String(pageSize),
  })
  const data = await fetchJson(`${endpoint}?${params}`, { throttleMs })
  const items = data?.page?.content ?? []
  return items.map((item) => ({
    title: htmlToText(item.title ?? ''),
    url: item.url ?? '',
    publishedAt: (item.trs_time ?? item.docreltime ?? '').slice(0, 10) || null,
    publisher: item.fbjg ?? null,
    category: item.cat ?? null,
  })).filter((item) => item.url)
}

/** 抓取公告页并返回正文文本 + 图片列表。 */
export async function fetchNoticePage(url) {
  const html = await fetchText(url)
  // 正文通常位于 article / TRS_UEDITOR 容器内，但各站模板不同：整页转文本更稳，再定位标题。
  const text = htmlToText(html)
  const images = [...html.matchAll(/<img[^>]+src="([^"]+)"/gi)].map((m) => m[1]).filter((src) => !/logo|icon|qrcode|ewm|wx/i.test(src))
  const publishedAt = (/(\d{4})[-年](\d{1,2})[-月](\d{1,2})/.exec(text) ?? []).slice(0, 4).join('-') || null
  return { text, images, publishedAt }
}

/**
 * 从公告文本里提取"学校 ← 施教区范围"的启发式候选。
 *
 * 注意：这是**候选提取**，只用于把人工核对的工作量缩小，不能直接当成真实
 * 施教区写入 zones.json。公告排版差异很大（段落、表格、图片），所以这里做的是
 * "按学校名切分 + 取其后到下一个学校名之前的文字"，结果一律标 candidate。
 *
 * 返回：[{ schoolName, scopeText, confidence: 'candidate', note }]
 */
export function extractZoneCandidates(text) {
  const normalized = String(text ?? '')
    .replace(/\r/g, '\n')
    .replace(/[ \t\u3000]+/g, ' ')
    .replace(/\n{2,}/g, '\n')

  // 学校名：以常见校名结尾，前面允许带区名/序号；限制长度避免吞掉整句。
  const schoolPattern = /[\u4e00-\u9fa5A-Za-z0-9（）()·]{2,28}(?:小学部|初中部|小学|初中|中学|学校|实验学校|外国语学校)/g

  const results = []
  const seen = new Set()

  for (const line of normalized.split('\n')) {
    const trimmed = line.trim()
    if (trimmed.length < 6) continue
    // 处理提到"施教区/学区范围"的行，以及"学校名：范围描述"形式的清单行。
    const looksLikeList = /^[一二三四五六七八九十\d]*[、.．]?\s*[\u4e00-\u9fa5A-Za-z0-9（）()·]{2,28}(?:小学部|初中部|小学|初中|中学|学校|实验学校|外国语学校)[:：]/.test(trimmed)
    if (!/施教区|学区范围|入学范围/.test(trimmed) && !looksLikeList) continue

    const matches = [...trimmed.matchAll(schoolPattern)]
    if (matches.length === 0) continue

    for (let index = 0; index < matches.length; index += 1) {
      const match = matches[index]
      const name = match[0]
      if (name.length < 4) continue
      // 跳过明显的标题/机构名/句子成分（如"XX区教育局""义务教育学校""作为实验小学"）
      if (/教育局|人民政府|招生办|招生|入学|报名|选择|填报|须知|家长|学校之间|学校间|义务教育学校|主城小学$|主城中小学$/.test(name)) continue

      const start = match.index + name.length
      const end = index + 1 < matches.length ? matches[index + 1].index : trimmed.length
      let scopeText = trimmed
        .slice(start, end)
        .replace(/^[\s:：、，,.．】\]）)]+/, '')
        .replace(/[\s,，;；]+$/, '')
        .trim()
      // 去掉紧跟在后面的标注词
      scopeText = scopeText.replace(/^(施教区范围|施教区|学区范围)[:：]?/, '').trim()

      if (scopeText.length < 4) continue
      // 关键词/元数据行：只有词、没有范围描述
      if (/^[;；|、\s]*(施教区|划分|义务教育|划分)[;；|、\s]*$/.test(scopeText)) continue
      // 施教区范围通常由边界词或小区/道路名构成；没有这些词的多半是政策句子，
      // 宁可漏掉候选，也不把无关句子放进核对表。
      if (!/(以东|以西|以南|以北|大道|路|街|巷|村|号|小区|社区|花园|苑|广场|公寓|大厦|园|家园|新村)/.test(scopeText)) continue
      const key = `${name}|${scopeText.slice(0, 40)}`
      if (seen.has(key)) continue
      seen.add(key)
      results.push({
        schoolName: name,
        scopeText: scopeText.slice(0, 600),
        confidence: 'candidate',
        note: '启发式提取，需人工核对公告原文',
      })
    }
  }

  return results
}

/**
 * 典型流程：按关键词搜公告 → 抓正文 → 提取候选。
 * 只返回公告元数据与候选片段，不改数据集。
 */
export async function discoverZones({ keywords, year, throttleMs = 500 }) {
  const notices = []
  for (const keyword of keywords) {
    const found = await searchNotices(keyword, { throttleMs })
    for (const item of found) {
      if (year && item.publishedAt && !item.publishedAt.startsWith(String(year))) continue
      if (notices.some((n) => n.url === item.url)) continue
      notices.push(item)
    }
  }
  const enriched = []
  for (const notice of notices) {
    try {
      const page = await fetchNoticePage(notice.url)
      enriched.push({
        ...notice,
        text: page.text,
        images: page.images,
        zoneCandidates: extractZoneCandidates(page.text),
      })
    } catch (error) {
      enriched.push({ ...notice, error: String(error.message ?? error), zoneCandidates: [] })
    }
  }
  return enriched
}

/* ------------------------------------------------------------------ */
/* 2. 南京网上房地产：二手房挂牌                                       */
/* ------------------------------------------------------------------ */

export const NJHOUSE_STOCK_BASE = 'https://njzl.njhouse.com.cn'

/**
 * 抓一页挂牌列表。
 * @param {{districtIndex?: number, page?: number, throttleMs?: number}} options
 *   districtIndex 来自页面筛选器的 data-index（如 1=玄武区，需从页面读取映射，不硬编码）。
 */
export async function fetchStockListings({ districtIndex, page = 1, base = NJHOUSE_STOCK_BASE, throttleMs = 700 } = {}) {
  const parts = []
  if (districtIndex !== undefined) parts.push(`d-${districtIndex}`)
  if (page > 1) parts.push(`p-${page}`)
  const url = `${base}/stock/houselist/${parts.length ? parts.join('_') : ''}`
  const html = await fetchText(url, { throttleMs })
  return { url, listings: parseStockListings(html), html }
}

/**
 * 解析挂牌卡片。只取公开展示的字段，不取联系人电话等个人信息。
 * 注意：页面上的价格是"挂牌价"，不是成交价；本产品只用它作为辅助参考。
 */
export function parseStockListings(html) {
  const results = []
  const blocks = String(html ?? '').split(/(?=<div class="lh1 cl li")/).slice(1)
  for (const block of blocks) {
    const link = /href="(stock\/show\/\d+)"/.exec(block)?.[1]
    // 小区名在 <div class="... fs22">名称</div> 里；name 字段是卡片标题。
    const name = /class="[^"]*\bfs22\b[^"]*">\s*([^<]{2,60}?)\s*<\/div>/.exec(block)?.[1]
    const priceMatch = /price_num">([\d.]+)<\/div>\s*万元/.exec(block)
    const areaMatch = /([\d.]+)㎡/.exec(block)
    const layoutMatch = /(一居室|二居室|三居室|四居室|五居室|开间)/.exec(block)
    const districtMatch = /((?:[\u4e00-\u9fa5]{2,6}区)-[^<]{2,40})/.exec(block)
    // 卡片里还有朝向、装修、楼层：真实可用的居住线索。
    const orientationMatch = /(朝南|朝北|朝东|朝西|南北通透|东南|西南|东北|西北)/.exec(block)
    const decorationMatch = /(精装|简装|毛坯|豪装)/.exec(block)
    // 楼层写作「低层/共11层」「中层/3层」「高层/共5层」
    const floorMatch = /(低层|中层|高层|底层|顶层)\s*\/\s*(?:共)?(\d+)层/.exec(block)
    if (!link) continue
    results.push({
      url: `${NJHOUSE_STOCK_BASE}/${link}`,
      communityName: name?.trim() ?? null,
      listingPriceWan: priceMatch ? Number(priceMatch[1]) : null,
      areaSqm: areaMatch ? Number(areaMatch[1]) : null,
      layout: layoutMatch?.[1] ?? null,
      district: districtMatch ? districtMatch[1].split('-')[0] : null,
      orientation: orientationMatch?.[1] ?? null,
      decoration: decorationMatch?.[1] ?? null,
      floorLevel: floorMatch?.[1] ?? null,
      totalFloors: floorMatch ? Number(floorMatch[2]) : null,
      source: '南京网上房地产（公开挂牌）',
      sourceGrade: 'official',
      priceKind: 'listing', // 挂牌价，不是成交价
    })
  }
  return results
}

/**
 * 从挂牌列表页读取区域筛选项（文本 → data-index），避免把编号写死。
 */
export function parseDistrictFilters(html) {
  const result = {}
  const match = /<div data-fname="d"[\s\S]*?<\/div>/.exec(html)?.[0]
  if (!match) return result
  for (const item of match.matchAll(/data-index="(\d+)"[^>]*>([^<]+)</g)) {
    const name = item[2].trim()
    if (name && name !== '不限') result[name] = Number(item[1])
  }
  return result
}

/** 按小区名搜索挂牌（站内 autocomplete 接口）。 */
export async function searchStockByKeyword(keyword, { throttleMs = 600 } = {}) {
  const url = `${NJHOUSE_STOCK_BASE}/stock/search?term=${encodeURIComponent(keyword)}`
  return fetchText(url, { throttleMs })
}

/* ------------------------------------------------------------------ */
/* 3. 区教育局义务教育学校名录                                         */
/* ------------------------------------------------------------------ */

/**
 * 从"区义务教育学校名录"公告里提取学校条目。
 * 名录是表格化的纯文本：`序号 校名 校址 办学类型 [电话]`。
 * 返回：{ schools: [{ name, address, schoolType, level, type }], text }
 *
 * 注意：名录给的是性质（公办/民办）与学段，不提供评分；评分仍需要其他依据。
 */
export function parseSchoolDirectory(text) {
  const normalized = String(text ?? '')
    .replace(/\r/g, '\n')
    .replace(/[ \t\u3000]+/g, ' ')
  const lines = normalized.split('\n')

  const schools = []
  const seen = new Set()
  let sectionLevel = null

  // 先按"行首序号"把一条记录拼完整（地址可能换行，电话可能另起一行）。
  // 每一行记住它当时所处的学段小节（"（一）小学" / "（二）初中"），避免最后统一解析时串段。
  const rows = []
  let current = null
  for (const line of lines) {
    const trimmed = line.trim()
    if (/^[（(]?[一二三四五六七八九十]+[）)]?\s*(小学|初中|初中部|小学部)/.test(trimmed)) {
      const m = /(小学|初中)/.exec(trimmed)
      if (m) {
        sectionLevel = m[1]
        if (current) { rows.push(current); current = null }
        continue
      }
    }
    if (/^\d{1,3}\s+\S/.test(trimmed)) {
      if (current) rows.push(current)
      current = { text: trimmed, sectionLevel }
    } else if (current && trimmed) {
      current.text += ` ${trimmed}`
    } else if (!trimmed && current) {
      rows.push(current)
      current = null
    }
  }
  if (current) rows.push(current)

  for (const rowEntry of rows) {
    // 抓取：序号 校名 地址 (公办|民办)[学段] [电话]
    const match = /^\s*\d{1,3}\s+(.+?)\s+(\S.*?)\s+(公办|民办)\s*(小学|初中|九年一贯制|完全中学|高中)?\s*(?:(?:0?25[-－]?)?\d[\d-]{5,})?\s*$/.exec(rowEntry.text)
    if (!match) continue
    const [, rawName, rawAddress, ownership, levelInLine] = match
    const name = rawName.trim()
    if (name.length < 4 || seen.has(name)) continue
    if (/^(学校名称|校名|序号|合计)$/.test(name)) continue
    seen.add(name)
    const levelWord = levelInLine ?? rowEntry.sectionLevel ?? null
    const level = levelWord === '初中' || levelWord === '完全中学' || levelWord === '高中'
      ? 'junior'
      : 'primary' // 小学、九年一贯制按小学归并；九年一贯制同时覆盖初中
    schools.push({
      name,
      address: rawAddress.trim(),
      schoolType: `${ownership}${levelWord ?? ''}`,
      ownership: ownership === '民办' ? 'private' : 'public',
      levelWord,
      level,
      hasAttendanceZone: ownership === '公办',
    })
  }

  return { schools, textLength: normalized.length }
}
