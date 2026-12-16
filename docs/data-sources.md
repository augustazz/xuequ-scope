# 城市数据源清单

每个城市的数据渠道维护在 `config/cities/<cityId>.json`。脚本只调用 `status: "verified"` 的渠道，
其余渠道在报告里标记为跳过。新增城市时复制配置、替换 endpoint 即可，不改脚本代码。

## 命令

```sh
node packages/data-pipeline/scripts/update-data.js channels              # 打印渠道清单与验证状态
node packages/data-pipeline/scripts/update-data.js all                   # 抓公告 + 名录 + 挂牌，校验并重建快照
node packages/data-pipeline/scripts/update-data.js announcements         # 只抓施教区公告候选
node packages/data-pipeline/scripts/update-data.js schools               # 只抓学校名录（并对照正式数据）
node packages/data-pipeline/scripts/update-data.js listings              # 只抓挂牌快照
node packages/data-pipeline/scripts/update-data.js import-deals <csv>    # 人工核对后的成交价
node packages/data-pipeline/scripts/update-data.js validate | snapshot
node packages/data-pipeline/scripts/update-data.js all --city nanjing --pages 3
```

也可用 `npm run update` / `update:announcements` / `update:schools` / `update:listings`。

## 需要哪些数据 → 用哪个渠道

| # | 数据 | 渠道 id | 状态 | 来源 / 调用方式 | 实测 |
|---|---|---|---|---|---|
| 1 | 施教区公告发现 | `nj-gov-notice-search` | ✅ verified | 南京市政府站内搜索 API `https://www.nanjing.gov.cn/igs/front/search.jhtml`，`code` 从 `site/zgnj/_searchConfig.js` 动态读取 | 26 条 2026 公告，覆盖 9 个发布单位，0 失败 |
| 2 | 公告正文 | `nj-zone-notice-pages` | ✅ verified | 各区教育局/区政府 TRS 页面（公告 URL 由渠道 1 给出） | 26 条全部可抓；8 条抽出 38 个候选，18 条正文为图片需人工 |
| 3 | 学校名录（名称/地址/性质/学段） | `nj-school-directory` | ✅ verified | 各区"义务教育学校名录"公告，经渠道 1 检索 | 玄武 35 所、秦淮 49 所，共 131 条；0 冲突 |
| 4 | 二手房挂牌（辅助） | `njhouse-stock-listings` | ✅ verified | 南京网上房地产 `https://njzl.njhouse.com.cn/stock/houselist/{d-N_p-N}`，区域编号从页面读取 | 240 条挂牌 / 6 区 / 每区 2 页，聚合 221 个小区，0 失败 |
| 5 | 二手房成交价 | `nj-deal-prices` | ⚠️ no-public-api | 无公开接口（贝壳/链家/安居客均有登录墙或验证码） | 走 `templates/prices.csv` 人工整理 + `import-deals` |
| 6 | 招生政策 | `nj-admission-policy` | ✅ verified | 南京市教育局《2026 年义务教育招生入学工作问答》 | 规则依据，不产出结构化数据 |

### 南京按区采集现状与落地顺序

南京 v1 先覆盖 8 区：鼓楼、玄武、秦淮、建邺、雨花台、栖霞、浦口、江北新区。配置中的 `coreDistricts` 目前只有前 6 区；公告发现和学校名录脚本都按这个列表生成检索词。现有抓取快照中，公告候选标题覆盖雨花台、六合、高淳、鼓楼、建邺、玄武、秦淮、栖霞，尚不能据此认定这些区的小学/初中施教区均已采齐；六合、高淳候选保留作原始资料，但不纳入 v1 核验范围。学校名录只有玄武和秦淮数据；挂牌样本只有前 6 区。浦口、江北新区尚无目标数据的现有快照证据。

| 区 | 公告候选快照 | 学校名录快照 | 挂牌快照 | 落地动作 |
|---|---|---|---|---|
| 鼓楼、玄武、秦淮、建邺、雨花台、栖霞 | 有候选；需按学段、公告类别检查是否齐全 | 玄武、秦淮有；其余需补 | 有 | 先补齐当年小学/初中正式施教区附件和缺失名录 |
| 浦口、江北新区 | 当前快照未见 | 无 | 无 | 优先确认官方发布入口，再按学段检索、采集并人工核验 |
| 六合、高淳 | 有公告候选，但不属于 v1 范围 | 无 | 无 | 原始候选保留，不纳入当前更新批次 |
| 江宁、溧水 | 当前快照未见，且不属于 v1 范围 | 无 | 无 | 暂不采集 |

以上是**本仓库现有快照的覆盖状况**，不是对各区是否公开数据的判断。`announcements.json` 当前没有标准化的区字段；公告区属应从标题、发布单位或来源域名解析，并保留“待确认”状态，不能把搜索关键词所在区直接当成公告所属区。

### 提效方案：统一采集器，按区配置

不为 8 个目标区各写一套脚本。南京先使用一套采集、解析和校验流程，区差异放在配置中：官方入口、检索关键词、附件链接规则、文件类型、学段标题特征及解析器类型。某区格式特殊时，只增加对应的解析器配置或小型适配函数。

