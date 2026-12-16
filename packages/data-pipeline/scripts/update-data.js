/**
 * 数据更新流程（由 config/cities/<cityId>.json 驱动）。
 *
 * 只使用城市配置里 `status: "verified"` 的渠道；其余渠道在报告中标记为跳过。
 * 自动抓取结果写入 data/<city>-<year>/sources/，不改正式数据：
 *   - 施教区公告 → announcements.json（候选，需人工核对后写 zones.json）
 *   - 学校名录   → school-directory.json（名称/地址/性质，供人工补评分）
 *   - 挂牌       → listing-snapshots.json（挂牌价，永不覆盖成交价 prices.json）
 *
 * 用法：
 *   node scripts/update-data.js all [--city nanjing]
 *   node scripts/update-data.js announcements|listings|schools
 *   node scripts/update-data.js import-deals <prices.csv>
 *   node scripts/update-data.js validate|snapshot
 *   node scripts/update-data.js channels        # 打印渠道清单与状态
 *   node scripts/update-data.js announce-schools  # 抓学校名录
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

import {
  fetchChinesePage,
  fetchStockListings,
  parseDistrictFilters,
  parseStockListings,
  parseSchoolDirectory,
  resolveSiteCode,
  searchNotices,
  extractZoneCandidates,
} from '../src/sources.js'
import { parseCsv, pricesFromCsv, validateDataset } from '../../core/src/index.js'
import { listCities, loadCity, channelsFor, expandKeyword, channelReport } from '../src/city-config.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const stamp = () => new Date().toISOString()

/** 解析 CLI：支持 `--city nanjing`、`--pages N`、`--districts 区名...`。 */
function parseArgs(argv) {
  const args = { _: [], flags: {} }
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (token === '--city') {
      args.flags.city = argv[i + 1]
      i += 1
    } else if (token === '--pages') {
      args.flags.pages = Number(argv[i + 1])
      i += 1
    } else if (token === '--districts') {
      args.flags.districts = []
      while (argv[i + 1] && !argv[i + 1].startsWith('--')) {
        args.flags.districts.push(argv[i + 1])
        i += 1
      }
    } else {
      args._.push(token)
    }
  }
  return args
}

const cli = parseArgs(process.argv.slice(2))
const command = cli._[0] ?? 'all'
const cityId = cli.flags.city ?? 'nanjing'

const config = loadCity(cityId)
const dataDir = path.join(root, config.dataset)
const sourcesDir = path.join(dataDir, 'sources')
const city = config.city
const year = config.year

