/** 演示：学校评分 → 施教区 → 学区房评分 → 调权重 → 联合分。 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoreSchool } from '@xuequ-scope/core';
import { housingCandidatesForSchool, listSchools, withJointScore } from '@xuequ-scope/core';

const dataDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../data/nanjing-2026');
const read = (name) => JSON.parse(fs.readFileSync(path.join(dataDir, name), 'utf8'));

const dataset = {
  metadata: read('metadata.json'),
  schools: read('schools.json'),
  zones: read('zones.json'),
  communities: read('communities.json'),
  prices: read('prices.json'),
};

function show(title) {
  console.log(`\n=== ${title} ===`);
}

show('1. 南京小学 · 按学校总分排序');
for (const school of listSchools(dataset, { level: 'primary' })) {
  console.log(
    `${school.name.padEnd(26, ' ')} ${school.type === 'public' ? '公办' : '民办'} ${school.district.padEnd(4, ' ')} ` +
      `总分 ${school.score.total}  (覆盖率 ${(school.score.coverage * 100).toFixed(0)}%)`,
  );
}

const schoolId = 'nj-lsl';
show(`2. ${dataset.schools.find((s) => s.id === schoolId).name} · 学区房（默认权重 总价45/单价35/舒适度20）`);
let result = housingCandidatesForSchool(dataset, schoolId, { weights: { totalPrice: 45, comfort: 20, unitPrice: 35 } });
console.log('施教区已核对:', result.zone.verified, '公开来源:', result.zone.source);
for (const c of result.candidates) {
  console.log(
    `${c.community.name.padEnd(20, ' ')} 总价 ${c.dims.totalPrice.raw}万/${c.dims.totalPrice.score}分 ` +
      `单价 ${c.dims.unitPrice.raw}元/${c.dims.unitPrice.score}分 ` +
      `舒适度 ${c.dims.comfort.score}分  总分 ${c.total} [${c.confidence}] 联合 ${c.joint}`,
  );
}
console.log('warnings:', result.warnings);

show('3. 把权重改成 总价60/舒适度20/单价20（同一批候选，只改权重）');
result = housingCandidatesForSchool(dataset, schoolId, { weights: { totalPrice: 60, comfort: 20, unitPrice: 20 } });
for (const c of result.candidates) {
  console.log(`${c.community.name.padEnd(20, ' ')} 总分 ${c.total} 联合 ${c.joint}`);
}

show('4. 预算过滤：总价 ≤ 500 万');
result = housingCandidatesForSchool(dataset, schoolId, { budgetWan: 500 });
console.log('候选数:', result.candidates.length);
for (const c of result.candidates) {
  console.log(`${c.community.name} 总价 ${c.dims.totalPrice.raw}万 总分 ${c.total}`);
}

show('5. 联合分 alpha 变化（学校分固定，学区房分固定）');
const base = housingCandidatesForSchool(dataset, schoolId);
const schoolScore = scoreSchool(dataset.schools.find((s) => s.id === schoolId)).total;
for (const alpha of [0.3, 0.5, 0.7]) {
  const withAlpha = withJointScore(base.candidates, schoolScore, alpha);
  console.log(
    `alpha=${alpha} (学校权重): ` +
      withAlpha.map((c) => `${c.community.name}=${c.joint}`).join(' | '),
  );
}

show('6. 民办学校没有施教区，不匹配学区房');
const privateSchool = dataset.schools.find((s) => s.id === 'nj-zy-wgy');
console.log(housingCandidatesForSchool(dataset, privateSchool.id).error);
