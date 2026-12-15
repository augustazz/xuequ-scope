import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseCsv, toCsv } from '../src/csv.js';
import { datasetFromCsv, pricesFromCsv, schoolsFromCsv, zonesFromCsv } from '../src/csv.js';
import { validateDataset } from '../src/validate.js';

// 模板属于数据管道的输入，不放在核心包里
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../data-pipeline');
const template = (name) => fs.readFileSync(path.join(root, 'templates', name), 'utf8');

test('parseCsv: 带引号、转义、逗号和换行', () => {
  const rows = parseCsv('a,b\n"x, y","he said ""hi"""\n');
  assert.deepEqual(rows, [{ a: 'x, y', b: 'he said "hi"' }]);
});

test('parseCsv: BOM 与 CRLF 兼容', () => {
  const rows = parseCsv('\uFEFFa,b\r\n1,2\r\n');
  assert.deepEqual(rows, [{ a: '1', b: '2' }]);
});

test('toCsv: 需要时加引号并转义', () => {
  const text = toCsv([{ a: 'x,y', b: 'q"z' }]);
  assert.equal(text, 'a,b\n"x,y","q""z"');
});

test('模板 CSV 能完整解析为数据集并通过校验', () => {
  const dataset = datasetFromCsv({
    schools: template('schools.csv'),
    communities: template('communities.csv'),
    zones: template('zones.csv'),
    prices: template('prices.csv'),
  });
  assert.equal(dataset.schools.length, 2);
  assert.equal(dataset.schools[0].dimensionScores.academic, 80);
  assert.equal(dataset.schools[0].type, 'public');
  assert.equal(dataset.schools[1].hasAttendanceZone, false);
  assert.deepEqual(dataset.zones[0].communities, ['example-community-1']);
  assert.equal(dataset.zones[0].verified, true);
  assert.equal(dataset.prices[0].medianTotalPriceWan, 560);

  const report = validateDataset(dataset);
  assert.deepEqual(report.errors, []);
});

test('schoolsFromCsv: 缺失维度不会写入 0', () => {
  const [school] = schoolsFromCsv('id,name,level,type,district,hasAttendanceZone,admissionMethod,academic\ns,x,primary,public,鼓楼区,true,施教区登记入学,90');
  assert.deepEqual(school.dimensionScores, { academic: 90 });
});

test('zonesFromCsv: campus 列表用 | 分隔', () => {
  const [zone] = zonesFromCsv('schoolId,year,communities\ns,2026,a|b|c');
  assert.deepEqual(zone.communities, ['a', 'b', 'c']);
  assert.equal(zone.verified, false);
});

test('pricesFromCsv: 数字字段解析', () => {
  const [price] = pricesFromCsv('communityId,month,medianTotalPriceWan,medianUnitPriceYuan,sampleCount\nc,2026-11,500,40000,7');
  assert.equal(price.medianTotalPriceWan, 500);
  assert.equal(price.medianUnitPriceYuan, 40000);
  assert.equal(price.sampleCount, 7);
});

test('validateDataset: 能报出引用错误与非法字段', () => {
  const broken = {
    schools: [
      { id: 's1', name: '坏学校', level: 'middle', type: 'public', sourceGrade: 'demo', dimensionScores: { academic: 150 }, hasAttendanceZone: true },
      { id: 's1', name: '重复学校', level: 'primary', type: 'public', sourceGrade: 'demo', hasAttendanceZone: true },
    ],
    zones: [{ id: 'z1', schoolId: 'missing', year: 2026, communities: ['c-missing'], verified: false }],
    communities: [{ id: 'c1', name: '小区', sourceGrade: 'demo' }],
    prices: [{ communityId: 'c1', month: '2026/11', medianTotalPriceWan: -1, medianUnitPriceYuan: 40000, sampleCount: 0 }],
  };
  const report = validateDataset(broken);
  assert.equal(report.ok, false);
  const joined = report.errors.join('\n');
  assert.match(joined, /level 非法/);
  assert.match(joined, /id 重复/);
  assert.match(joined, /超出 0–100/);
  assert.match(joined, /引用不存在的学校 missing/);
  assert.match(joined, /引用不存在的小区 c-missing/);
  assert.match(joined, /month 格式/);
  assert.match(joined, /成交总价必须 > 0/);
  assert.match(joined, /样本量必须/);
});

test('当前数据集校验通过', () => {
  const dataDir = path.join(root, '../../data', 'nanjing-2026');
  const dataset = {
    metadata: JSON.parse(fs.readFileSync(path.join(dataDir, 'metadata.json'), 'utf8')),
    schools: JSON.parse(fs.readFileSync(path.join(dataDir, 'schools.json'), 'utf8')),
    zones: JSON.parse(fs.readFileSync(path.join(dataDir, 'zones.json'), 'utf8')),
    communities: JSON.parse(fs.readFileSync(path.join(dataDir, 'communities.json'), 'utf8')),
    prices: JSON.parse(fs.readFileSync(path.join(dataDir, 'prices.json'), 'utf8')),
  };
  const report = validateDataset(dataset);
  assert.deepEqual(report.errors, []);
  // 官方施教区文件已核对：不应再有"未核对"警告
  assert.ok(!report.warnings.some((w) => w.includes('未核对')));
});
