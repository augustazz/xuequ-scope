/**
 * 静态站点构建：把"核心包 + 快照数据 + 页面文件"组装成可直接部署到 GitHub Pages 的目录。
 *
 * 产物（默认 dist/web-public/）：
 *   index.html, app.js, styles.css
 *   core/*.js          —— @xuequ-scope/core 的源码拷贝（浏览器原生 ES module，无需打包器）
 *   data/snapshot.json —— 当前数据集快照
 *
 * 为什么不用打包器：核心包是零依赖纯 ES module，浏览器可直接 import；
 * 少一个构建链，Pages 上少一处可能坏掉的地方。
 *
 * 用法：node apps/web-public/scripts/build.mjs [--out dist/web-public]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, '..');
const repoRoot = path.resolve(appDir, '..', '..');

const arg = process.argv.indexOf('--out');
const outDir = path.resolve(repoRoot, arg > 0 ? process.argv[arg + 1] : path.join('dist', 'web-public'));

const coreDir = path.join(repoRoot, 'packages', 'core', 'src');
const snapshotFile = path.join(repoRoot, 'data', 'nanjing-2026', 'snapshot.json');
const pageFiles = ['index.html', 'app.js', 'styles.css'];

function fail(message) {
  console.error(`构建失败：${message}`);
  process.exit(1);
}

if (!fs.existsSync(coreDir)) fail(`找不到核心包目录：${coreDir}`);
if (!fs.existsSync(snapshotFile)) fail(`找不到快照：${snapshotFile}（先运行 node packages/data-pipeline/scripts/build-snapshot.js）`);
for (const name of pageFiles) {
  if (!fs.existsSync(path.join(appDir, name))) fail(`找不到页面文件：${path.join(appDir, name)}`);
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, 'core'), { recursive: true });
fs.mkdirSync(path.join(outDir, 'data'), { recursive: true });

// 页面文件
for (const name of pageFiles) {
  fs.copyFileSync(path.join(appDir, name), path.join(outDir, name));
}

// core：拷贝纯 ES module 源码
let coreFiles = 0;
for (const name of fs.readdirSync(coreDir)) {
  if (!name.endsWith('.js')) continue;
  fs.copyFileSync(path.join(coreDir, name), path.join(outDir, 'core', name));
  coreFiles += 1;
}

// data：快照
fs.copyFileSync(snapshotFile, path.join(outDir, 'data', 'snapshot.json'));

// GitHub Pages 上不希望被 Jekyll 处理
fs.writeFileSync(path.join(outDir, '.nojekyll'), '');

const bytes = (file) => fs.statSync(file).size;
const total = fs.readdirSync(outDir, { recursive: true })
  .map((entry) => path.join(outDir, entry))
  .filter((entry) => fs.statSync(entry).isFile())
  .reduce((sum, entry) => sum + bytes(entry), 0);

console.log(`已生成静态站点：${path.relative(repoRoot, outDir)}`);
console.log(`  core 模块 ${coreFiles} 个，快照 ${(bytes(path.join(outDir, 'data', 'snapshot.json')) / 1024).toFixed(0)} KB，合计 ${(total / 1024).toFixed(0)} KB`);
console.log('  本地预览：node apps/web-public/scripts/serve.mjs');
console.log('  部署：推送 main 后由 GitHub Actions 自动发布到 Pages（见 .github/workflows/pages.yml）。');
