/**
 * 数据集质量判定。
 *
 * 页面顶部的角标由这里计算，不由人工开关控制：
 *   - verified — 学校/小区/成交价全部来自真实来源，且每条施教区都已核对公告；
 *   - partial  — 已有真实数据，但仍有构造值（如学校评分）或未核对的施教区；
 *   - demo     — 学校、小区、成交价三类都还是 demo（构造值）。
 *
 * 注意：即使 quality = "verified"，本产品输出的仍是"透明加权评分"，
 * 不是官方排名；角标文案始终保留"非官方排名"。
 */

const countBy = (items, pick) => {
  const result = {}
  for (const item of items ?? []) {
    const key = pick(item) ?? 'none'
    result[key] = (result[key] ?? 0) + 1
  }
  return result
}

const isDemo = (grades) => (grades.demo ?? 0) > 0
const hasReal = (grades) => (grades.official ?? 0) + (grades.public ?? 0) > 0

/**
 * @param {{schools?: Array, communities?: Array, prices?: Array, zones?: Array}} data
 *   schools/communities/prices 需带 sourceGrade；zones 需带 verified 与 source。
 */
export function computeDataQuality({ schools = [], communities = [], prices = [], zones = [] } = {}) {
  const schoolGrades = countBy(schools, (school) => school.sourceGrade)
  const communityGrades = countBy(communities, (community) => community.sourceGrade)
  const priceGrades = countBy(prices, (price) => price.sourceGrade ?? 'none')

  const zoneTotal = zones.length
  const zoneVerified = zones.filter((zone) => zone.verified).length
  const zoneSourced = zones.filter((zone) => Boolean(zone.source)).length

  const schoolDemo = isDemo(schoolGrades)
  const communityDemo = isDemo(communityGrades)
  const priceDemo = isDemo(priceGrades)
  const missingPrices = (priceGrades.none ?? 0) > 0
  const allZonesVerified = zoneTotal > 0 && zoneVerified === zoneTotal

  const schoolReal = hasReal(schoolGrades)
  const communityReal = hasReal(communityGrades)
  const priceReal = hasReal(priceGrades) && !missingPrices

  // 三类核心数据里，是否至少有一类是真实来源
  const someReal = schoolReal || communityReal || priceReal
  const anyDemo = schoolDemo || communityDemo || priceDemo

  let status = 'verified'
  if (anyDemo) status = someReal ? 'partial' : 'demo'
  else if (!allZonesVerified || missingPrices) status = 'partial'

  const reasons = [
    ...(schoolDemo ? ['学校来源含 demo（评分为构造值）'] : []),
    ...(communityDemo ? ['小区档案含 demo（楼龄/容积率等为构造值）'] : []),
    ...(priceDemo ? ['成交价含 demo（构造值）'] : []),
    ...(missingPrices ? ['部分小区缺少成交价'] : []),
    ...(allZonesVerified ? [] : [`施教区已核对 ${zoneVerified}/${zoneTotal}`]),
  ]

  return {
    status,
    schoolGrades,
    communityGrades,
    priceGrades,
    zoneTotal,
    zoneVerified,
    zoneSourced,
    allZonesVerified,
    reasons,
  }
}
