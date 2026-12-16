# 数据更新流程（公开数据源）

> 渠道清单与按城市维护的配置见 [data-sources.md](./data-sources.md)；本文件讲脚本操作。

`packages/data-pipeline/scripts/update-data.js` 从公开来源自动抓取施教区公告候选与二手房挂牌，保存到
`data/nanjing-2026/sources/`，再校验并重建快照。**它不会自动改写正式施教区数据**：
公告解析只是候选，必须人工核对后才写入 `zones.json`。

## 命令

```sh
node packages/data-pipeline/scripts/update-data.js all             # 抓公告 + 抓挂牌 + 校验 + 重建快照
node packages/data-pipeline/scripts/update-data.js announcements   # 只抓施教区公告候选
node packages/data-pipeline/scripts/update-data.js listings        # 只抓二手房挂牌快照
node packages/data-pipeline/scripts/update-data.js import-deals <prices.csv>  # 导入人工核对的成交价
node packages/data-pipeline/scripts/update-data.js validate        # 校验当前正式数据集
node packages/data-pipeline/scripts/update-data.js snapshot        # 只重建快照
node packages/data-pipeline/scripts/build-school-research.js      # 校验学校研究档案并生成正式标签值
npm run research                                                    # 生成标签和画像，并同步平台快照
LISTING_PAGES=3 node packages/data-pipeline/scripts/update-data.js listings   # 每区多抓几页
```

也可用 `npm run update` / `update:announcements` / `update:listings`。

## 学校特色画像

学校特色研究材料按单校维护在 `data/nanjing-2026/research/schools/`，来源注册表在同目录的 `sources.json`。每条主张记录适用学校/校区、年份、来源 ID、核验和发布状态及对应标签。机器构建只输出 `verified` 且 `public` 的主张；学校 ID、来源引用或标签词典校验失败时停止，不生成部分发布结果。

修改研究档案后运行 `npm run research`。流程先执行 `build-school-research.js` 校验来源和标签定义，生成 `tag-values.json` 与 `research/published-profiles.json`，再调用 `build-snapshot.js` 更新正式快照、静态站点和 DSH 插件副本。常规 `update-data.js all` 不会覆盖学校研究档案。

采集来源发现与正式发布分离：官网、教育主管部门和政府报道的搜索结果应先人工确认学校身份及校区范围，再写入研究档案；自动发现结果不能直接成为公开标签。新增学校或城市可沿用同一目录结构和档案 schema。

## 数据源与验证结果（2026-12-15 实测）

| 数据 | 来源 | 状态 |
|---|---|---|
| 施教区公告发现 | 南京市政府站内搜索 API：`https://www.nanjing.gov.cn/igs/front/search.jhtml?code=...&searchWord=...&siteId=10` | ✅ 可用，code 从 `site/zgnj/_searchConfig.js` 动态读取 |
| 公告正文 | 各区教育局/区政府 TRS 页面 | ✅ 可抓取；部分公告正文是图片，标记 `needsManual` |
| 二手房挂牌 | 南京网上房地产：`https://njzl.njhouse.com.cn/stock/houselist/` | ✅ 可用，支持区域 + 分页，区域编号从页面读取 |
| 成交价 | **无公开接口** | ⚠️ 需人工核对后通过 `import-deals` 导入 |

实测抓取：26 条 2026 年公告（9 个发布单位）、240 条挂牌（6 个区、2 页/区）、0 次请求失败。

## 输出文件

### `sources/announcements.json`

```json
{
  "city": "南京",
  "year": 2026,
  "generatedAt": "2026-12-15T07:51:00.000Z",
  "searchCode": "...",
  "failures": [],
  "notices": [
    {
      "title": "高淳区2026年公办义务教育阶段学校施教区划分情况",
      "url": "http://www.njgc.gov.cn/...",
      "publishedAt": "2026-05-09",
      "publisher": "高淳区教育局",
      "zoneCandidates": [
        { "schoolName": "实验小学", "scopeText": "沿石臼湖南路—…", "confidence": "candidate", "note": "启发式提取，需人工核对公告原文" }
      ],
      "needsManual": false
    }
  ]
}
```

要点：
- 每个候选固定 `confidence: "candidate"`，不会被当成已核实数据；
- `needsManual: true` 表示正文可能是图片或没抽出可用片段，只能人工看原文；
- 保留原文链接、发布日期、抓取时间，方便追溯。

### `sources/listing-snapshots.json`

```json
{
  "source": "南京网上房地产",
  "sourceUrl": "https://njzl.njhouse.com.cn/stock",
  "sourceGrade": "official",
  "priceKind": "listing",
  "capturedAt": "...",
  "totalListings": 240,
  "communities": [
    { "district": "栖霞区", "communityName": "三元家园", "listingMedianTotalWan": 65, "listingMedianUnitPriceYuan": 9295, "sampleCount": 4, "priceKind": "listing" }
  ]
}
```

要点：
- **这是挂牌价，不是成交价**，所以单独存放，绝不覆盖 `prices.json`；
- 按小区聚合中位总价/单价与样本数；样本数不足的自带提示意义；
- 只保存公开字段（小区名、挂牌价、面积、户型、区、详情链接），不抓联系人电话。

## 人工核对的闭环

1. 跑 `announcements`，打开 `sources/announcements.json`，按公告原文核对候选；
2. 确认后把学校与小区写入 `data/nanjing-2026/zones.json`：
   - `verified: true`，填 `source`（公告 URL）、`publishedAt`、`note`（核对人/时间）；
3. 成交价：整理成 `templates/prices.csv` 同格式，跑 `import-deals`；
4. 跑 `validate` + `snapshot`，自动同步到 `packages/dsh-plugin/data/snapshot.json`，刷新页面即生效。

## 合规与限速

- 所有请求带浏览器 UA 与 `Accept-Language`，请求间默认 350–800ms 限速；
- 单条失败不中断，记录在 `failures`；
- 只抓公开页面，不登录、不绕过验证码、不抓个人信息；
- 商业平台（贝壳/链家等）有登录墙或验证码，脚本默认不访问；
- 正式使用前，施教区与成交价都必须人工核对官方公告与可核验成交数据。
