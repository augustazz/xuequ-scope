/**
 * 学区房决策助手 · 评分核心（纯函数，无依赖）
 *
 * 设计约定（对应 docs/school-district-plugin-design.md v0.2）：
 * - 归一化默认以"当前候选集"为基准（min-max 到 0–100）。
 * - 反向指标（总价、单价、楼龄、容积率）越低分越高。
 * - 候选集为空、只有 1 个、或值全相等时，该维度记 50 分并保留说明。
 * - 缺失值不按 0 分处理：从加权平均中剔除，并降低覆盖率/置信度。
 * - 权重只需为相对值，加权平均按"参与计算的有效权重"归一。
 * - "房价"= 成交总价（万元）；单价 = 成交单价（元/㎡）。
 */

export const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);

export const round1 = (value) => (value == null ? null : Math.round(value * 10) / 10);

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * 把一个候选集上的某个指标归一化到 0–100。
 * @param {Array<number|null>} values 原始值（按候选顺序）
 * @param {'positive'|'negative'} direction
 * @param {Array<number|null>} [referenceValues] 归一化基准（默认用 values 自身）。
 *   传入更宽的基准集合，可以保证"预算过滤掉部分候选后，剩余候选的分数不跳变"。
 * @returns {Array<number|null>} 归一化结果；缺失值保持 null
 */
export function minMaxNormalize(values, direction = 'positive', referenceValues = values) {
  const present = (referenceValues ?? values).filter(isFiniteNumber);
  if (present.length === 0) return values.map(() => null);
  const min = Math.min(...present);
  const max = Math.max(...present);

  return values.map((value) => {
    if (!isFiniteNumber(value)) return null;
    if (min === max) return 50; // 单一候选或值全相等：给中位分，不制造虚假差异
    const ratio = (value - min) / (max - min);
    return (direction === 'negative' ? 1 - ratio : ratio) * 100;
  });
}

/**
 * 加权平均；忽略 null/undefined/非数值以及权重 <= 0 的项。
 * 返回 null 表示没有任何有效项。
 */
export function weightedAverage(values, weights) {
  let sum = 0;
  let usedWeight = 0;
  for (const [key, weight] of Object.entries(weights)) {
    if (!isFiniteNumber(weight) || weight <= 0) continue;
    const value = values?.[key];
    if (!isFiniteNumber(value)) continue;
    sum += weight * value;
    usedWeight += weight;
  }
  return usedWeight > 0 ? sum / usedWeight : null;
}

/** 正权重之和（用于计算覆盖率）。 */
export function totalWeight(weights) {
  return Object.values(weights).reduce(
    (sum, weight) => (isFiniteNumber(weight) && weight > 0 ? sum + weight : sum),
    0,
  );
}

/**
 * 覆盖率：有效权重 / 全部正权重，返回 0–1 的比例。
 * UI 可把它乘以 100 作为百分比展示；scoreSchool 的 coverage 字段是 0–1。
 */
export function weightCoverage(values, weights) {
  const all = totalWeight(weights);
  if (all === 0) return 0;
  const used = Object.entries(weights).reduce((sum, [key, weight]) => {
    if (!isFiniteNumber(weight) || weight <= 0) return sum;
    return isFiniteNumber(values?.[key]) ? sum + weight : sum;
  }, 0);
  return used / all;
}

/**
 * 学校评分维度（默认权重，合计 85；加权平均按有效权重归一）。
 * "口碑"只作标签，不参与正式评分；"通勤"放在学区房侧。
 */
export const DEFAULT_SCHOOL_DIMENSIONS = Object.freeze([
  { key: 'academic', label: '升学与学业表现', weight: 30, note: '初中看公开可查的升学数据；小学用对口初中表现作代理' },
  { key: 'faculty', label: '师资', weight: 15, note: '师生比、骨干教师占比等公开信息' },
  { key: 'brand', label: '办学历史与品牌', weight: 10, note: '建校年份、集团化办学、校区稳定性' },
  { key: 'curriculum', label: '课程与特色', weight: 10, note: '体育、艺术、科技特色与课程体系' },
  { key: 'pathway', label: '升学通道', weight: 15, note: '九年一贯制、对口初中、直升/摇号路径' },
  { key: 'cost', label: '学费与入学成本', weight: 5, note: '公办全免；民办学费越高得分越低' },
]);