const readJson = (file, fallback) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}
const writeJson = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`)
}

/* ------------------------------------------------------------------ */
/* 0. 渠道清单                                                         */
/* ------------------------------------------------------------------ */

function showChannels() {
  const report = channelReport(config)
  console.log(`城市：${city}（${config.cityId}）  数据集：${config.dataset}`)
  console.log(`已验证渠道 ${report.filter((c) => c.status === 'verified').length} / 共 ${report.length}`)
  for (const item of report) {
    console.log(`- [${item.status}] ${item.id}  (${item.dataset}/${item.stage})`)
    console.log(`    ${item.label} · ${item.operator}`)
    if (item.endpoint) console.log(`    ${item.endpoint}`)
    if (item.note) console.log(`    ${item.note}`)
  }
  console.log('\n脚本只会调用 status=verified 的渠道；no-public-api/manual 渠道走人工导入。')
}

/* ------------------------------------------------------------------ */
/* 1. 施教区公告                                                        */
/* ------------------------------------------------------------------ */

function noticeKeywords() {
  const channel = channelsFor(config, 'zones').find((c) => c.kind === 'notice-index')
  if (!channel) return []
  const keywords = []
  for (const district of config.coreDistricts ?? config.districts ?? []) {
    for (const template of channel.keywords ?? []) {
      keywords.push(expandKeyword(template, { district, year, city }))
    }
  }
  return keywords
}

async function updateAnnouncements() {
  const indexChannel = channelsFor(config, 'zones').find((c) => c.kind === 'notice-index')
  if (!indexChannel) {
    console.log('跳过公告：没有已验证的公告发现渠道')
    return { notices: 0, manual: 0, failures: 0 }
  }
  console.log(`[公告] 渠道 ${indexChannel.id} · ${indexChannel.label}`)
  const code = await resolveSiteCode(indexChannel)
  console.log(`  站内搜索 code: ${code}`)

  const notices = []
  const seen = new Set()
  const failures = []

  for (const keyword of noticeKeywords()) {
    try {
      const found = await searchNotices(keyword, {
        endpoint: indexChannel.endpoint,
        configUrl: indexChannel.configUrl,
        code,
        siteId: indexChannel.params?.siteId ?? 10,
        pageSize: indexChannel.params?.pageSize ?? 8,
        throttleMs: indexChannel.rateLimitMs ?? 350,
      })
      for (const item of found) {
        if (seen.has(item.url)) continue
        if (year && item.publishedAt && !item.publishedAt.startsWith(String(year))) continue
        seen.add(item.url)
        notices.push({ ...item, keyword })
      }
    } catch (error) {
      failures.push({ keyword, error: String(error.message ?? error) })
    }
  }
  console.log(`  搜索到 ${year} 年候选公告 ${notices.length} 条`)

  const enriched = []
  for (const notice of notices) {
    try {
      const page = await fetchChinesePage(notice.url, { throttleMs: 500 })
      const candidates = extractZoneCandidates(page.text)
      const imageOnly = candidates.length === 0 && page.images.length > 0
      enriched.push({
        ...notice,
        textLength: page.text.length,
        images: page.images.slice(0, 8),
        zoneCandidates: candidates,
        needsManual: imageOnly || candidates.length === 0,
        extractedAt: stamp(),
      })
    } catch (error) {
      failures.push({ url: notice.url, error: String(error.message ?? error) })
    }
  }

  writeJson(path.join(sourcesDir, 'announcements.json'), {
    city,
    year,
    generatedAt: stamp(),
    channel: indexChannel.id,
    note: '施教区公告候选：自动抓取，需人工核对；不直接写入 zones.json。',
    failures,
    notices: enriched,
  })
  const manual = enriched.filter((n) => n.needsManual).length
  console.log(`  写入 sources/announcements.json（${enriched.length} 条，需人工 ${manual}，失败 ${failures.length}）`)
  return { notices: enriched.length, manual, failures: failures.length }
}

/* ------------------------------------------------------------------ */
/* 2. 学校名录                                                          */
/* ------------------------------------------------------------------ */

async function updateSchoolDirectory() {
  const channel = channelsFor(config, 'schools').find((c) => c.kind === 'school-directory')
  if (!channel) {
    console.log('跳过学校名录：没有已验证渠道')
    return { notices: 0, schools: 0, failures: 0 }
  }
  console.log(`[学校名录] 渠道 ${channel.id} · ${channel.label}`)

  // 通过公告搜索找各区的"义务教育学校名录"
  const notices = []
  const seen = new Set()
  const selectedDistricts = cli.flags.districts ?? config.coreDistricts ?? config.districts ?? []
  for (const district of selectedDistricts) {
    for (const template of channel.queries ?? ['{district} {year} 义务教育学校名录']) {
      const keyword = expandKeyword(template, { district, year, city })
      try {
        const found = await searchNotices(keyword, {
          endpoint: channel.endpoint,
          configUrl: channel.configUrl,
          siteId: channel.params?.siteId ?? 10,
          pageSize: channel.params?.pageSize ?? 6,
          throttleMs: channel.rateLimitMs ?? 400,
        })
        for (const item of found) {
          if (seen.has(item.url)) continue
          if (!/名录/.test(item.title)) continue
          // 搜索结果可能来自其他区：只收标题里带有该区名的名录公告，
          // 并以标题里的区名为准，避免把别的区挂到循环变量上。
          if (!item.title.includes(district)) continue
          seen.add(item.url)
          notices.push({ ...item, district, keyword })
        }
      } catch (error) {
        /* 单区失败忽略，最后统一报 */
      }
    }
  }
  console.log(`  找到名录公告 ${notices.length} 条`)

  const directories = []
  for (const notice of notices) {
    try {
      const page = await fetchChinesePage(notice.url, { throttleMs: channel.rateLimitMs ?? 500 })
      const parsed = parseSchoolDirectory(page.text)
      directories.push({
        district: notice.district,
        title: notice.title,
        url: notice.url,
        publishedAt: notice.publishedAt,
        schools: parsed.schools,
        imageCount: page.images.length,
        needsManual: parsed.schools.length === 0,
        capturedAt: stamp(),
      })
      console.log(`  - ${notice.district} ${notice.title.slice(0, 30)} → ${parsed.schools.length} 所`)
    } catch (error) {
      console.log(`  - 失败 ${notice.url}: ${error.message}`)
    }
  }

  const directoryPath = path.join(sourcesDir, 'school-directory.json')
  const previous = readJson(directoryPath, { directories: [] })
  const mergedDirectories = new Map((previous.directories ?? []).map((directory) => [directory.url, directory]))
  for (const directory of directories) mergedDirectories.set(directory.url, directory)
  writeJson(directoryPath, {
    city,
    year,
    generatedAt: stamp(),
    channel: channel.id,
    note: '区教育局义务教育学校名录：名称、地址、办学类型；不含评分。',
    districts: selectedDistricts,
    directories: [...mergedDirectories.values()],
  })
  const total = directories.reduce((sum, d) => sum + d.schools.length, 0)
  // 与正式 schools.json 做对照，产出差异报告（只读，不改正式数据）
  try {
    execFileSync(process.execPath, [path.join(root, 'packages', 'data-pipeline', 'scripts', 'compare-directory.js')], { stdio: 'inherit' })
  } catch (error) {
    console.log('  对照脚本失败（不影响抓取结果）:', error.message)
  }
  return { notices: directories.length, schools: total, failures: 0 }
}

/* ------------------------------------------------------------------ */
/* 3. 挂牌价                                                            */
/* ------------------------------------------------------------------ */

async function updateListings() {
  const channel = channelsFor(config, 'prices').find((c) => c.kind === 'listing-browse')
  if (!channel) {
    console.log('跳过挂牌：没有已验证渠道')
    return { listings: 0, communities: 0, failures: 0 }
  }
  console.log(`[挂牌] 渠道 ${channel.id} · ${channel.label}`)

  const base = await fetchChinesePage(`${channel.endpoint}/stock`, { throttleMs: channel.rateLimitMs ?? 700 })
  const districts = parseDistrictFilters(base.html)
  console.log('  区域编号:', JSON.stringify(districts))

  const configuredDistricts = config.coreDistricts ?? config.districts ?? []
  const listingDistricts = configuredDistricts.flatMap((name) =>
    name === '江北新区（浦口区）' ? ['浦口区'] : [name])
  const wanted = [...new Set(listingDistricts)].filter((name) => districts[name] !== undefined)
  const maxPages = cli.flags.pages ?? channel.pagesPerDistrict ?? 2
  const listings = []
  const failures = []

  for (const district of wanted) {
    for (let page = 1; page <= maxPages; page += 1) {
      try {
        const result = await fetchStockListings({
          districtIndex: districts[district],
          page,
          base: channel.endpoint,
          throttleMs: channel.rateLimitMs ?? 800,
        })
        listings.push(...result.listings)
        if (result.listings.length === 0) break
      } catch (error) {
        failures.push({ district, page, error: String(error.message ?? error) })
      }
    }
    console.log(`  - ${district}: ${listings.filter((l) => l.district === district).length} 条`)
  }

  // 聚合：每个小区给出挂牌中位总价/单价与样本数
  const byCommunity = new Map()
  for (const item of listings) {
    if (!item.communityName || !Number.isFinite(item.listingPriceWan)) continue
    const key = `${item.district ?? ''}|${item.communityName}`
    if (!byCommunity.has(key)) {
      byCommunity.set(key, { district: item.district, communityName: item.communityName, samples: [] })
    }
    byCommunity.get(key).samples.push(item)
  }
  const median = (values) => {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b)
    if (sorted.length === 0) return null
    return sorted.length % 2
      ? sorted[(sorted.length - 1) / 2]
      : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
  }
  const communities = [...byCommunity.values()].map((entry) => {
    const unitPrices = entry.samples
      .filter((s) => Number.isFinite(s.areaSqm) && s.areaSqm > 0)
      .map((s) => (s.listingPriceWan * 10000) / s.areaSqm)
    return {
      district: entry.district,
      communityName: entry.communityName,
      listingMedianTotalWan: Math.round((median(entry.samples.map((s) => s.listingPriceWan)) ?? 0) * 10) / 10,
      listingMedianUnitPriceYuan: Math.round(median(unitPrices) ?? 0) || null,
      sampleCount: entry.samples.length,
      priceKind: 'listing',
    }
  }).sort((a, b) => b.sampleCount - a.sampleCount)

  writeJson(path.join(sourcesDir, 'listing-snapshots.json'), {
    city,
    capturedAt: stamp(),
    channel: channel.id,
    source: channel.label,
    sourceUrl: `${channel.endpoint}/stock`,
    sourceGrade: channel.sourceGrade,
    priceKind: 'listing',
    note: channel.note,
    totalListings: listings.length,
    failures,
    communities,
    samples: listings.slice(0, 800),
  })
  console.log(`  挂牌 ${listings.length} 条，聚合小区 ${communities.length} 个（失败 ${failures.length}）`)
  return { listings: listings.length, communities: communities.length, failures: failures.length }
}

/* ------------------------------------------------------------------ */
/* 4. 导入成交价 / 校验 / 快照                                          */
/* ------------------------------------------------------------------ */

function importDeals(file) {
  console.log(`[成交价] 导入 CSV：${file}`)
  const text = fs.readFileSync(file, 'utf8')
  const rows = parseCsv(text)
  const incoming = pricesFromCsv(text)
  const current = readJson(path.join(dataDir, 'prices.json'), [])
  const byKey = new Map(current.map((item) => [`${item.communityId}|${item.month}`, item]))
  for (const price of incoming) {
    if (!price.communityId || !price.month) continue
    byKey.set(`${price.communityId}|${price.month}`, {
      ...price,
      source: price.source || `导入：${path.basename(file)}`,
      sourceGrade: price.sourceGrade || 'public',
      capturedAt: price.capturedAt || stamp().slice(0, 10),
    })
  }
  writeJson(
    path.join(dataDir, 'prices.json'),
    [...byKey.values()].sort((a, b) => String(b.month).localeCompare(String(a.month))),
  )
  console.log(`  解析 ${rows.length} 行；prices.json 现有 ${byKey.size} 条`)
  return { rows: rows.length }
}

function loadDataset() {
  const read = (name) => readJson(path.join(dataDir, name), [])
  return {
    metadata: readJson(path.join(dataDir, 'metadata.json'), {}),
    schools: read('schools.json'),
    zones: read('zones.json'),
    communities: read('communities.json'),
    prices: read('prices.json'),
  }
}

function validate() {
  const report = validateDataset(loadDataset())
  console.log(`校验：${report.ok ? '通过' : '失败'}（错误 ${report.errors.length}，警告 ${report.warnings.length}）`)
  for (const error of report.errors) console.log('  ERROR', error)
  for (const warning of report.warnings.slice(0, 10)) console.log('  WARN ', warning)
  if (report.warnings.length > 10) console.log(`  ... 另有 ${report.warnings.length - 10} 条警告`)
  return report.ok
}

function rebuildSnapshot() {
  execFileSync(process.execPath, [path.join(root, 'packages', 'data-pipeline', 'scripts', 'build-snapshot.js')], { stdio: 'inherit' })
}

async function main() {
  if (command === 'channels') {
    showChannels()
    return
  }
  if (command === 'announcements') {
    await updateAnnouncements()
  } else if (command === 'listings') {
    await updateListings()
  } else if (command === 'schools' || command === 'announce-schools') {
    await updateSchoolDirectory()
  } else if (command === 'import-deals') {
    const file = cli._[1]
    if (!file) throw new Error('用法：node scripts/update-data.js import-deals <prices.csv>')
    importDeals(file)
  } else if (command === 'validate') {
    if (!validate()) process.exitCode = 1
  } else if (command === 'snapshot') {
    rebuildSnapshot()
  } else if (command === 'all') {
    const announcements = await updateAnnouncements()
    const schools = await updateSchoolDirectory()
    const listings = await updateListings()
    // 把挂牌抓取结果提升为第一版可用数据（真实小区+挂牌价），再校验与重建快照
    // 施教区来自官方附件（Python 解析），再由 Python 把学校/施教区/小区提升为正式数据集
    execFileSync('python3', [path.join(root, 'packages', 'data-pipeline', 'scripts', 'fetch_zones.py')], { stdio: 'inherit' })
    execFileSync('python3', [path.join(root, 'packages', 'data-pipeline', 'scripts', 'promote_real.py')], { stdio: 'inherit' })
    const ok = validate()
    rebuildSnapshot()
    console.log('\n完成：', JSON.stringify({
      city,
      notices: announcements.notices,
      needsManual: announcements.manual,
      directorySchools: schools.schools,
      listings: listings.listings,
      communities: listings.communities,
      failures: announcements.failures + schools.failures + listings.failures,
      validation: ok ? 'ok' : 'failed',
    }))
    if (!ok) process.exitCode = 1
  } else {
    console.log('用法：node scripts/update-data.js [all|channels|announcements|schools|listings|import-deals <csv>|validate|snapshot] [--city <id>] [--pages N]')
    console.log(`可用城市：${listCities().join('、')}`)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
