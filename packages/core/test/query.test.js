import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  housingCandidatesForSchool,
  latestPricesByCommunity,
  listSchools,
  withJointScore,
  zoneForSchool,
} from '../src/query.js';
import { scoreSchool } from '../src/scoring.js';

const dataDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../data/nanjing-2026');
const read = (name) => JSON.parse(fs.readFileSync(path.join(dataDir, name), 'utf8'));

const dataset = {
  metadata: read('metadata.json'),
  schools: read('schools.json'),
  zones: read('zones.json'),
  communities: read('communities.json'),
  prices: read('prices.json'),
};

const firstWithCandidates = () => {
  const school = dataset.zones.find((zone) => zone.communities.length > 0);
  return school ? school.schoolId : null;
};

test('数据集完整性：id 唯一、引用有效、来源可追溯', () => {
  const ids = (items) => items.map((item) => item.id);
  assert.equal(new Set(ids(dataset.schools)).size, dataset.schools.length, '学校 id 重复');
  assert.equal(new Set(ids(dataset.zones)).size, dataset.zones.length, '施教区 id 重复');
  assert.equal(new Set(ids(dataset.communities)).size, dataset.communities.length, '小区 id 重复');

  const schoolIds = new Set(ids(dataset.schools));
  const communityIds = new Set(ids(dataset.communities));

  for (const zone of dataset.zones) {
    assert.ok(schoolIds.has(zone.schoolId), `施教区 ${zone.id} 引用了不存在的学校`);
    for (const communityId of zone.communities) {
      assert.ok(communityIds.has(communityId), `施教区 ${zone.id} 引用了不存在的小区`);
    }
    // 每条施教区都必须有官方来源与年份
    assert.ok(zone.source, `施教区 ${zone.id} 缺少官方来源链接`);
    assert.ok(zone.publishedAt, `施教区 ${zone.id} 缺少发布日期`);
    assert.ok(zone.scopeText, `施教区 ${zone.id} 缺少范围原文`);
    assert.equal(zone.verified, true, `施教区 ${zone.id} 应已由官方文件核对`);
  }

  for (const price of dataset.prices) {
    assert.ok(communityIds.has(price.communityId), '价格快照引用了不存在的小区');
    if (!Number.isFinite(price.medianTotalPriceWan)) throw new Error('价格缺失');
    // 无成交接口 → 挂牌价，必须如实标注
    assert.equal(price.priceKind, 'listing');
    assert.ok(Number.isFinite(price.sampleCount) && price.sampleCount >= 1);
  }

  for (const community of dataset.communities) {
    assert.ok(community.source, '小区缺少来源');
    assert.ok(['official', 'public'].includes(community.sourceGrade));
  }

  assert.equal(dataset.metadata.status, 'official-zones');
  assert.ok(dataset.metadata.disclaimer.includes('官方'));
});

test('学校都来自官方施教区文件，且不包含评分字段', () => {
  for (const school of dataset.schools) {
    assert.equal(school.sourceGrade, 'official', `${school.name} 来源等级应为 official`);
    assert.ok(school.source.includes('官方'), `${school.name} 来源说明应指向官方文件`);
    // 没有公开依据时不填评分（不得编造）
    assert.equal(school.dimensionScores, undefined, `${school.name} 不应有评分维度`);
    assert.equal(school.score, undefined, `${school.name} 不应有综合评分`);
  }
});

test('listSchools: 按学段/性质/区/名称筛选', () => {
  const primary = listSchools(dataset, { level: 'primary' });
  assert.ok(primary.length > 0);
  assert.ok(primary.every((school) => school.level === 'primary'));
  assert.equal(primary[0].officialRanking, false);

  const junior = listSchools(dataset, { level: 'junior' });
  assert.ok(junior.length > 0);
  assert.ok(junior.every((school) => school.level === 'junior'));

  const jianye = listSchools(dataset, { district: '建邺区' });
  assert.ok(jianye.length > 0);
  assert.ok(jianye.every((school) => school.district === '建邺区'));

  const byName = listSchools(dataset, { name: '南湖第一' });
  assert.ok(byName.length >= 1);
  assert.ok(byName[0].name.includes('南湖第一'));
});

test('listSchools: 无评分时总分为 null 而不是 0', () => {
  const list = listSchools(dataset, {});
  for (const school of list) {
    assert.equal(school.score.total, null);
    assert.ok(school.score.missing.length > 0, '缺少维度应被记录');
  }
});

