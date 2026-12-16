# 架构设计（xuequ-scope）

> 本文描述目标方案：学校信息聚合、施教区关联、小区原始数据与标签浏览。当前原型仍含学校/小区评分实现，属于待迁移的旧功能。

> 目标：把**核心能力**（学校/小区查询、施教区关联、标签读取、数据质量判定）与**平台绑定**（DSH 插件、静态站点、Node/Python 抓取）
> 拆开，使同一套核心能发布到 GitHub Pages 或其他平台，而不用改业务逻辑。

## 1. 分层

```
┌─────────────────────────────────────────────────────────────┐
│ 适配层（平台绑定）                                            │
│  packages/dsh-plugin     DSH 侧边栏页面 + Agent tool          │
│  apps/web-public         GitHub Pages 静态站点（无后端）        │
└─────────────────────────────────────────────────────────────┘
                     ↓ 只调用公开 API
┌─────────────────────────────────────────────────────────────┐
│ 核心层（纯函数，零依赖，可移植）                               │
│  packages/core/src                                            │
│    scoring.js   旧原型的小区参考评分（目标方案不调用）            │
│    query.js     学校筛选、施教区查找、关联小区                   │
│    quality.js   数据质量判定（demo/partial/verified）           │
│    csv.js       CSV ↔ 数据集                                   │
│    validate.js  引用完整性、字段范围、来源标注                  │
│    snapshot.js  快照读取、查询与筛选                             │
└─────────────────────────────────────────────────────────────┘
                     ↑ 产出快照
┌─────────────────────────────────────────────────────────────┐
│ 数据管道（Node + Python）                                      │
│  packages/data-pipeline                                       │
│    src/         抓取与解析（sources / zone-doc / city-config）  │
│    scripts/     公告→附件→施教区→数据集→快照                    │
│    templates/   人工导入 CSV 模板                              │
└─────────────────────────────────────────────────────────────┘
                     ↑ 读取
┌─────────────────────────────────────────────────────────────┐
│ 数据（仓库根，平台无关的输入）                                  │
│  data/nanjing-2026/   正式数据集 + snapshot.json               │
│  config/cities/*.json 按城市维护的数据源渠道清单                 │
└─────────────────────────────────────────────────────────────┘
```

**依赖方向严格单向**：数据 → 数据管道 → 核心 → 适配层。核心层不知道数据在哪、页面长什么样。

## 2. 包与职责

| 包 | 位置 | 职责 | 依赖 | 能跑在哪 |
|---|---|---|---|---|
| `@xuequ-scope/core` | `packages/core` | 评分、查询、质量判定、CSV、校验 | 无 | 浏览器 / Node / Edge / 测试 |
| `@xuequ-scope/data-pipeline` | `packages/data-pipeline` | 抓公开数据、解析附件、构建快照 | core + Node | Node / Python |
| `@xuequ-scope/dsh-plugin` | `packages/dsh-plugin` | DSH 页面与 Agent tool | core | DSH Desktop |
| `@xuequ-scope/web-public` | `apps/web-public` | 静态站点（Pages） | core | 任意静态托管 |

### 2.1 核心为什么是可移植的

`packages/core/src` 里没有任何 `node:` 模块、没有 `fs`、没有 `fetch`、没有 DOM。
它只接收"已经加载好的数据集对象"并返回新对象。因此同一份代码既能给 Node 脚本用，
也能被浏览器以原生 ES module 直接 `import`。

> 当前唯一的例外是 `csv.test.js` 读模板、`query.test.js` 读数据：那是**测试**在准备输入，
> 不是核心能力本身依赖文件系统。

### 2.2 数据管道为什么单独一层

抓取需要网络、文件系统、限速重试、Python 的 docx/xlsx 解析——这些都不该进入核心，
也不该被"发布到 Pages 的浏览器页面"加载。管道把外部数据变成**一份静态快照**，
核心与适配层只消费快照。

## 3. 数据契约（快照）

各适配层读的都是同一份 `snapshot.json`：

```jsonc
{
  "metadata": {
    "city": "南京", "year": 2026,
    "status": "official-zones",
    "dataQuality": { "status": "verified", "reasons": [] }
  },
  "schools": [{ "id","name","level","type","district","address","source","tags": ["tag-record-id"] }],
  "zones":   [{ "id","schoolId","year","scopeText","source","publishedAt","verified","communities" }],
  "communities": [{ "id","name","district","attributes": {},"prices": [],"tags": ["tag-record-id"] }],
  "tagDefinitions": [{ "id","appliesTo","category","valueType","unit","allowedValues" }],
  "tagRecords": [{ "id","entityType","entityId","tagId","value","period","source","sourceType","reviewStatus","publicationStatus","updatedAt","sampleCount" }]
}
```

