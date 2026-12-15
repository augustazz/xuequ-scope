/**
 * 城市数据源配置装载器。
 *
 * 约定：每个城市一份 `config/cities/<cityId>.json`，记录
 *   - districts / coreDistricts
 *   - channels[]：每个渠道的 id、对应数据集、阶段、验证状态、endpoint、参数、字段
 * 脚本只使用 `status === "verified"` 的渠道；其余在报告里列为跳过。
 * 新增城市只需复制配置并替换 endpoint，不改脚本代码。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const citiesDir = path.join(root, 'config', 'cities')

/** 列出可用城市 id。 */
export function listCities() {
  if (!fs.existsSync(citiesDir)) return []
  return fs
    .readdirSync(citiesDir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => file.replace(/\.json$/, ''))
    .sort()
}

/** 读取一个城市的配置。 */
export function loadCity(cityId) {
  const file = path.join(citiesDir, `${cityId}.json`)
  if (!fs.existsSync(file)) {
    throw new Error(`未找到城市配置：${cityId}（可用：${listCities().join('、') || '无'}）`)
  }
  const config = JSON.parse(fs.readFileSync(file, 'utf8'))
  config.configPath = path.relative(root, file)
  return config
}

/** 取某个数据集的渠道，按状态过滤（默认只要 verified）。 */
export function channelsFor(config, dataset, { includeUnverified = false } = {}) {
  return (config.channels ?? []).filter((channel) => {
    if (dataset && channel.dataset !== dataset) return false
    return includeUnverified || channel.status === 'verified'
  })
}

/** 按 id 取渠道；不存在或未验证时返回 undefined。 */
export function verifiedChannel(config, id) {
  return (config.channels ?? []).find((channel) => channel.id === id && channel.status === 'verified')
}

/** 把 `{district}`/`{year}` 模板替换成实际关键词。 */
export function expandKeyword(template, { district, year, city }) {
  return String(template ?? '')
    .replaceAll('{district}', district ?? '')
    .replaceAll('{year}', String(year ?? ''))
    .replaceAll('{city}', city ?? '')
    .trim()
}

/** 渠道报告：哪些用了、哪些跳过、为什么。 */
export function channelReport(config) {
  return (config.channels ?? []).map((channel) => ({
    id: channel.id,
    label: channel.label,
    dataset: channel.dataset,
    stage: channel.stage,
    status: channel.status,
    sourceGrade: channel.sourceGrade,
    operator: channel.operator,
    endpoint: channel.endpoint ?? null,
    verifiedAt: channel.verifiedAt ?? null,
    note: channel.note ?? null,
  }))
}
