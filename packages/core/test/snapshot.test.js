import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  filterSchools,
  housingRowsForSchool,
  reweightHousingRow,
  schoolDistricts,
  snapshotDefaults,
  snapshotQuality,
  withinBudget,
} from '../src/snapshot.js';
import { DEFAULT_HOUSING_WEIGHTS } from '../src/scoring.js';

const dataDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../data/nanjing-2026');
const snapshot = JSON.parse(fs.readFileSync(path.join(dataDir, 'snapshot.json'), 'utf8'));
const schoolWithRows = Object.keys(snapshot.housingBySchool).find((id) => snapshot.housingBySchool[id].rows.length > 0);

test('snapshotDefaults: 读取快照默认权重/α/参考年份，缺失时回落核心默认值', () => {
  const defaults = snapshotDefaults(snapshot);
  assert.deepEqual(defaults.weights, { ...DEFAULT_HOUSING_WEIGHTS, ...snapshot.metadata.defaultWeights });
  assert.equal(typeof defaults.alpha, 'number');
  assert.equal(defaults.refYear, snapshot.metadata.refYear);

  const empty = snapshotDefaults({});
  assert.deepEqual(empty.weights, { ...DEFAULT_HOUSING_WEIGHTS });
  assert.equal(empty.alpha, 0.5);
  assert.ok(Number.isFinite(empty.refYear));
});

test('filterSchools: 按学段/区/性质/名称筛选，保持快照顺序', () => {
  const primary = filterSchools(snapshot, { level: 'primary' });
  assert.equal(primary.length, snapshot.schools.filter((s) => s.level === 'primary').length);
  assert.ok(primary.every((s) => s.level === 'primary'));

  const district = primary[0].district;
  const inDistrict = filterSchools(snapshot, { level: 'primary', district });
  assert.ok(inDistrict.length > 0);
  assert.ok(inDistrict.every((s) => s.district === district));

  // 顺序与快照中的相对顺序一致
  const ids = inDistrict.map((s) => s.id);
  const sourceIds = snapshot.schools.filter((s) => s.level === 'primary' && s.district === district).map((s) => s.id);
  assert.deepEqual(ids, sourceIds);

  const byName = filterSchools(snapshot, { name: primary[0].name.slice(0, 4) });
  assert.ok(byName.some((s) => s.id === primary[0].id));

  assert.equal(filterSchools(snapshot, { type: 'private' }).length, snapshot.schools.filter((s) => s.type === 'private').length);
});

test('schoolDistricts: 按学段去重并保持出现顺序', () => {
  for (const level of ['primary', 'junior']) {
    const districts = schoolDistricts(snapshot, level);
    assert.equal(new Set(districts).size, districts.length);
    assert.ok(districts.every((d) => snapshot.schools.some((s) => s.level === level && s.district === d)));
  }
});

test('reweightHousingRow: 只改总分，缺失维度不参与，全部权重为 0 时为 null', () => {
  const row = {
    dims: {
      totalPrice: { score: 100 },
      unitPrice: { score: 0 },
      comfort: { score: null },
    },
  };
  // 默认 45/35/20，舒适度缺失 → 按有效权重归一：(100*45 + 0*35) / 80 = 56.25
  assert.equal(reweightHousingRow(row, { totalPrice: 45, unitPrice: 35, comfort: 20 }), 56.3);
  // 权重改变 → 总分改变
  assert.equal(reweightHousingRow(row, { totalPrice: 10, unitPrice: 70, comfort: 20 }), 12.5);
  assert.equal(reweightHousingRow(row, { totalPrice: 0, unitPrice: 0, comfort: 0 }), null);
  assert.equal(reweightHousingRow({}, { totalPrice: 1 }), null);
});

