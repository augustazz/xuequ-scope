/**
 * 学区房决策助手 · 查询层（纯函数，输入为已加载的数据集）
 *
 * 数据集形状：
 * {
 *   metadata, schools: [], zones: [], communities: [], prices: []
 * }
 */

import {
  DEFAULT_HOUSING_WEIGHTS,
  DEFAULT_SCHOOL_DIMENSIONS,
  combineScores,
  dataConfidence,
  rankBy,
  scoreHousingCandidates,
  scoreSchool,
} from './scoring.js';

export const normalizeText = (value) =>
  String(value ?? '')
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[（）()·\-—]/g, '');

export function latestPricesByCommunity(prices) {
  const map = new Map();
  for (const price of prices ?? []) {
    const current = map.get(price.communityId);
    const month = String(price.month ?? '');
    if (!current || month > String(current.month ?? '')) map.set(price.communityId, price);
  }
  return map;
}

/** 列出学校并附带评分；可按学段、区、性质、名称/别名筛选。 */
export function listSchools(dataset, { level, district, type, name } = {}) {
  const schools = dataset?.schools ?? [];
  const keyword = name ? normalizeText(name) : '';
  const filtered = schools.filter((school) => {
    if (level && school.level !== level) return false;
    if (district && school.district !== district) return false;
    if (type && school.type !== type) return false;
    if (keyword) {
      const haystack = [school.name, ...(school.aliases ?? [])].map(normalizeText).join('|');
      if (!haystack.includes(keyword)) return false;
    }
    return true;
  });

  return filtered
    .map((school) => {
      const score = scoreSchool(school, { dimensions: DEFAULT_SCHOOL_DIMENSIONS });
      const zone = zoneForSchool(dataset, school.id);
      return {
        ...school,
        score,
        zoneCommunityCount: zone?.communities?.length ?? 0,
        zoneVerified: Boolean(zone?.verified),
        officialRanking: false,
        admissionNote: school.hasAttendanceZone ? '施教区登记入学' : school.admissionMethod,
      };
    })
    // 有评分时按评分降序；没有评分（数据不足）时按"已对上小区的数量"降序，
    // 都不满足时保持原顺序，避免用 0 分制造假排名。
    .sort((a, b) => {
      const at = a.score.total;
      const bt = b.score.total;
      if (at !== null && bt !== null) return bt - at;
      if (at !== null) return -1;
      if (bt !== null) return 1;
      return (b.zoneCommunityCount ?? 0) - (a.zoneCommunityCount ?? 0);
    });
}

/** 某学校当前年份的施教区（取最新年份；未核对时标记）。 */
export function zoneForSchool(dataset, schoolId, year) {
  const zones = (dataset?.zones ?? []).filter((zone) => zone.schoolId === schoolId);
  if (zones.length === 0) return null;
  const target = year ?? Math.max(...zones.map((zone) => Number(zone.year) || 0));
  return zones.find((zone) => Number(zone.year) === Number(target)) ?? null;
}

/** 按学校 id 返回学区房候选（含价格、评分、置信度）。 */
export function housingCandidatesForSchool(
  dataset,
  schoolId,
  {
    weights = DEFAULT_HOUSING_WEIGHTS,
    year,
    budgetWan,
    maxBuildingAge,
    refYear = new Date().getFullYear(),
    comfortOptions = {},
  } = {},
) {
  const school = (dataset?.schools ?? []).find((item) => item.id === schoolId);
  if (!school) return { school: null, zone: null, candidates: [], error: `未找到学校：${schoolId}` };
  if (!school.hasAttendanceZone) {
    return {
      school,
      zone: null,
      candidates: [],
      error: '该校无施教区（民办/特殊招生），不能按学区房匹配',
    };
  }

  const zone = zoneForSchool(dataset, schoolId, year);
  if (!zone) {
    return { school, zone: null, candidates: [], error: '尚无该校施教区数据，需要先人工核对公告并录入' };
  }

  const communityById = new Map((dataset?.communities ?? []).map((item) => [item.id, item]));
  const prices = latestPricesByCommunity(dataset?.prices ?? []);
  const communityIds = zone.communities ?? [];

  const allCandidates = communityIds
    .map((communityId) => {
      const community = communityById.get(communityId);
      if (!community) return null;
      const price = prices.get(communityId) ?? null;
      const buildingAge =
        Number.isFinite(community.buildYear) && Number.isFinite(refYear) ? refYear - community.buildYear : null;
      const passesBudget =
        !Number.isFinite(budgetWan) || (Number.isFinite(price?.medianTotalPriceWan) && price.medianTotalPriceWan <= budgetWan);
      const passesAge = !Number.isFinite(maxBuildingAge) || (buildingAge != null && buildingAge <= maxBuildingAge);
      return {
        community,
        price,
        zone: {
          id: zone.id,
          year: zone.year,
          verified: Boolean(zone.verified),
          source: zone.source,
          publishedAt: zone.publishedAt,
        },
        communitySourceGrade: community.sourceGrade ?? 'demo',
        priceSourceGrade: price?.sourceGrade ?? 'demo',
        buildingAge,
        passesBudget,
        passesAge,
      };
    })
    .filter(Boolean);

  // 归一化基准：施教区内全部候选（预算/房龄过滤前），避免过滤后分数跳变。
  const candidates = allCandidates.filter((candidate) => candidate.passesBudget && candidate.passesAge);

  const scored = scoreHousingCandidates(candidates, {
    weights,
    comfortOptions: { ...comfortOptions, refYear },
    baseline: allCandidates,
  }).map((candidate) => ({
    ...candidate,
    zoneConfidence: candidate.zone.verified ? 'high' : 'low',
    confidence: candidate.zone.verified
      ? candidate.confidence
      : // 施教区未核对（演示数据）：整体置信度压到 low
        'low',
  }));

  const withJoint = scored.map((candidate) => ({
    ...candidate,
    joint: combineScores({
      schoolScore: scoreSchool(school).total,
      housingScore: candidate.total,
      alpha: 0.5,
    }),
  }));

  return {
    school,
    zone,
    candidates: rankBy(withJoint, { scoreKey: 'total' }),
    warnings: [
      ...(zone.verified ? [] : ['施教区未经官方公告核对，标注为低置信度']),
      ...(candidates.some((c) => !c.price) ? ['部分小区缺少成交价快照'] : []),
    ],
  };
}

/** 联合总分重算（不改变底层维度分）。 */
export function withJointScore(candidates, schoolScore, alpha = 0.5) {
  return candidates.map((candidate) => ({
    ...candidate,
    joint: combineScores({ schoolScore, housingScore: candidate.total, alpha }),
  }));
}

export { dataConfidence };