/** 学校维度值应落在 0–100；缺失/非数值视为"数据不足"。 */
export function scoreSchool(school, { dimensions = DEFAULT_SCHOOL_DIMENSIONS } = {}) {
  const rawScores = school?.dimensionScores ?? {};
  const dims = {};
  const values = {};
  for (const dimension of dimensions) {
    const weight = Math.max(0, Number(dimension.weight) || 0);
    const raw = rawScores[dimension.key];
    const score = isFiniteNumber(raw) ? clamp(raw, 0, 100) : null;
    dims[dimension.key] = { label: dimension.label, weight, raw: score, score };
    values[dimension.key] = score;
  }
  const weights = Object.fromEntries(dimensions.map((d) => [d.key, Math.max(0, Number(d.weight) || 0)]));
  const total = weightedAverage(values, weights);
  return {
    total: round1(total),
    coverage: round1(weightCoverage(values, weights)),
    dims,
    missing: Object.keys(values).filter((key) => values[key] == null),
  };
}

/** 居住舒适度子项（默认权重合计 100）。 */
export const DEFAULT_COMFORT_DIMENSIONS = Object.freeze([
  {
    key: 'buildingAge',
    label: '楼龄',
    weight: 30,
    direction: 'negative',
    get: (community, { refYear }) =>
      isFiniteNumber(community?.buildYear) ? refYear - community.buildYear : null,
  },
  { key: 'plotRatio', label: '容积率', weight: 15, direction: 'negative', get: (c) => c?.plotRatio ?? null },
  { key: 'greenRate', label: '绿化率', weight: 15, direction: 'positive', get: (c) => c?.greenRate ?? null },
  { key: 'propertyFee', label: '物业费', weight: 10, direction: 'positive', get: (c) => c?.propertyFee ?? null },
  {
    key: 'parkingRatio',
    label: '车位比',
    weight: 15,
    direction: 'positive',
    get: (c) => c?.parkingRatio ?? null,
  },
  {
    key: 'elevator',
    label: '电梯',
    weight: 5,
    direction: 'positive',
    get: (c) => (typeof c?.elevator === 'boolean' ? (c.elevator ? 1 : 0) : null),
  },
  {
    key: 'amenity',
    label: '社区成熟度',
    weight: 10,
    direction: 'positive',
    get: (c) => c?.amenityScore ?? null,
  },
]);

/**
 * 在候选集内计算每个小区的居住舒适度（子项 min-max 后加权）。
 * 注意：子项归一化基准同样取决于传入的候选集，所以筛选条件变化时舒适度可能变化。
 *
 * @param {Array<{ community: object }>} candidates
 * @param {{dimensions?: Array, refYear?: number, baseline?: Array<{community: object}>}} options
 * @returns {Array<{score: number|null, coverage: number, breakdown: object}>}
 */
export function scoreComfort(
  candidates,
  { dimensions = DEFAULT_COMFORT_DIMENSIONS, refYear = new Date().getFullYear(), baseline = candidates } = {},
) {
  const context = { refYear };
  const rawByKey = {};
  const baselineByKey = {};
  const scoreByKey = {};

  for (const dimension of dimensions) {
    const rawValues = candidates.map((candidate) => {
      try {
        const value = dimension.get(candidate?.community, context);
        return isFiniteNumber(value) ? value : null;
      } catch {
        return null;
      }
    });
    const baselineValues = baseline.map((candidate) => {
      try {
        const value = dimension.get(candidate?.community, context);
        return isFiniteNumber(value) ? value : null;
      } catch {
        return null;
      }
    });
    rawByKey[dimension.key] = rawValues;
    baselineByKey[dimension.key] = baselineValues;
    scoreByKey[dimension.key] = minMaxNormalize(rawValues, dimension.direction, baselineValues);
  }

  return candidates.map((candidate, index) => {
    const breakdown = {};
    const scores = {};
    for (const dimension of dimensions) {
      const weight = Math.max(0, Number(dimension.weight) || 0);
      const raw = rawByKey[dimension.key][index];
      const score = scoreByKey[dimension.key][index];
      breakdown[dimension.key] = {
        label: dimension.label,
        weight,
        direction: dimension.direction,
        raw,
        score: round1(score),
      };
      scores[dimension.key] = score;
    }
    const weights = Object.fromEntries(dimensions.map((d) => [d.key, Math.max(0, Number(d.weight) || 0)]));
    const total = weightedAverage(scores, weights);
    return {
      score: round1(total),
      rawScore: total,
      coverage: round1(weightCoverage(scores, weights)),
      breakdown,
    };
  });
}

