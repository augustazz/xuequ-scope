/**
 * 校验数据集：引用完整性、字段范围、来源标注。
 * 直接被 test 与 scripts/import-csv.js 复用。
 */

const LEVELS = new Set(['primary', 'junior']);
const TYPES = new Set(['public', 'private', 'unknown']);
const SOURCE_GRADES = new Set(['official', 'public', 'demo']);

export function validateDataset(dataset) {
  const errors = [];
  const warnings = [];

  const schools = dataset?.schools ?? [];
  const zones = dataset?.zones ?? [];
  const communities = dataset?.communities ?? [];
  const prices = dataset?.prices ?? [];

  if (schools.length === 0) errors.push('学校列表为空');
  if (communities.length === 0) warnings.push('小区列表为空');
  if (prices.length === 0) warnings.push('价格快照为空，学区房评分将缺少价格维度');

  const schoolIds = new Set();
  for (const school of schools) {
    if (!school.id) errors.push(`学校缺 id：${school.name ?? '未知'}`);
    if (schoolIds.has(school.id)) errors.push(`学校 id 重复：${school.id}`);
    schoolIds.add(school.id);
    if (!LEVELS.has(school.level)) errors.push(`${school.name}：level 非法（${school.level}）`);
    if (!TYPES.has(school.type)) errors.push(`${school.name}：type 非法（${school.type}）`);
    if (!SOURCE_GRADES.has(school.sourceGrade)) errors.push(`${school.name}：sourceGrade 非法`);
    for (const [key, value] of Object.entries(school.dimensionScores ?? {})) {
      if (typeof value !== 'number' || value < 0 || value > 100) {
        errors.push(`${school.name}：维度 ${key} 超出 0–100（${value}）`);
      }
    }
    if (!school.hasAttendanceZone && school.type === 'public' && school.admissionMethod === '施教区登记入学') {
      errors.push(`${school.name}：声明无施教区，但入学方式为施教区登记入学`);
    }
    if (school.hasAttendanceZone && school.type === 'private') {
      warnings.push(`${school.name}：民办学校通常无施教区，请确认`);
    }
  }

  const communityIds = new Set();
  for (const community of communities) {
    if (!community.id) errors.push(`小区缺 id：${community.name ?? '未知'}`);
    if (communityIds.has(community.id)) errors.push(`小区 id 重复：${community.id}`);
    communityIds.add(community.id);
    if (!SOURCE_GRADES.has(community.sourceGrade)) errors.push(`${community.name}：sourceGrade 非法`);
  }

  const zoneIds = new Set();
  for (const zone of zones) {
    if (zoneIds.has(zone.id)) errors.push(`施教区 id 重复：${zone.id}`);
    zoneIds.add(zone.id);
    if (!schoolIds.has(zone.schoolId)) errors.push(`施教区 ${zone.id} 引用不存在的学校 ${zone.schoolId}`);
    if (!Number.isFinite(zone.year)) errors.push(`施教区 ${zone.id}：year 缺失`);
    for (const communityId of zone.communities ?? []) {
      if (!communityIds.has(communityId)) errors.push(`施教区 ${zone.id} 引用不存在的小区 ${communityId}`);
    }
    if (!zone.verified) warnings.push(`施教区 ${zone.id} 未核对官方公告（置信度将降为 low）`);
    if (!zone.source) warnings.push(`施教区 ${zone.id} 缺少公告链接`);
  }

  for (const price of prices) {
    if (!communityIds.has(price.communityId)) errors.push(`价格快照引用不存在的小区 ${price.communityId}`);
    if (!Number.isFinite(price.medianTotalPriceWan)) errors.push(`${price.communityId}/${price.month}：缺成交总价`);
    if (price.medianTotalPriceWan <= 0) errors.push(`${price.communityId}/${price.month}：成交总价必须 > 0`);
    if (price.medianUnitPriceYuan <= 0) errors.push(`${price.communityId}/${price.month}：成交单价必须 > 0`);
    if (!Number.isFinite(price.sampleCount) || price.sampleCount < 1) {
      errors.push(`${price.communityId}/${price.month}：样本量必须是 >= 1 的数字`);
    }
    if (!/^\d{4}-\d{2}$/.test(String(price.month ?? ''))) {
      errors.push(`${price.communityId}：month 格式应为 YYYY-MM（${price.month}）`);
    }
  }

  const withPrice = new Set(prices.map((price) => price.communityId));
  for (const community of communities) {
    if (!withPrice.has(community.id)) warnings.push(`${community.name} 没有成交价快照`);
  }

  return { ok: errors.length === 0, errors, warnings };
}
