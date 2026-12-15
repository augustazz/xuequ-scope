/**
 * 从 CSV 导入并生成数据集 JSON。
 *
 * 用法：
 *   node scripts/import-csv.js <目录>
 * 目录内需要 schools.csv / communities.csv / zones.csv / prices.csv，
 * 可选的 metadata.json；输出到 data/imported-<日期过>/。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { datasetFromCsv } from '@xuequ-scope/core';
import { validateDataset } from '@xuequ-scope/core';

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const inputDir = path.resolve(process.argv[2] ?? path.join(workspace, 'templates'));
const readMaybe = (name) => {
  const file = path.join(inputDir, name);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
};

const metadataText = readMaybe('metadata.json');
const dataset = datasetFromCsv({
  schools: readMaybe('schools.csv'),
  communities: readMaybe('communities.csv'),
  zones: readMaybe('zones.csv'),
  prices: readMaybe('prices.csv'),
  metadata: metadataText ? JSON.parse(metadataText) : undefined,
});

const report = validateDataset(dataset);
if (!report.ok) {
  console.error('校验失败：');
  for (const error of report.errors) console.error(' -', error);
  process.exit(1);
}

const date = new Date().toISOString().slice(0, 10);
const outDir = path.join(workspace, 'data', `imported-${date}`);
fs.mkdirSync(outDir, { recursive: true });
for (const key of ['metadata', 'schools', 'zones', 'communities', 'prices']) {
  fs.writeFileSync(path.join(outDir, `${key}.json`), `${JSON.stringify(dataset[key], null, 2)}\n`);
}

console.log('导入成功：', outDir);
console.log('学校', dataset.schools.length, '施教区', dataset.zones.length, '小区', dataset.communities.length, '价格', dataset.prices.length);
if (report.warnings.length) {
  console.log('警告：');
  for (const warning of report.warnings) console.log(' -', warning);
}
