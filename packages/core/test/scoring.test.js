import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_HOUSING_WEIGHTS,
  DEFAULT_SCHOOL_DIMENSIONS,
  clamp,
  combineScores,
  dataConfidence,
  minMaxNormalize,
  normalizeWeights,
  rankBy,
  scoreComfort,
  scoreHousingCandidates,
  scoreSchool,
  weightCoverage,
  weightedAverage,
} from '../src/scoring.js';

test('minMaxNormalize: 正向指标', () => {
  assert.deepEqual(minMaxNormalize([10, 20, 30], 'positive'), [0, 50, 100]);
});

test('minMaxNormalize: 反向指标（价格越低分越高）', () => {
  assert.deepEqual(minMaxNormalize([10, 20, 30], 'negative'), [100, 50, 0]);
});

test('minMaxNormalize: 缺失值保持 null，不参与 min/max', () => {
  assert.deepEqual(minMaxNormalize([null, 20, 40], 'positive'), [null, 0, 100]);
});

test('minMaxNormalize: 单一候选或值全相等给 50 分', () => {
  assert.deepEqual(minMaxNormalize([7], 'positive'), [50]);
  assert.deepEqual(minMaxNormalize([7, 7, 7], 'negative'), [50, 50, 50]);
});

test('minMaxNormalize: 可传入更宽的基准集合，过滤候选后分数不跳变', () => {
  // 基准是 [10,20,30]，当前候选只剩 [20]
  assert.deepEqual(minMaxNormalize([20], 'positive', [10, 20, 30]), [50]);
  assert.deepEqual(minMaxNormalize([30], 'negative', [10, 20, 30]), [0]);
});

test('weightedAverage: 忽略 null 与 0 权重，按有效权重归一', () => {
  assert.equal(weightedAverage({ a: 80, b: 40 }, { a: 60, b: 40 }), 64);
  assert.equal(weightedAverage({ a: 80, b: null }, { a: 60, b: 40 }), 80);
  assert.equal(weightedAverage({ a: null, b: null }, { a: 1, b: 1 }), null);
  assert.equal(weightedAverage({ a: 80 }, { a: 0 }), null);
});

test('weightCoverage: 有效权重占比', () => {
  assert.equal(weightCoverage({ a: 80, b: null }, { a: 60, b: 40 }), 0.6);
  assert.equal(weightCoverage({ a: 80, b: 70 }, { a: 60, b: 40 }), 1);
});

test('scoreSchool: 默认权重、缺失维度、覆盖率', () => {
  const school = {
    dimensionScores: { academic: 90, faculty: 80, brand: 70, curriculum: 60, pathway: 80, cost: 100 },
  };
  const result = scoreSchool(school, { dimensions: DEFAULT_SCHOOL_DIMENSIONS });
  // 权重合计 85（口碑与通勤未纳入），加权平均按有效权重归一：
  // (90*30 + 80*15 + 70*10 + 60*10 + 80*15 + 100*5) / 85 = 81.18
  assert.equal(result.total, 81.2);
  assert.equal(result.coverage, 1);
  assert.deepEqual(result.missing, []);

  const missing = scoreSchool({ dimensionScores: { academic: 90 } });
  assert.equal(missing.total, 90);
  assert.equal(missing.coverage, round(30 / 85));
  assert.ok(missing.missing.includes('faculty'));
});

test('scoreSchool: 超出 0–100 的值会被裁剪', () => {
  const result = scoreSchool({
    dimensionScores: { academic: 150, faculty: -10, brand: 80, curriculum: 80, pathway: 80, cost: 80 },
  });
  assert.equal(result.dims.academic.score, 100);
  assert.equal(result.dims.faculty.score, 0);
});

function round(value) {
  return Math.round(value * 10) / 10;
}

const communityA = {
  id: 'a',
  buildYear: 2015,
  plotRatio: 1.5,
  greenRate: 45,
  propertyFee: 3.5,
  parkingRatio: 1.4,
  elevator: true,
  amenityScore: 90,
};
const communityB = {
  id: 'b',
  buildYear: 1990,
  plotRatio: 4,
  greenRate: 15,
  propertyFee: 0.8,
  parkingRatio: 0.2,
  elevator: false,
  amenityScore: 40,
};

