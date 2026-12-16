# xuequ-scope

南京学校信息聚合平台：以学校档案为入口，关联年度施教区与周边小区，集中展示可核验的信息、来源和更新时间。学校与小区可使用受控标签描述不同维度；不生成推荐指数、排名或综合分。

当前方案覆盖鼓楼、玄武、秦淮、建邺、雨花台、栖霞、浦口和江北新区。施教区及小区关联按来源和年份维护；标签保留来源、时间与核验状态，资料缺失时明确显示暂无记录。

## 仓库结构

```
packages/core             纯核心：学校档案查询、数据质量、CSV 与校验（零依赖，浏览器与 Node 通用）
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
# 当前演示：按学校查看施教区与关联小区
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

`data/nanjing-2026/` 是南京 2026 年数据快照。学校是浏览入口，施教区、小区、挂牌记录和标签都通过学校档案查看；不设独立小区目录，也不计算推荐分数。

| 数据 | 状态 | 说明 |
|---|---|---|
| 学校档案 + 施教区 | ✅ 官方来源 | 当前 164 所学校、164 条施教区记录；浦口与江北新区按官方融合口径归档 |
| 施教区范围原文 | ✅ 官方 | 存于 `zones.json` 的 `scopeText`，页面逐条展示 |
| 关联小区 | ⚠️ 部分关联 | 257 个小区档案；25 条施教区已关联小区，其余保留官方范围原文 |
| 价格 | ⚠️ 挂牌价 | 280 条挂牌样本，非成交价，每条标 `priceKind: "listing"`；江北新区渠道当前返回 404 |
| 舒适度子项 | ❌ 缺失 | 容积率/绿化率/物业费/车位比无公开渠道，留空不编造 |
| 学校标签 | ⚠️ 待整理 | 四星率、师资、教学氛围等按可核验资料逐项维护，不合成为分数 |

浦口与江北新区的 2026 招生资料由新区按“江北新区（浦口区）”融合发布，不能据此拆成两套区级数据。挂牌样本目前覆盖 6 个核心区和浦口；江北新区缺少挂牌样本。施教区原文与挂牌小区名称颗粒度不同，只有确认关联的记录才展示为学校关联小区，不根据名称或行政区猜测关系。

## 核心能力

`packages/core` 导出 40 个纯函数，主要入口：

| 函数 | 作用 |
|---|---|
| `listSchools` / `housingCandidatesForSchool` | 学校筛选、施教区匹配 |
| `computeDataQuality` | 数据集质量判定 |
| `validateDataset` | 引用完整性与字段校验 |
| `parseCsv` / `datasetFromCsv` | CSV 导入 |

学校档案是网页与插件的共同入口；小区搜索仅筛选当前学校档案中的关联小区。标签用于补充描述，不合成为分数。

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
- [设计文档](docs/school-district-plugin-design.md)：产品定位、标签库、数据模型与迁移计划

## 许可与声明

数据来自政府公开文件与公开挂牌信息，仅供参考。学校档案、施教区和小区信息均应核对来源及适用年份；实际招生政策以当年区教育局公告为准。
