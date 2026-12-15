import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

import { computeDataQuality } from '../src/quality.js'

const school = (grade) => ({ sourceGrade: grade })
const community = (grade) => ({ sourceGrade: grade })
const price = (grade) => ({ sourceGrade: grade })
const zone = (verified) => ({ verified, source: verified ? 'https://example.gov.cn/a' : null })

test('全部 demo → status=demo 并给出理由', () => {
  const q = computeDataQuality({
    schools: [school('demo')],
    communities: [community('demo')],
    prices: [price('demo')],
    zones: [zone(false)],
  })
  assert.equal(q.status, 'demo')
  assert.ok(q.reasons.some((r) => r.includes('学校')))
  assert.ok(q.reasons.some((r) => r.includes('小区')))
  assert.ok(q.reasons.some((r) => r.includes('成交价')))
  assert.ok(q.reasons.some((r) => r.includes('已核对 0/1')))
})

test('学校真实但施教区未核对 → partial', () => {
  const q = computeDataQuality({
    schools: [school('official')],
    communities: [community('official')],
    prices: [price('official')],
    zones: [zone(false)],
  })
  assert.equal(q.status, 'partial')
  assert.deepEqual(q.reasons, ['施教区已核对 0/1'])
})

test('全部真实且施教区已核对 → verified', () => {
  const q = computeDataQuality({
    schools: [school('official')],
    communities: [community('official')],
    prices: [price('official')],
    zones: [zone(true)],
  })
  assert.equal(q.status, 'verified')
  assert.deepEqual(q.reasons, [])
  assert.equal(q.allZonesVerified, true)
})

test('价格是 demo 但学校/小区真实 → partial，不冒充 verified', () => {
  const q = computeDataQuality({
    schools: [school('official')],
    communities: [community('official')],
    prices: [price('demo')],
    zones: [zone(true)],
  })
  assert.equal(q.status, 'partial')
  assert.ok(q.reasons.some((r) => r.includes('成交价')))
})

test('三类全是 demo → demo', () => {
  const q = computeDataQuality({
    schools: [school('demo')],
    communities: [community('demo')],
    prices: [price('demo')],
    zones: [zone(false)],
  })
  assert.equal(q.status, 'demo')
})

test('缺成交价 → partial', () => {
  const q = computeDataQuality({
    schools: [school('official')],
    communities: [community('official')],
    prices: [{ sourceGrade: undefined }],
    zones: [zone(true)],
  })
  assert.equal(q.status, 'partial')
  assert.ok(q.reasons.some((r) => r.includes('缺少成交价')))
})

test('没有施教区数据时不算 verified', () => {
  const q = computeDataQuality({
    schools: [school('official')],
    communities: [community('official')],
    prices: [price('official')],
    zones: [],
  })
  assert.equal(q.status, 'partial')
  assert.equal(q.allZonesVerified, false)
})

test('当前南京快照为 verified（学校/施教区/小区均来自官方来源）', () => {
  const snapshot = JSON.parse(
    fs.readFileSync(new URL('../../../data/nanjing-2026/snapshot.json', import.meta.url), 'utf8'),
  )
  assert.equal(snapshot.metadata.dataQuality.status, 'verified')
  assert.deepEqual(snapshot.metadata.dataQuality.reasons, [])
  assert.equal(snapshot.metadata.dataQuality.allZonesVerified, true)
})
