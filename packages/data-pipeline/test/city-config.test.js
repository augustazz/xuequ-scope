import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  channelsFor,
  expandKeyword,
  listCities,
  loadCity,
  verifiedChannel,
  channelReport,
} from '../src/city-config.js'
import { parseSchoolDirectory } from '../src/sources.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')

test('城市配置可枚举与加载', () => {
  const cities = listCities()
  assert.ok(cities.includes('nanjing'), `未找到 nanjing，实际：${cities.join(',')}`)
  const config = loadCity('nanjing')
  assert.equal(config.cityId, 'nanjing')
  assert.equal(config.city, '南京')
  assert.ok(Array.isArray(config.districts) && config.districts.length >= 10)
  assert.ok(Array.isArray(config.coreDistricts))
  assert.ok(Array.isArray(config.channels) && config.channels.length >= 5)
  assert.ok(fs.existsSync(path.join(root, config.dataset)), '配置里的数据集目录不存在')
})

test('加载不存在的城市会报错并提示可用城市', () => {
  assert.throws(() => loadCity('nowhere'), /未找到城市配置/)
})

test('每个渠道都有必需字段与合法状态', () => {
  const config = loadCity('nanjing')
  const statuses = new Set(['verified', 'no-public-api', 'manual'])
  for (const channel of config.channels) {
    assert.ok(channel.id, 'channel 缺 id')
    assert.ok(channel.label, `${channel.id} 缺 label`)
    assert.ok(channel.dataset, `${channel.id} 缺 dataset`)
    assert.ok(channel.stage, `${channel.id} 缺 stage`)
    assert.ok(statuses.has(channel.status), `${channel.id} 状态非法：${channel.status}`)
    assert.ok(channel.sourceGrade, `${channel.id} 缺 sourceGrade`)
    if (channel.status === 'verified') {
      assert.ok(channel.verifiedAt, `${channel.id} 已验证但缺 verifiedAt`)
      assert.ok(channel.measured, `${channel.id} 已验证但缺实测说明`)
    }
  }
})

test('channelsFor 默认只返回已验证渠道，可要求全部', () => {
  const config = loadCity('nanjing')
  const verified = channelsFor(config, 'prices')
  assert.ok(verified.every((c) => c.status === 'verified'))
  const all = channelsFor(config, 'prices', { includeUnverified: true })
  assert.ok(all.length > verified.length, '全量渠道应多于已验证渠道')
})

test('verifiedChannel 不会返回未验证渠道', () => {
  const config = loadCity('nanjing')
  assert.ok(verifiedChannel(config, 'njhouse-stock-listings'))
  assert.equal(verifiedChannel(config, 'nj-deal-prices'), undefined)
})

test('expandKeyword 替换占位符', () => {
  assert.equal(
    expandKeyword('{district} {year} 小学施教区', { district: '鼓楼区', year: 2026 }),
    '鼓楼区 2026 小学施教区',
  )
  assert.equal(expandKeyword('{city}名录', { city: '南京' }), '南京名录')
})

test('channelReport 带上渠道状态与说明', () => {
  const report = channelReport(loadCity('nanjing'))
  assert.ok(report.length >= 5)
  for (const item of report) {
    assert.ok(item.id && item.status && item.dataset)
  }
})

test('parseSchoolDirectory 解析玄武区格式（公办初中 连写）', () => {
  const text = [
    '序号 学校名称 学校地址 办学类型 办公电话',
    '1 南京市第九初级中学 南京市杨将军巷46号 公办初中 68550836',
    '2 南京玄武外国语学校 南京市珠江路653号 民办初中 84805971',
    '3 南京市北京东路小学 南京市北京东路47号 公办小学 85317209',
  ].join('\n')
  const { schools } = parseSchoolDirectory(text)
  assert.equal(schools.length, 3)
  assert.deepEqual(schools[0], {
    name: '南京市第九初级中学',
    address: '南京市杨将军巷46号',
    schoolType: '公办初中',
    ownership: 'public',
    levelWord: '初中',
    level: 'junior',
    hasAttendanceZone: true,
  })
  assert.equal(schools[1].ownership, 'private')
  assert.equal(schools[1].hasAttendanceZone, false)
  assert.equal(schools[2].level, 'primary')
})

test('parseSchoolDirectory 解析秦淮区格式（学段在标题小节里）', () => {
  const text = [
    '秦淮区义务教育学校名录',
    ' （一）小学',
    '序号 校名 校址 办学类型 办公电话',
    '1 南京市游府西街小学 游府西街12号 公办 025-84527066-203',
    '2 南京市夫子庙小学 校区①：瞻园路22号',
    '校区②：建康路181号 公办 025-86623190',
    ' （二）初中',
    '1 南京市钟英中学 中山南路 公办 025-86623190',
  ].join('\n')
  const { schools } = parseSchoolDirectory(text)
  const primary = schools.filter((s) => s.level === 'primary')
  const junior = schools.filter((s) => s.level === 'junior')
  assert.equal(primary.length, 2, '小学小节应识别 2 所')
  assert.equal(junior.length, 1, '初中小节应识别 1 所')
  assert.equal(junior[0].name, '南京市钟英中学')
  // 多行地址应被拼接，而不是丢掉
  const fuzimiao = schools.find((s) => s.name === '南京市夫子庙小学')
  assert.ok(fuzimiao.address.includes('建康路'), `地址未拼接：${fuzimiao.address}`)
})

test('parseSchoolDirectory 对空输入与纯说明文本返回空', () => {
  assert.deepEqual(parseSchoolDirectory('').schools, [])
  assert.deepEqual(parseSchoolDirectory('本名录仅供参考，具体以各校公告为准。').schools, [])
})

test('抓取快照存在时带渠道与时间戳', { skip: !fs.existsSync(path.join(root, 'data/nanjing-2026/sources/school-directory.json')) }, () => {
  const snapshot = JSON.parse(fs.readFileSync(path.join(root, 'data/nanjing-2026/sources/school-directory.json'), 'utf8'))
  assert.equal(snapshot.channel, 'nj-school-directory')
  assert.ok(snapshot.generatedAt)
  for (const dir of snapshot.directories) {
    assert.ok(dir.url.startsWith('http'))
    assert.ok(Array.isArray(dir.schools))
    for (const school of dir.schools) {
      assert.ok(school.name.length >= 4)
      assert.ok(['public', 'private'].includes(school.ownership))
      assert.ok(['primary', 'junior'].includes(school.level))
    }
  }
})
