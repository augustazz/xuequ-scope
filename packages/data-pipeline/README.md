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
| `scripts/promote_real.py` | 官方施教区 + 挂牌小区/价格 → 正式数据集 |
| `scripts/data_tool.py` | 通用 CLI：抓取、搜索、docx/doc/xlsx/pdf、施教区配对 |
| `scripts/build-snapshot.js` | 生成快照并同步到各平台适配层 |
| `templates/` | 人工导入 CSV 模板 |

## 原则

1. 自动抓取只写 `data/<city>/sources/`，不直接改正式数据集
2. 施教区必须来自官方文件（附件表格或正文表格），不用 OCR 猜测
3. 挂牌价与成交价分文件存放，挂牌永不覆盖成交
4. 缺失字段留空，不编造
