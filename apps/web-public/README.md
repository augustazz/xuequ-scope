# @xuequ-scope/web-public

静态站点适配层：无后端，读 `data/snapshot.json`；页面只做取数、状态与渲染，
筛选/权重重算/预算过滤/联合分/质量判定全部调用 `@xuequ-scope/core` 的 `snapshot.js`。

```sh
node apps/web-public/scripts/build.mjs           # 产出 dist/web-public
node apps/web-public/scripts/serve.mjs           # 本地预览 http://127.0.0.1:4173/
node apps/web-public/scripts/serve.mjs --dir dist/web-public --port 4173
```

产物结构：

```
dist/web-public/
├─ index.html
├─ app.js             页面逻辑（只 import ./core/snapshot.js 等核心模块）
├─ styles.css         桌面/移动端响应式样式，跟随系统暗色模式
├─ core/*.js          核心包源码（浏览器原生 ES module）
├─ data/snapshot.json 数据快照
└─ .nojekyll
```

## 发布到 GitHub Pages

推送到 `main` 后，`.github/workflows/pages.yml` 会运行测试、构建并把 `dist/web-public`
发布为 Pages 站点。首次使用时在仓库 Settings → Pages 把 Source 设为 **GitHub Actions**。

页面地址：`https://<owner>.github.io/<repo>/`。页面全部使用相对路径，可在子路径下直接工作。

本地等价命令：

```sh
npm test
node apps/web-public/scripts/build.mjs
```

## 页面功能

- 学段切换（小学 / 初中）、区筛选、校名搜索
- 预算上限过滤；总价 / 单价 / 舒适度三个权重滑块 + 学校权重 α 滑块，总分与排序即时重算
- 施教区范围原文 + 公告来源链接；候选小区表格（挂牌价标注“非成交价”）、置信度、样本量
- 学校评分维度明细展开；数据缺失时显示“数据不足”，不构造数字
- 顶部数据质量角标由 `snapshotQuality` 判定，始终保留“非官方排名”文案
- 相对路径 + `fetch('./data/snapshot.json')`，可部署在任意静态托管或子路径
