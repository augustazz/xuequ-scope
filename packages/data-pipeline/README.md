# @xuequ-scope/data-pipeline

把公开数据变成核心能消费的静态快照。绑定 Node 与 Python 运行时。

## 内容

| 路径 | 作用 |
|---|---|
| `src/sources.js` | 公开来源适配：政府站内搜索、公告、挂牌列表解析 |
| `src/zone-doc.js` | 施教区附件解析：docx（python-docx / zip）、doc（textutil） |
| `src/city-config.js` | 城市渠道清单装载（只取 verified 渠道） |
| `scripts/update-data.js` | 全流程：公告 → 学校名录 → 挂牌 → 校验 → 快照 |
| `scripts/fetch_zones.py` | 抓区教育局施教区附件并解析 |
| `scripts/fetch_core_school_sources.py` | 按区格式采集鼓楼招生咨询名单、雨花台教育系统名录、栖霞招生咨询 Excel |
| `scripts/fetch_yuhua_image_zones.py` | 单独抓取雨花台区 2026 小学施教区公告图片，供人工转录核验 |
| `scripts/promote_real.py` | 官方施教区 + 挂牌小区/价格 → 正式数据集 |
| `scripts/data_tool.py` | 通用 CLI：抓取、搜索、docx/doc/xlsx/pdf、施教区配对 |
| `scripts/build-snapshot.js` | 生成快照并同步到各平台适配层 |
| `templates/` | 人工导入 CSV 模板 |

## 原则

1. 自动抓取只写 `data/<city>/sources/`，不直接改正式数据集
2. 施教区必须来自官方文件（附件表格或正文表格），不用 OCR 猜测
3. 挂牌价与成交价分文件存放，挂牌永不覆盖成交
4. 缺失字段留空，不编造

鼓楼、雨花台、栖霞学校名录使用区级适配器 `python3 packages/data-pipeline/scripts/fetch_core_school_sources.py`。这类记录不自动生成施教区；雨花台名录发布日期为 2024 年，栖霞咨询表未说明性质的学校会保留为“性质待核”。页面保留来源链接和日期供核对。

### 雨花台区图片施教区来源

运行 `python3 packages/data-pipeline/scripts/fetch_yuhua_image_zones.py` 可抓取雨花台区政府公告及表格原图，生成 `data/nanjing-2026/sources/yuhua-2026-primary-zones.json`。图片内容不自动 OCR；完成逐校核对后，将学校和范围原文写入 `pairs` 并设 `reviewed: true`，再运行 `python3 packages/data-pipeline/scripts/promote_real.py` 纳入正式数据。未复核的图片候选不会进入学校或施教区数据集。