/**
 * 学区房默认权重：总价 45 / 单价 35 / 居住舒适度 20。
 *
 * 设计取舍（2026-12-15 调整）：总价与单价是"核心指标"，有公开可用数据；
 * 舒适度依赖容积率/绿化率/物业费等字段，这些没有公开渠道，属于补充信息。
 * 因此默认让核心维度占 80%，舒适度只占 20%，避免总分被缺失数据主导。
 * 用户仍可在页面上把舒适度权重调高。
 */
export const DEFAULT_HOUSING_WEIGHTS = Object.freeze({ totalPrice: 45, comfort: 20, unitPrice: 35 });

/** 核心维度：有公开数据、参与默认评分。 */
export const CORE_HOUSING_DIMS = Object.freeze(['totalPrice', 'unitPrice']);

/** 补充维度：数据常缺失，默认权重低。 */
export const SUPPLEMENTARY_HOUSING_DIMS = Object.freeze(['comfort']);

export const HOUSING_DIMENSIONS = Object.freeze([
  { key: 'totalPrice', label: '总价', direction: 'negative', unit: '万元（成交中位）', role: 'core' },
  { key: 'comfort', label: '居住舒适度', direction: 'positive', unit: '0–100', role: 'supplementary' },
  { key: 'unitPrice', label: '单价', direction: 'negative', unit: '元/㎡（成交中位）', role: 'core' },
]);

const weakest = (...levels) => {
  const order = { low: 0, medium: 1, high: 2 };
  const worst = levels.filter(Boolean).reduce((acc, level) => (order[level] < order[acc] ? level : acc), 'high');
  return worst ?? 'low';
};

export function priceConfidence(sampleCount) {
  if (!isFiniteNumber(sampleCount)) return 'low';
  if (sampleCount >= 10) return 'high';
  if (sampleCount >= 3) return 'medium';
  return 'low';
}

/**
 * 基础数据置信度。sourceGrade: official(官方公告) | public(公开平台) | demo(演示数据)
 * 覆盖率低于 60% 一律 low。
 */
export function dataConfidence(coverage, sourceGrade = 'public') {
  if (!isFiniteNumber(coverage) || coverage < 0.6) return 'low';
  if (coverage >= 0.8 && sourceGrade === 'official') return 'high';
  return 'medium';
}

/**
 * 对一批学区房候选做三维度归一化 + 加权总分。
 * 每个候选需有 community 与 price（含 medianTotalPriceWan、medianUnitPriceYuan、sampleCount）。
 *
 * @param {Array} candidates
 * @param {{weights?: object, comfortOptions?: object, baseline?: Array}} options
 *   baseline 是归一化基准集合（默认等于 candidates）。传入"预算过滤前"的完整候选集，
 *   筛选后剩余候选的总分就不会因为极值被过滤而跳变。
 */
