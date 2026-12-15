# @xuequ-scope/web-public

静态站点适配层：无后端，读 `data/snapshot.json`，评分直接用 `@xuequ-scope/core`。

```sh
node apps/web-public/scripts/build.mjs      # 产出 dist/web-public
```

产物结构：

```
dist/web-public/
├─ index.html
├─ core/*.js           核心包源码（浏览器原生 ES module）
├─ data/snapshot.json  数据快照
└─ .nojekyll
```

把该目录内容推到 GitHub Pages（`gh-pages` 分支或 Pages 的 publish 目录）即可。

> 注：本次仅完成结构与文档拆分，未针对 Pages 做功能验证与兼容性打磨。
