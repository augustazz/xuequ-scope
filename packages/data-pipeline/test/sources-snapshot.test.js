import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const sourcesDir = path.join(root, 'data', 'nanjing-2026', 'sources')

const readIfExists = (name) => (fs.existsSync(path.join(sourcesDir, name))
  ? JSON.parse(fs.readFileSync(path.join(sourcesDir, name), 'utf8'))
  : null)

const announcements = readIfExists('announcements.json')
const listings = readIfExists('listing-snapshots.json')

test('公告候选快照存在时，带有来源、抓取时间与人工核对标记', { skip: announcements === null }, () => {
  assert.equal(announcements.city, '南京')
  assert.equal(announcements.year, 2026)
  assert.ok(announcements.generatedAt, '缺少 generatedAt')
  assert.ok(Array.isArray(announcements.notices))
  assert.ok(announcements.notices.length > 0, '没有抓到公告')
  for (const notice of announcements.notices) {
    assert.ok(notice.url.startsWith('http'), `公告缺少链接：${notice.title}`)
    assert.ok(notice.title)
    assert.equal(typeof notice.needsManual, 'boolean')
    assert.ok(Array.isArray(notice.zoneCandidates))
    // 候选一律标记为 candidate，不允许被当成已核实的施教区
    for (const candidate of notice.zoneCandidates) {
      assert.equal(candidate.confidence, 'candidate')
      assert.ok(candidate.note.includes('人工核对'))
    }
  }
})

test('正式 zones.json 只包含官方文件核对过的施教区', { skip: announcements === null }, () => {
  const zones = JSON.parse(fs.readFileSync(path.join(root, 'data', 'nanjing-2026', 'zones.json'), 'utf8'))
  assert.ok(zones.length > 0)
  for (const zone of zones) {
    // 现在的 zones 只由区教育局官方文件产生：必须有来源、日期，且 verified=true
    assert.equal(zone.verified, true, `${zone.id} 应来自官方文件`)
    assert.ok(zone.source, `${zone.id} 缺来源链接`)
    assert.ok(zone.publishedAt, `${zone.id} 缺发布日期`)
  }
})

test('挂牌快照存在时，标注为挂牌价且不与成交价混用', { skip: listings === null }, () => {
  assert.equal(listings.priceKind, 'listing')
  assert.equal(listings.sourceGrade, 'official')
  assert.ok(listings.capturedAt)
  assert.ok(listings.totalListings >= 0)
  for (const community of listings.communities) {
    assert.equal(community.priceKind, 'listing')
    assert.ok(community.sampleCount >= 1)
    assert.ok(community.listingMedianTotalWan > 0)
  }
  // 抽样记录不得包含联系电话等个人信息字段
  for (const sample of listings.samples.slice(0, 50)) {
    assert.equal(sample.phone, undefined)
    assert.equal(sample.contact, undefined)
    assert.ok(sample.url.startsWith('https://njzl.njhouse.com.cn/'))
  }
})

test('第一版可用数据的 prices.json：数值合法且明确标注挂牌价（不冒充成交价）', { skip: listings === null }, () => {
  const prices = JSON.parse(fs.readFileSync(path.join(root, 'data', 'nanjing-2026', 'prices.json'), 'utf8'))
  assert.ok(prices.length > 0)
  for (const price of prices) {
    assert.ok(Number.isFinite(price.medianTotalPriceWan))
    assert.ok(Number.isFinite(price.sampleCount))
    // 没有成交接口 → 第一版用挂牌价，必须如实标注，不能伪装成成交价
    assert.equal(price.priceKind, 'listing')
    assert.match(price.source, /挂牌/)
  }
})