test('latestPricesByCommunity: 每个小区取最新月份', () => {
  const map = latestPricesByCommunity([
    { communityId: 'x', month: '2026-10', medianTotalPriceWan: 1 },
    { communityId: 'x', month: '2026-11', medianTotalPriceWan: 2 },
  ]);
  assert.equal(map.get('x').medianTotalPriceWan, 2);
});

test('zoneForSchool: 取指定年份，缺省取最新年份', () => {
  const zone = dataset.zones[0];
  assert.equal(zoneForSchool(dataset, zone.schoolId, zone.year).id, zone.id);
  assert.equal(zoneForSchool(dataset, zone.schoolId, 1999), null);
});

test('housingCandidatesForSchool: 有匹配小区时返回排序后的候选', () => {
  const schoolId = firstWithCandidates();
  assert.ok(schoolId, '应至少有一条施教区匹配到小区');
  const result = housingCandidatesForSchool(dataset, schoolId, { refYear: 2026 });
  assert.equal(result.school.id, schoolId);
  assert.ok(result.zone);
  assert.ok(result.candidates.length > 0);
  for (const candidate of result.candidates) {
    assert.ok(typeof candidate.total === 'number');
    // 学校没有公开评分 → 联合分留空，不能编造
    assert.equal(candidate.joint, null);
    assert.equal(candidate.priceSourceGrade, 'official');
  }
  for (let i = 1; i < result.candidates.length; i += 1) {
    assert.ok(result.candidates[i - 1].total >= result.candidates[i].total);
  }
});

test('housingCandidatesForSchool: 施教区匹配不到小区时返回空列表且不报错', () => {
  const emptyZone = dataset.zones.find((zone) => zone.communities.length === 0);
  assert.ok(emptyZone, '应有未匹配小区的施教区');
  const result = housingCandidatesForSchool(dataset, emptyZone.schoolId, { refYear: 2026 });
  assert.equal(result.candidates.length, 0);
  assert.ok(result.zone);
  assert.ok(result.zone.scopeText, '仍应返回范围原文供展示');
});

test('housingCandidatesForSchool: 不存在的学校返回错误', () => {
  assert.match(housingCandidatesForSchool(dataset, 'nope').error, /未找到学校/);
});

test('housingCandidatesForSchool: 预算过滤不改变剩余候选的总分', () => {
  const schoolId = firstWithCandidates();
  const all = housingCandidatesForSchool(dataset, schoolId, { refYear: 2026 });
  const prices = all.candidates.map((c) => c.price?.medianTotalPriceWan).filter(Number.isFinite);
  if (prices.length < 2) return; // 只有一个候选时无法验证稳定性
  const budget = Math.min(...prices) + 1;
  const filtered = housingCandidatesForSchool(dataset, schoolId, { budgetWan: budget, refYear: 2026 });
  for (const candidate of filtered.candidates) {
    const original = all.candidates.find((c) => c.community.id === candidate.community.id);
    assert.equal(candidate.total, original.total);
  }
});

test('housingCandidatesForSchool: 调整权重会改变总分', () => {
  const schoolId = firstWithCandidates();
  const base = housingCandidatesForSchool(dataset, schoolId, {
    weights: { totalPrice: 45, comfort: 20, unitPrice: 35 },
    refYear: 2026,
  });
  const heavy = housingCandidatesForSchool(dataset, schoolId, {
    weights: { totalPrice: 10, comfort: 20, unitPrice: 70 },
    refYear: 2026,
  });
  // 权重变化只影响总分，不应改动底层维度分
  assert.deepEqual(
    base.candidates.map((c) => c.dims.totalPrice.score),
    heavy.candidates.map((c) => c.dims.totalPrice.score),
  );
  if (base.candidates.length > 1) {
    assert.notDeepEqual(
      base.candidates.map((c) => c.total),
      heavy.candidates.map((c) => c.total),
    );
  }
});

test('withJointScore: alpha 改变联合分但不动原始总分', () => {
  const schoolId = firstWithCandidates();
  const { candidates, school } = housingCandidatesForSchool(dataset, schoolId, { refYear: 2026 });
  if (candidates.length === 0) return;
  const schoolScore = scoreSchool(school).total ?? 80;
  const target = candidates[candidates.length - 1];
  const low = withJointScore(candidates, schoolScore, 0.2).find((c) => c.community.id === target.community.id);
  const high = withJointScore(candidates, schoolScore, 0.8).find((c) => c.community.id === target.community.id);
  assert.equal(low.total, target.total);
  if (schoolScore > target.total) assert.ok(high.joint > low.joint);
});
