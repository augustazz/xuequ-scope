/**
 * 快照读取与本地重算（纯函数，与平台无关）。
 *
 * 输入是数据管道（build-snapshot.js）产出的 `snapshot.json`，输出是新的视图数据。
 * 静态站点、小程序、DSH 插件等适配层共享这里的筛选、权重重算与预算过滤逻辑，
 * 不在各自平台里重复实现公式。
 */

import {
  DEFAULT_ALPHA,
  DEFAULT_HOUSING_WEIGHTS,
  combineScores,
  isFiniteNumber,
  rankBy,
  round1,
  weightedAverage,
} from './scoring.js';
import { normalizeText } from './query.js';

/** 快照里的默认值（权重、α、参考年份），缺失时回落到核心默认常量。 */
export function snapshotDefaults(snapshot) {
  const meta = snapshot?.metadata ?? {};
  return {
    weights: { ...DEFAULT_HOUSING_WEIGHTS, ...(meta.defaultWeights ?? {}) },
    alpha: isFiniteNumber(meta.defaultAlpha) ? meta.defaultAlpha : DEFAULT_ALPHA,
    refYear: isFiniteNumber(meta.refYear) ? meta.refYear : new Date().getFullYear(),
  };
}

/**
 * 按学段/区/性质/名称（或别名）筛选快照里的学校，保持快照原有顺序。
 * 不重算学校分：快照里的学校分是静态榜单，页面只做过滤。
 */
export function filterSchools(snapshot, { level, district, type, name } = {}) {
  const keyword = name ? normalizeText(name) : '';
  return (snapshot?.schools ?? []).filter((school) => {
    if (level && school.level !== level) return false;
    if (district && school.district !== district) return false;
    if (type && school.type !== type) return false;
    if (keyword) {
      const haystack = [school.name, ...(school.aliases ?? [])].map(normalizeText).join('|');
      if (!haystack.includes(keyword)) return false;
    }
    return true;
  });
}

/** 某学段下出现过的区（按快照顺序去重），用于筛选下拉。 */
export function schoolDistricts(snapshot, level) {
  const seen = [];
  for (const school of snapshot?.schools ?? []) {
    if (level && school.level !== level) continue;
    if (school.district && !seen.includes(school.district)) seen.push(school.district);
  }
  return seen;
}

/** 返回学校最新施教区、小区档案及有证据的标签值。 */
export function schoolProfile(snapshot, schoolId, year) {
  const school = (snapshot?.schools ?? []).find((item) => item.id === schoolId) ?? null;
  if (!school) return null;

  const schoolZones = (snapshot?.zones ?? []).filter((zone) => zone.schoolId === schoolId);
  const targetYear = year ?? Math.max(0, ...schoolZones.map((zone) => Number(zone.year) || 0));
  const zone = schoolZones.find((item) => Number(item.year) === Number(targetYear)) ?? null;
  const communitiesById = new Map((snapshot?.communities ?? []).map((item) => [item.id, item]));
  const catalog = new Map((snapshot?.tagCatalog ?? []).map((item) => [item.id, item]));
  const tagRecords = (entityType, entityId) => (snapshot?.tagValues ?? [])
    .filter((item) => item.entityType === entityType && item.entityId === entityId)
    .map((item) => ({ ...item, definition: catalog.get(item.tagId) ?? null }));
  const research = (snapshot?.schoolResearch ?? []).find((item) => item.schoolId === schoolId) ?? null;

  return {
    school,
    zone,
    communities: (zone?.communities ?? []).map((id) => communitiesById.get(id)).filter(Boolean),
    tags: tagRecords('school', schoolId),
    research,
  };
}

/**
 * 用新权重重算一条学区房候选的总分。
 * 只改总分，不改快照里各维度的归一化分数（归一化基准是施教区内筛选前的全部候选）。
 */
export function reweightHousingRow(row, weights = DEFAULT_HOUSING_WEIGHTS) {
  const values = {
    totalPrice: row?.dims?.totalPrice?.score ?? null,
    unitPrice: row?.dims?.unitPrice?.score ?? null,
    comfort: row?.dims?.comfort?.score ?? null,
  };
  return round1(weightedAverage(values, {
    totalPrice: Number(weights?.totalPrice) || 0,
    unitPrice: Number(weights?.unitPrice) || 0,
    comfort: Number(weights?.comfort) || 0,
  }));
}

/** 预算过滤：未传或非正数表示不限；缺价的小区在设了预算时排除。 */
export function withinBudget(price, budgetWan) {
  if (!isFiniteNumber(budgetWan) || budgetWan <= 0) return true;
  return isFiniteNumber(price?.medianTotalPriceWan) && price.medianTotalPriceWan <= budgetWan;
}

/**
 * 某所学校的学区房视图：施教区信息 + 候选小区（按预算过滤、按新权重重算总分与联合分、按总分排序）。
 *
 * @param {object} snapshot 快照对象
 * @param {string} schoolId
 * @param {{weights?: object, alpha?: number, budgetWan?: number}} [options]
 */
export function housingRowsForSchool(snapshot, schoolId, { weights, alpha, budgetWan } = {}) {
  const defaults = snapshotDefaults(snapshot);
  const effectiveWeights = weights ?? defaults.weights;
  const effectiveAlpha = isFiniteNumber(alpha) ? alpha : defaults.alpha;
  const school = (snapshot?.schools ?? []).find((item) => item.id === schoolId) ?? null;
  const block = snapshot?.housingBySchool?.[schoolId] ?? null;
  const zone = (snapshot?.zones ?? []).find((item) => item.id === block?.zoneId)
    ?? (snapshot?.zones ?? []).find((item) => item.schoolId === schoolId)
    ?? null;

  if (!school || !block) {
    return {
      school,
      zone,
      rows: [],
      allCount: 0,
      hiddenByBudget: 0,
      warnings: block?.warnings ?? [],
      weights: effectiveWeights,
      alpha: effectiveAlpha,
    };
  }

  const communityById = new Map((snapshot.communities ?? []).map((item) => [item.id, item]));
  const schoolScore = school.score?.total ?? null;

  const allRows = (block.rows ?? []).map((row) => {
    const community = communityById.get(row.communityId) ?? null;
    const price = community?.price ?? null;
    const total = reweightHousingRow(row, effectiveWeights);
    return {
      ...row,
      community,
      price,
      total,
      joint: combineScores({ schoolScore, housingScore: total, alpha: effectiveAlpha }),
    };
  });

  const rows = allRows.filter((row) => withinBudget(row.price, budgetWan));
  const ranked = rankBy(rows, { scoreKey: 'total' });

  return {
    school,
    zone,
    rows: ranked,
    allCount: allRows.length,
    hiddenByBudget: allRows.length - ranked.length,
    warnings: block.warnings ?? [],
    weights: effectiveWeights,
    alpha: effectiveAlpha,
  };
}

/** 快照的数据质量状态；缺少判定时按 demo 处理，绝不假装真实。 */
export function snapshotQuality(snapshot) {
  const dq = snapshot?.metadata?.dataQuality;
  const status = ['verified', 'partial', 'demo'].includes(dq?.status) ? dq.status : 'demo';
  return {
    status,
    reasons: Array.isArray(dq?.reasons) ? dq.reasons.slice() : [],
  };
}