快照同步由 `packages/data-pipeline/scripts/build-snapshot.js` 负责；它的 `TARGETS`
列出各适配层的数据副本路径，新增平台只需往列表里加一行。

学校、小区、施教区和价格是结构化主数据；标签通过 `entityType + entityId + tagId` 关联，不复制主数据。施教区记录中的小区 ID 是学校与小区关系的唯一来源，不再维护 `housingBySchool` 评分副本。标签字典使用受控 ID 与值类型；每条标签值带来源、时间、核验状态和发布状态，问卷类附样本和方法。

### 2.3 已知重复（有意保留）

`packages/dsh-plugin/lib/client.js` 里有一份 `housingTotal` 与默认权重，和
`packages/core/src/scoring.js` 是同一条公式。原因是 DSH 浏览器端的 `require` 只能解析
client 模块表里的包，核心包没有 client bundle，直接 `require('@xuequ-scope/core')` 会失败。
因此保留镜像副本，并在两处注释里互相指向；改规则时两处同步。
后续可为核心包生成 client bundle 后再收敛为一处。

## 4. 平台适配层怎么写

适配层只做两件事：**取快照**、**渲染**；筛选与施教区关联调用核心查询函数。

- DSH 插件：`lib/index.js` 提供一条只读路由 + 一个 Agent tool；`lib/client.js` 用
  `require('@xuequ-scope/core')` 拿评分函数，不重复实现权重逻辑。
- 静态站点：`app.js` 只 import `./core/snapshot.js`（构建时由 `build.mjs` 从 `packages/core/src` 拷贝），
  `fetch('./data/snapshot.json')`；学校筛选、施教区关联、小区过滤、标签展示和质量判定调用核心，页面只做状态与 DOM。目标方案不计算学校或小区综合分。
  `apps/web-public/scripts/build.mjs` 把页面 + core 源码 + 快照拷进 `dist/web-public/`，
  由 `.github/workflows/pages.yml` 在 push main 后测试并发布为 GitHub Pages。

新增平台（命令行、小程序、其他宿主）时：复制 `apps/web-public` 的模式，或在
`build-snapshot.js` 的 `TARGETS` 里加一个输出目录。

## 5. 目录树

```
xuequ-scope/
├─ packages/
│  ├─ core/              # 纯核心（可发布 npm）
│  │  ├─ src/            scoring · query · quality · csv · validate · snapshot · index
│  │  └─ test/
│  ├─ data-pipeline/     # 抓取与快照（Node + Python）
│  │  ├─ src/            sources · zone-doc · city-config
│  │  ├─ scripts/        更新流程、快照构建、import-csv、demo
│  │  ├─ templates/      人工导入模板
│  │  └─ test/
│  └─ dsh-plugin/        # DSH 适配层
│     ├─ lib/            index.js（Host）· client.js（页面）
│     ├─ locale/ icon.svg cordis.patch.yml
│     └─ data/snapshot.json
├─ apps/
│  └─ web-public/        # 静态站点适配层
│     ├─ index.html · app.js · styles.css
│     ├─ scripts/        build.mjs · serve.mjs
│     └─ data/snapshot.json
├─ data/nanjing-2026/    # 数据集 + sources/ 抓取快照
├─ config/cities/        # 数据源渠道清单（按城市）
├─ docs/                 # 架构、数据源、工具、设计文档
├─ package.json          # workspace 根
└─ pnpm-workspace.yaml
```

## 6. 命名

项目名 **xuequ-scope**（"学区范围" + "scope/观察" 双关）。

原候选 `schoolscope` 在 GitHub 上已有 13 个同名仓库，区分度不足，因此改用 `xuequ-scope`。
包作用域 `@xuequ-scope/*`；DSH 插件包名 `@xuequ-scope/dsh-plugin`，
本地安装时仍可用目录路径。

## 7. 演进建议

| 阶段 | 动作 |
|---|---|
| 现在 | 核心/管道/适配层已拆分；静态站点可部署到 GitHub Pages；测试 88 项 |
| 下一步 | 把 `packages/core` 加 `exports` 与类型声明（`.d.ts`）后可独立发 npm |
| 已完成 | 静态站点功能可用：GitHub Actions 测试 + 构建 + 发布 Pages（`.github/workflows/pages.yml`） |
| 后续 | 数据管道接入 CI：定时抓取 → 校验 → 提交快照 → 触发 Pages 重新部署 |
| 后续 | 新城市：加 `config/cities/<id>.json` + 数据目录，核心与适配层不改 |
