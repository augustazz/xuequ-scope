# xuequ-scope

用公开数据比较学校与学区房：学校性质、施教区范围、总价/单价/舒适度加权评分，权重可调。

核心能力（评分、查询、质量判定）与平台（DSH 插件、静态站点）分离，同一套逻辑可发布到
GitHub Pages 或其他宿主。**不是官方排名，不能作为购房依据。**

## 仓库结构

```
packages/core             纯核心：评分/查询/质量/CSV/校验（零依赖，浏览器与 Node 通用）
packages/data-pipeline    数据管道：抓公告、解析施教区附件、构建快照（Node + Python）
packages/dsh-plugin       DSH 适配层：侧边栏页面 + Agent tool
apps/web-public           静态站点适配层：GitHub Pages 可直接部署
data/nanjing-2026         数据集与抓取快照
config/cities             按城市维护的数据源渠道清单
docs                      架构、数据源、工具与设计文档
```

详细分层见 [docs/architecture.md](docs/architecture.md)。

## 快速开始

```sh
# 测试（88 项）
node --test packages/*/test/*.test.js

# 端到端演示：学校榜 → 学区房 → 调权重
node packages/data-pipeline/scripts/demo.js

# 重建快照（会同步到 DSH 插件与静态站点）
node packages/data-pipeline/scripts/build-snapshot.js

# 构建静态站点到 dist/web-public（GitHub Pages 发布目录）
node apps/web-public/scripts/build.mjs

# 本地预览静态站点：http://127.0.0.1:4173/
node apps/web-public/scripts/serve.mjs
```

静态站点推送到 `main` 后由 `.github/workflows/pages.yml` 自动测试并发布到
GitHub Pages（首次需在仓库 Settings → Pages 把 Source 设为 GitHub Actions）。

无需安装第三方 Node 依赖。Python 工具需要 `python-docx`、`openpyxl`、`pypdf`、`lxml`
（工作区运行时已提供）；`.doc` 解析需要 macOS `textutil`。

## 数据现状

`data/nanjing-2026/` 是**第一版官方数据**（`status: official-zones`，质量等级 `verified`）：

| 数据 | 状态 | 说明 |
|---|---|---|
| 学校名单 + 施教区 | ✅ 官方 | 建邺 23 对、栖霞 36 对、秦淮 8 对；均带公告链接与发布日期 |
| 施教区范围原文 | ✅ 官方 | 存于 `zones.json` 的 `scopeText`，页面逐条展示 |
| 小区名称、所在区 | ✅ 官方 | 南京网上房地产公开挂牌，251 个真实小区 |
| 价格 | ⚠️ 挂牌价 | 非成交价，每条标 `priceKind: "listing"` |
| 舒适度子项 | ❌ 缺失 | 容积率/绿化率/物业费/车位比无公开渠道，留空不编造 |
| 学校评分 | ❌ 缺失 | 6 个维度暂无公开依据 → 榜单显示"数据不足"，不造假 |

只有建邺/栖霞/秦淮 3 个区有可解析的官方施教区文件；鼓楼、玄武、雨花台只有图片或正文，
按"不用 OCR"的原则暂未纳入。施教区范围多为"社区/村/道路"描述，与挂牌小区名颗粒度不同，
65 条里 8 条能直接对上挂牌小区，其余展示范围原文。

## 核心能力

`packages/core` 导出 40 个纯函数，主要入口：

| 函数 | 作用 |
|---|---|
| `scoreSchool` | 学校 6 维度加权评分 |
| `scoreHousingCandidates` | 学区房候选归一化 + 加权总分 |
| `combineScores` | 学校分与学区房分的联合总分（α 可调） |
| `listSchools` / `housingCandidatesForSchool` | 学校筛选、施教区匹配 |
| `computeDataQuality` | 数据集质量判定 |
| `validateDataset` | 引用完整性与字段校验 |
| `parseCsv` / `datasetFromCsv` | CSV 导入 |

## 数据管道

```sh
python3 packages/data-pipeline/scripts/data_tool.py search "建邺区 2026 招生" --top 5
python3 packages/data-pipeline/scripts/fetch_zones.py     # 抓官方施教区附件
python3 packages/data-pipeline/scripts/promote_real.py    # 生成正式数据集
node packages/data-pipeline/scripts/build-snapshot.js     # 生成快照
```

来源渠道按城市维护在 `config/cities/nanjing.json`，脚本只调用 `status: "verified"` 的渠道。
详见 [docs/data-sources.md](docs/data-sources.md) 与 [docs/tools-python.md](docs/tools-python.md)。

## 平台适配

| 平台 | 目录 | 说明 |
|---|---|---|
| DSH Desktop | `packages/dsh-plugin` | 左侧边栏"学区房"页 + `school_district` Agent tool |
| 静态站点 | `apps/web-public` | 无后端，`build.mjs` 产出可直接托管的 `dist/web-public` |

新增平台只需读同一份 `snapshot.json` 并调用 `@xuequ-scope/core`；
`build-snapshot.js` 的 `TARGETS` 里加一行即可同步数据副本。

## 文档

- [架构设计](docs/architecture.md)：分层、依赖方向、数据契约、扩展方式
- [数据源清单](docs/data-sources.md)：需要哪些数据、用哪个渠道、实测结果
- [数据更新流程](docs/data-update.md)：脚本操作说明
- [Python 工具集](docs/tools-python.md)：抓取与解析命令、踩坑记录
- [设计文档](docs/school-district-plugin-design.md)：评分维度、权重决策、里程碑

## 许可与声明

数据来自政府公开文件与公开挂牌信息，仅供个人参考。产品输出的是透明加权评分，
不是官方评估或排名；买学区房不等于一定入学，请以当年区教育局公告为准。