export function scoreHousingCandidates(
  candidates,
  { weights = DEFAULT_HOUSING_WEIGHTS, comfortOptions = {}, baseline = candidates } = {},
) {
  const comfortBaseline = baseline ?? candidates;
  const comfort = scoreComfort(candidates, { ...comfortOptions, baseline: comfortBaseline });

  const totalPriceScores = minMaxNormalize(
    candidates.map((c) => c?.price?.medianTotalPriceWan ?? null),
    'negative',
    comfortBaseline.map((c) => c?.price?.medianTotalPriceWan ?? null),
  );
  const unitPriceScores = minMaxNormalize(
    candidates.map((c) => c?.price?.medianUnitPriceYuan ?? null),
    'negative',
    comfortBaseline.map((c) => c?.price?.medianUnitPriceYuan ?? null),
  );
  const effectiveWeights = {
    totalPrice: Number(weights?.totalPrice) || 0,
    comfort: Number(weights?.comfort) || 0,
    unitPrice: Number(weights?.unitPrice) || 0,
  };

  return candidates.map((candidate, index) => {
    const dims = {
      totalPrice: {
        label: '总价',
        weight: effectiveWeights.totalPrice,
        raw: candidate?.price?.medianTotalPriceWan ?? null,
        score: round1(totalPriceScores[index]),
      },
      comfort: {
        label: '居住舒适度',
        weight: effectiveWeights.comfort,
        raw: comfort[index].rawScore,
        score: round1(comfort[index].rawScore),
        breakdown: comfort[index].breakdown,
        coverage: comfort[index].coverage,
      },
      unitPrice: {
        label: '单价',
        weight: effectiveWeights.unitPrice,
        raw: candidate?.price?.medianUnitPriceYuan ?? null,
        score: round1(unitPriceScores[index]),
      },
    };
    const scoreValues = {
      totalPrice: totalPriceScores[index],
      comfort: comfort[index].rawScore,
      unitPrice: unitPriceScores[index],
    };
    const total = weightedAverage(scoreValues, effectiveWeights);
    const coverage = weightCoverage(scoreValues, effectiveWeights);
    // 核心维度（总价/单价）是否齐全，决定这条记录能不能作为"可用结果"。
    // 舒适度缺失只影响补充信息，不拖累核心结论。
    const coreWeights = { totalPrice: effectiveWeights.totalPrice, unitPrice: effectiveWeights.unitPrice };
    const coreValues = { totalPrice: scoreValues.totalPrice, unitPrice: scoreValues.unitPrice };
    const coreEnabledWeight = totalWeight(coreWeights);
    // 用户完全关掉核心维度时，不把"没有核心维度"误判成数据缺失。
    const coreComplete = coreEnabledWeight === 0
      ? true
      : weightCoverage(coreValues, coreWeights) === 1;
    const confidence = weakest(
      priceConfidence(candidate?.price?.sampleCount),
      dataConfidence(coverage, candidate?.sourceGrade),
      coreComplete ? 'high' : 'low',
    );

    return {
      ...candidate,
      dims,
      total: round1(total),
      coverage: round1(coverage),
      coreCoverage: round1(coreEnabledWeight === 0 ? 1 : weightCoverage(coreValues, coreWeights)),
      coreComplete,
      missing: Object.keys(scoreValues).filter((key) => scoreValues[key] == null),
      confidence,
    };
  });
}

/**
 * 学校分 + 学区房分的联合总分。
 * alpha 为学校分权重（0–1），默认 0.5。
 */
export function combineScores({ schoolScore, housingScore, alpha = 0.5 }) {
  if (!isFiniteNumber(schoolScore) || !isFiniteNumber(housingScore)) return null;
  const safeAlpha = clamp(Number.isFinite(alpha) ? alpha : 0.5, 0, 1);
  return round1(safeAlpha * schoolScore + (1 - safeAlpha) * housingScore);
}

/**
 * 按总分排序；缺失分数排最后；同分保持原有顺序（stable）。
 * @param {Array<object>} items
 * @param {{scoreKey?: string, order?: 'asc'|'desc'}} options
 */
export function rankBy(items, { scoreKey = 'total', order = 'desc' } = {}) {
  return [...items].sort((a, b) => {
    const av = a?.[scoreKey];
    const bv = b?.[scoreKey];
    if (!isFiniteNumber(av) && !isFiniteNumber(bv)) return 0;
    if (!isFiniteNumber(av)) return 1;
    if (!isFiniteNumber(bv)) return -1;
    return order === 'asc' ? av - bv : bv - av;
  });
}

/** 归一化权重，便于在界面上显示百分比。 */
export function normalizeWeights(weights) {
  const keys = Object.keys(weights);
  const total = keys.reduce((sum, key) => sum + (Number(weights[key]) > 0 ? Number(weights[key]) : 0), 0);
  if (total === 0) return Object.fromEntries(keys.map((key) => [key, 0]));
  return Object.fromEntries(keys.map((key) => [key, (Number(weights[key]) > 0 ? Number(weights[key]) : 0) / total]));
}

/** 联合总分的学校权重默认值（与页面 α 滑块默认一致）。 */
export const DEFAULT_ALPHA = 0.5;

/**
 * 置信度等级排序：把各种输入归一成 'low' | 'medium' | 'high'。
 * 页面与数据管道共用，避免两边各写一套映射。
 */
export function confidenceRank(value) {
  if (value === 'high' || value === 'medium' || value === 'low') return value;
  return 'low';
}