test('scoreComfort: 新/好小区高于老/差小区，子项方向正确', () => {
  const [a, b] = scoreComfort(
    [{ community: communityA }, { community: communityB }],
    { refYear: 2026 },
  );
  assert.equal(a.score, 100);
  assert.equal(b.score, 0);
  assert.equal(a.breakdown.buildingAge.raw, 11);
  assert.equal(b.breakdown.buildingAge.raw, 36);
  assert.equal(a.breakdown.buildingAge.score, 100);
  assert.equal(b.breakdown.buildingAge.score, 0);
});

test('scoreComfort: 缺失子项被剔除并降低覆盖率', () => {
  const [only] = scoreComfort(
    [{ community: { ...communityA, parkingRatio: null } }],
    { refYear: 2026 },
  );
  assert.equal(only.coverage, round(1 - 15 / 100));
  assert.equal(only.score, 50, '其余子项只有一个候选 → 每项 50 分');
});

test('scoreHousingCandidates: 三维度权重变化会改变排序', () => {
  const candidates = [
    {
      community: communityA,
      price: { medianTotalPriceWan: 900, medianUnitPriceYuan: 60000, sampleCount: 12 },
    },
    {
      community: communityB,
      price: { medianTotalPriceWan: 300, medianUnitPriceYuan: 30000, sampleCount: 8 },
    },
  ];

  const cheapFirst = scoreHousingCandidates(candidates, {
    weights: { totalPrice: 80, comfort: 10, unitPrice: 10 },
    comfortOptions: { refYear: 2026 },
  });
  // 便宜小区总价/单价都拿满分，舒适度 0 → 80 + 0 + 10 = 90；
  // 舒适度好的小区总价/单价 0 → 0 + 10 + 0 = 10。
  assert.equal(cheapFirst[1].total, 90);
  assert.equal(cheapFirst[0].total, 10);

  const comfortFirst = scoreHousingCandidates(candidates, {
    weights: { totalPrice: 10, comfort: 80, unitPrice: 10 },
    comfortOptions: { refYear: 2026 },
  });
  // 舒适度好的小区得 100 分，总分反超
  assert.ok(comfortFirst[0].total > comfortFirst[1].total);
});

test('scoreHousingCandidates: 置信度取价格样本与数据覆盖的较差者', () => {
  const [low] = scoreHousingCandidates(
    [
      {
        community: communityA,
        price: { medianTotalPriceWan: 900, medianUnitPriceYuan: 60000, sampleCount: 2 },
        sourceGrade: 'demo',
      },
    ],
    { comfortOptions: { refYear: 2026 } },
  );
  assert.equal(low.confidence, 'low');
});

test('combineScores: alpha 为学校权重且被裁剪到 0–1', () => {
  assert.equal(combineScores({ schoolScore: 90, housingScore: 60, alpha: 0.5 }), 75);
  assert.equal(combineScores({ schoolScore: 90, housingScore: 60, alpha: 1.5 }), 90);
  assert.equal(combineScores({ schoolScore: 90, housingScore: 60, alpha: -1 }), 60);
  assert.equal(combineScores({ schoolScore: null, housingScore: 60 }), null);
});

test('rankBy: 降序/升序，缺失值排最后且稳定', () => {
  const items = [{ id: 'a', total: 2 }, { id: 'b', total: null }, { id: 'c', total: 2 }, { id: 'd', total: 3 }];
  assert.deepEqual(rankBy(items).map((i) => i.id), ['d', 'a', 'c', 'b']);
  assert.deepEqual(rankBy(items, { order: 'asc' }).map((i) => i.id), ['a', 'c', 'd', 'b']);
});

test('normalizeWeights: 归一化为比例，总和为 0 时返回全 0', () => {
  const weights = normalizeWeights({ a: 35, b: 35, c: 30 });
  assert.ok(Math.abs(weights.a - 0.35) < 1e-9);
  assert.ok(Math.abs(weights.b - 0.35) < 1e-9);
  assert.ok(Math.abs(weights.c - 0.3) < 1e-9);
  assert.deepEqual(normalizeWeights({ a: 0, b: 0 }), { a: 0, b: 0 });
});

test('dataConfidence: 覆盖率不足或演示数据一律不高于 low/medium', () => {
  assert.equal(dataConfidence(0.5, 'official'), 'low');
  assert.equal(dataConfidence(0.9, 'demo'), 'medium');
  assert.equal(dataConfidence(0.9, 'official'), 'high');
});

test('clamp 与默认权重常量', () => {
  assert.equal(clamp(5, 0, 3), 3);
  // 核心维度占 80%，舒适度作为补充占 20%
  assert.deepEqual({ ...DEFAULT_HOUSING_WEIGHTS }, { totalPrice: 45, comfort: 20, unitPrice: 35 });
});
