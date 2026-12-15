/**
 * 生成"初次跑出、静态保存"的榜单快照。
 *
 * 学校榜单范围按你的选择：一次性算好并落盘，页面只读快照，不再每次重算排名。
 * 快照里保留原始维度值、成交价与全部子项，这样页面上的少量调整（预算、权重、α）
 * 可以在本地重新加权，而不必回 Host 计算。
 *
 * 用法：node scripts/build-snapshot.js
 * 输出：data/nanjing-2026/snapshot.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_HOUSING_WEIGHTS,
  DEFAULT_SCHOOL_DIMENSIONS,
  scoreSchool,
} from '@xuequ-scope/core';
import { housingCandidatesForSchool, latestPricesByCommunity } from '@xuequ-scope/core';
import { computeDataQuality } from '@xuequ-scope/core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const dataDir = path.join(root, 'data', 'nanjing-2026');
const read = (name) => JSON.parse(fs.readFileSync(path.join(dataDir, name), 'utf8'));

const dataset = {
  metadata: read('metadata.json'),
  schools: read('schools.json'),
  zones: read('zones.json'),
  communities: read('communities.json'),
  prices: read('prices.json'),
};

const REF_YEAR = 2026;

const schools = dataset.schools.map((school) => {
  const score = scoreSchool(school, { dimensions: DEFAULT_SCHOOL_DIMENSIONS });
  return {
    id: school.id,
    name: school.name,
    aliases: school.aliases ?? [],
    level: school.level,
    type: school.type,
    district: school.district,
    hasAttendanceZone: school.hasAttendanceZone,
    admissionMethod: school.admissionMethod,
    foundedYear: school.foundedYear ?? null,
    reputationTag: school.reputationTag ?? null,
    score: {
      total: score.total,
      coverage: score.coverage,
      dims: score.dims,
      missing: score.missing,
    },
    source: school.source,
    sourceGrade: school.sourceGrade,
  };
});

// 学校总分降序（同为静态排名，页面不再重算学校分）
const prices = latestPricesByCommunity(dataset.prices);
const communities = dataset.communities.map((community) => {
  const price = prices.get(community.id) ?? null;
  return {
    id: community.id,
    name: community.name,
    district: community.district,
    address: community.address,
    buildYear: community.buildYear ?? null,
    buildingAge: Number.isFinite(community.buildYear) ? REF_YEAR - community.buildYear : null,
    plotRatio: community.plotRatio ?? null,
    greenRate: community.greenRate ?? null,
    propertyFee: community.propertyFee ?? null,
    parkingRatio: community.parkingRatio ?? null,
    elevator: community.elevator ?? null,
    amenityScore: community.amenityScore ?? null,
    price: price
      ? {
          month: price.month,
          medianTotalPriceWan: price.medianTotalPriceWan,
          medianUnitPriceYuan: price.medianUnitPriceYuan,
          sampleCount: price.sampleCount,
          priceKind: price.priceKind ?? 'deal',
          sourceGrade: price.sourceGrade ?? 'public',
          capturedAt: price.capturedAt ?? null,
        }
      : null,
  };
});

const zones = dataset.zones.map((zone) => ({
  id: zone.id,
  schoolId: zone.schoolId,
  year: zone.year,
  scopeText: zone.scopeText,
  verified: Boolean(zone.verified),
  source: zone.source ?? null,
  publishedAt: zone.publishedAt ?? null,
  communities: zone.communities ?? [],
}));

// 用默认权重预跑一次，把"初次结果"固化进快照，便于页面首屏直接展示。
const housingBySchool = {};
for (const school of dataset.schools) {
  if (!school.hasAttendanceZone) continue;
  const result = housingCandidatesForSchool(dataset, school.id, {
    weights: DEFAULT_HOUSING_WEIGHTS,
    refYear: REF_YEAR,
  });
  if (result.error) continue;
  housingBySchool[school.id] = {
    zoneId: result.zone?.id ?? null,
    zoneScopeText: result.zone?.scopeText ?? null,
    zoneSource: result.zone?.source ?? null,
    zoneVerified: Boolean(result.zone?.verified),
    warnings: result.warnings ?? [],
    rows: result.candidates.map((candidate) => ({
      communityId: candidate.community.id,
      // 保留每个维度原始值与分数，前端调权重时只做加权，不再依赖后端
      dims: Object.fromEntries(
        Object.entries(candidate.dims).map(([key, dim]) => [
          key,
          { label: dim.label, raw: dim.raw ?? null, score: dim.score ?? null, weight: dim.weight ?? null },
        ]),
      ),
      comfortBreakdown: candidate.dims.comfort?.breakdown ?? {},
      total: candidate.total,
      coverage: candidate.coverage ?? null,
      coreComplete: candidate.coreComplete ?? null,
      coreCoverage: candidate.coreCoverage ?? null,
      missing: candidate.missing ?? [],
      confidence: candidate.confidence,
      zoneConfidence: candidate.zoneConfidence ?? 'low',
    })),
  };
}

// 排序：有评分按评分降序；无评分按"该施教区已对上小区数"降序，不用 0 分造假
schools.sort((a, b) => {
  const at = a.score.total;
  const bt = b.score.total;
  if (at !== null && bt !== null) return bt - at;
  if (at !== null) return -1;
  if (bt !== null) return 1;
  const ac = housingBySchool[a.id]?.rows?.length ?? 0;
  const bc = housingBySchool[b.id]?.rows?.length ?? 0;
  return bc - ac;
});

const snapshot = {
  metadata: {
    ...dataset.metadata,
    kind: 'static-snapshot',
    note: '初次跑出的静态榜单快照。页面读取本文件；预算/权重/α 在本地重新加权，不改变此处的学校分与归一化基准。',
    refYear: REF_YEAR,
    builtAt: new Date().toISOString(),
    defaultWeights: DEFAULT_HOUSING_WEIGHTS,
    defaultAlpha: 0.5,
    schoolDimensions: DEFAULT_SCHOOL_DIMENSIONS,
    dataQuality: computeDataQuality({
      schools: dataset.schools,
      communities: dataset.communities,
      prices: dataset.prices,
      zones: dataset.zones,
    }),
  },
  schools,
  zones,
  communities,
  housingBySchool,
};

const snapshotText = `${JSON.stringify(snapshot, null, 2)}\n`;
fs.writeFileSync(path.join(dataDir, 'snapshot.json'), snapshotText);

// 各平台适配层各自持有快照副本：这里按已知适配层列表同步（缺失则跳过）。
// 新增平台时把它的快照路径加到 TARGETS 即可，核心管道不感知平台。
const TARGETS = [
  ['DSH 插件', path.join(root, 'packages', 'dsh-plugin', 'data', 'snapshot.json')],
  ['静态站点', path.join(root, 'apps', 'web-public', 'data', 'snapshot.json')],
];
for (const [label, target] of TARGETS) {
  const dir = path.dirname(target);
  if (!fs.existsSync(path.dirname(dir))) continue;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(target, snapshotText);
  console.log(`已同步到 ${label}：${path.relative(root, target)}`);
}

console.log('快照已写入 data/nanjing-2026/snapshot.json');

console.log('学校', schools.length, '施教区', zones.length, '小区', communities.length);
console.log('数据质量', snapshot.metadata.dataQuality.status, '|', snapshot.metadata.dataQuality.reasons.join('；') || '无');
console.log('有学区房候选的学校', Object.keys(housingBySchool).length);
for (const [schoolId, block] of Object.entries(housingBySchool)) {
  const school = schools.find((item) => item.id === schoolId);
  console.log(` - ${school.name}: ${block.rows.length} 个小区，最高分 ${block.rows[0]?.total ?? '—'}`);
}