test('withinBudget: 未设置或不限时全通过，设预算后超预算与缺价被排除', () => {
  assert.equal(withinBudget({ medianTotalPriceWan: 500 }, null), true);
  assert.equal(withinBudget({ medianTotalPriceWan: 500 }, 0), true);
  assert.equal(withinBudget({ medianTotalPriceWan: 500 }, -1), true);
  assert.equal(withinBudget({ medianTotalPriceWan: 500 }, 500), true);
  assert.equal(withinBudget({ medianTotalPriceWan: 501 }, 500), false);
  assert.equal(withinBudget({ medianTotalPriceWan: null }, 500), false);
  assert.equal(withinBudget(null, 500), false);
  assert.equal(withinBudget(null, null), true);
});

test('housingRowsForSchool: 与快照默认结果一致，并按权重/预算重算', () => {
  assert.ok(schoolWithRows, '应有县有候选小区的学校');
  const block = snapshot.housingBySchool[schoolWithRows];
  const defaults = snapshotDefaults(snapshot);
  const view = housingRowsForSchool(snapshot, schoolWithRows, defaults);

  assert.equal(view.school.id, schoolWithRows);
  assert.ok(view.zone);
  assert.equal(view.rows.length, block.rows.length);
  assert.equal(view.hiddenByBudget, 0);
  assert.deepEqual(view.warnings, block.warnings);

  // 默认权重下，用快照里固化好的维度分重算，应与快照 total 一致
  for (const row of view.rows) {
    const original = block.rows.find((item) => item.communityId === row.communityId);
    assert.equal(row.total, original.total);
    assert.ok(row.community);
    assert.equal(row.joint, null, '学校没有公开评分时联合分留空，不编造');
  }
  for (let i = 1; i < view.rows.length; i += 1) {
    assert.ok((view.rows[i - 1].total ?? -Infinity) >= (view.rows[i].total ?? -Infinity));
  }

  // 调权重：总分与排序变化，但归一化分不动
  const heavyUnit = housingRowsForSchool(snapshot, schoolWithRows, { weights: { totalPrice: 0, unitPrice: 100, comfort: 0 } });
  assert.equal(heavyUnit.rows[0].dims.totalPrice.score, view.rows.find((r) => r.communityId === heavyUnit.rows[0].communityId).dims.totalPrice.score);
  for (const row of heavyUnit.rows) {
    assert.equal(row.total, row.dims.unitPrice.score);
  }

  // 预算过滤
  const prices = view.rows.map((r) => r.price?.medianTotalPriceWan).filter(Number.isFinite);
  if (prices.length > 1) {
    const budget = Math.min(...prices);
    const filtered = housingRowsForSchool(snapshot, schoolWithRows, { budgetWan: budget });
    assert.ok(filtered.rows.length < view.rows.length);
    assert.equal(filtered.allCount, view.rows.length);
    assert.equal(filtered.hiddenByBudget, view.rows.length - filtered.rows.length);
    assert.ok(filtered.rows.every((r) => r.price.medianTotalPriceWan <= budget));
  }
});

test('housingRowsForSchool: 不存在的或有施教区但无候选的学校返回空列表不报错', () => {
  const missing = housingRowsForSchool(snapshot, 'nope');
  assert.equal(missing.school, null);
  assert.deepEqual(missing.rows, []);

  const emptySchool = snapshot.schools.find((s) => s.hasAttendanceZone && !snapshot.housingBySchool[s.id]?.rows?.length);
  if (emptySchool) {
    const view = housingRowsForSchool(snapshot, emptySchool.id);
    assert.equal(view.school.id, emptySchool.id);
    assert.deepEqual(view.rows, []);
    assert.equal(view.allCount, 0);
  }
});

test('snapshotQuality: 缺少判定时按 demo 处理', () => {
  assert.equal(snapshotQuality(snapshot).status, snapshot.metadata.dataQuality.status);
  assert.deepEqual(snapshotQuality({}).status, 'demo');
  assert.deepEqual(snapshotQuality({ metadata: { dataQuality: { status: 'partial', reasons: ['x'] } } }).reasons, ['x']);
});
