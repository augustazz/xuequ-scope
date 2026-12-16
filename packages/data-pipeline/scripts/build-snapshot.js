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

import { computeDataQuality, latestPricesByCommunity } from '../../core/src/index.js';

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

const schools = dataset.schools.map((school) => {
  return {
    id: school.id,
    name: school.name,
    aliases: school.aliases ?? [],
    level: school.level,
    type: school.type,
    district: school.district,
    address: school.address ?? null,
    sourceUrl: school.sourceUrl ?? null,
    sourcePublishedAt: school.sourcePublishedAt ?? null,
    hasAttendanceZone: school.hasAttendanceZone,
    admissionMethod: school.admissionMethod,
    foundedYear: school.foundedYear ?? null,
    tags: school.tags ?? [],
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
    source: community.source ?? null,
    sourceGrade: community.sourceGrade ?? null,
    buildYear: community.buildYear ?? null,
    buildYear: community.buildYear ?? null,
    plotRatio: community.plotRatio ?? null,
    greenRate: community.greenRate ?? null,
    propertyFee: community.propertyFee ?? null,
    parkingRatio: community.parkingRatio ?? null,
    elevator: community.elevator ?? null,
    tags: community.tags ?? [],
    price: price
      ? {
          month: price.month,
          medianTotalPriceWan: price.medianTotalPriceWan,
          medianUnitPriceYuan: price.medianUnitPriceYuan,
          sampleCount: price.sampleCount,
          priceKind: price.priceKind ?? 'deal',
          sourceGrade: price.sourceGrade ?? 'public',
          capturedAt: price.capturedAt ?? null,
          source: price.source ?? null,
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
schools.sort((a, b) => a.district.localeCompare(b.district, 'zh-CN') || a.name.localeCompare(b.name, 'zh-CN'));

const tagCatalog = read('tag-catalog.json');
const tagValues = read('tag-values.json');
const schoolResearch = read('research/published-profiles.json');

const snapshot = {
  metadata: {
    ...dataset.metadata,
    kind: 'static-snapshot',
    note: '学校档案、年度施教区和关联小区的公开信息快照；标签值保留来源证据。',
    builtAt: new Date().toISOString(),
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
  tagCatalog,
  tagValues,
  schoolResearch,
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
console.log('标签词典', tagCatalog.length, '项；已维护标签值', tagValues.length, '条；学校画像', schoolResearch.length, '所');