1. **发现与归属**：按 8 个目标区 × 小学/初中生成检索任务；搜索结果按规范化 URL 去重，抓正文一次。区属依据标题、发布单位、来源域名综合判定；无法判定的进人工队列。市级综合公告只作索引，不代替区级施教区附件。
2. **附件优先解析**：优先获取公告链接的原始附件，按 HTML、PDF、DOC/DOCX、XLS/XLSX 分派现有解析能力；图片公告只对附件执行 OCR，并保存原文件供人工复核。文本启发式抽取结果始终是候选，不自动覆盖正式 `zones.json`。
3. **名录增量更新**：每区每年抓取最新学校名录，与上一版本和 `schools.json` 做差异报告；名称、学段、性质变更进入人工核对，不重复导入未变化的记录。当前名录抓取的异常需要按区写入报告，不能静默忽略。
4. **价格分层**：官方挂牌数据仅作为挂牌参考，按来源实际覆盖区抓取；成交价继续走有来源、采集日期和样本数的人工 CSV 导入。未采到的区标记“无数据”，不以挂牌价或周边区数据伪装成交价。
5. **以覆盖报告驱动工作**：每次更新输出“区 × 学段 × 数据类型”的状态：未发现、已发现、已抓取、待人工核验、已入正式数据、失败/过期。先补缺项，再处理已覆盖区的重复公告，减少人工逐篇翻查。

近期最有效的工作不是增加更多评分字段，而是把公告与名录覆盖从现有 6 区扩展到目标 8 区，并令每条来源记录具备标准化的 `district`、`level`、`documentType`、`publishedAt`、`sourceUrl`、`contentHash` 和 `reviewStatus`。这样可增量更新、自动识别重复/变更，并把人工核对集中到新文件和解析失败项。

### 为什么成交价没有自动渠道

实测结论（2026-12-15）：

| 站点 | 结果 |
|---|---|
| `nj.ke.com` / `nj.lianjia.com` | 302 跳转登录页；`/chengjiao/` 返回验证码页 |
| `nanjing.anjuke.com` | robots 对多数 UA 直接 `Disallow: /` |
| 南京网上房地产 `njzl.njhouse.com.cn/stock` | 只有**挂牌**，无成交明细 |
| 南京市政府站内搜索 | 有政策公告，无小区级成交价 |

所以成交价保持人工导入，这是产品里唯一"必须人来做"的数据环节。

## 配置结构（`config/cities/nanjing.json`）

```jsonc
{
  "cityId": "nanjing",
  "city": "南京",
  "dataset": "data/nanjing-2026",
  "year": 2026,
  "districts": ["玄武区", "秦淮区", "建邺区", "鼓楼区", "浦口区", "栖霞区", "雨花台区", "江宁区", "六合区", "溧水区", "高淳区", "江北新区"],
  "targetDistricts": ["鼓楼区", "玄武区", "秦淮区", "建邺区", "雨花台区", "栖霞区", "浦口区", "江北新区"],
  "channels": [
    {
      "id": "nj-gov-notice-search",
      "dataset": "zones",              // zones | schools | prices | policy
      "stage": "公告发现",
      "kind": "notice-index",          // 决定用哪个适配器
      "status": "verified",            // verified | no-public-api | manual
      "sourceGrade": "official",
      "endpoint": "https://www.nanjing.gov.cn/igs/front/search.jhtml",
      "configUrl": "https://www.nanjing.gov.cn/site/zgnj/_searchConfig.js",
      "params": { "siteId": 10, "pageSize": 8 },
      "rateLimitMs": 350,
      "keywords": ["{district} {year} 小学施教区", "..."],
      "measured": "26 条公告，0 失败"   // 验证记录，改渠道时一并更新
    }
  ]
}
```

落地时，公告和学校名录任务应从 `targetDistricts` 生成任务；`districts` 继续作为城市完整行政区列表。现有脚本读取 `coreDistricts`，需要调整后浦口、江北新区才会进入采集任务。

字段约定：
- `status` 只有 `verified` 才会被脚本调用；`no-public-api` / `manual` 在报告里列出但跳过。
- `measured` 记录最近一次实测结果，渠道失效时它是判断依据。
- `keywords` / `queries` 用 `{district}`、`{year}`、`{city}` 占位。

## 输出文件（都在 `data/<city>-<year>/sources/`）

| 文件 | 内容 | 是否可直接用 |
|---|---|---|
| `announcements.json` | 公告候选 + 学校→范围片段（`confidence: "candidate"`） | ❌ 必须人工核对 |
| `school-directory.json` | 学校名称、地址、公办/民办、学段 | ✅ 结构可信，评分仍需补 |
| `school-directory-diff.json` | 名录 ↔ 正式 `schools.json` 的对照（匹配/冲突/缺失） | ✅ 只读报告 |
| `listing-snapshots.json` | 小区级挂牌中位总价/单价与样本数（`priceKind: "listing"`） | ⚠️ 挂牌价，辅助参考 |

## 手工闭环

1. `update-data.js schools` → 看 `school-directory-diff.json`，把缺的学校补进 `schools.json`；
2. `update-data.js announcements` → 按 `announcements.json` 里的原文链接核对施教区，写入 `zones.json` 并标 `verified: true` + 公告 URL；
3. 整理 `prices.csv` → `import-deals`；
4. `validate` + `snapshot`（`all` 会自动做），插件页面刷新即生效。

## 合规与限速

- 只访问公开页面，不登录、不绕验证码、不抓联系人电话等个人信息；
- 请求带浏览器 UA，渠道各自 `rateLimitMs`（350–800ms），单条失败不中断，记入 `failures`；
- 每条记录带来源与抓取时间，便于回溯。

## 新增城市

1. 复制 `config/cities/nanjing.json` 为 `<cityId>.json`；
2. 改 `cityId` / `city` / `dataset` / `districts`，把渠道 endpoint 换成该城市的公开渠道；
3. 先跑 `node packages/data-pipeline/scripts/update-data.js channels` 看配置，再跑分渠道命令验证；
4. 实测通过后把 `status` 改成 `verified` 并写 `measured`。

> 其他城市的政府站群不一定用同一套 TRS 搜索接口，`endpoint` 与 `configUrl` 需要各自核对；
> 未验证的渠道保持 `no-public-api`，脚本会自动跳过，不会产出假数据。
