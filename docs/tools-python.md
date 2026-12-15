# 数据抓取与处理工具集（Python）

把这次处理 Nanjing 数据沉淀下来的能力做成可复用 CLI。后续加城市、抓新数据、维护数据时直接用这些工具，不必再写一次性脚本。

> **不用 OCR**：施教区优先解析官方 Word/Excel/HTML 表格（结构化、可核对）。图片型公告记为"需人工"，不做识别猜测。

## 工具一览

| 文件 | 作用 |
|---|---|
| `packages/data-pipeline/scripts/data_tool.py` | 通用 CLI：抓取、站内搜索、公告/附件、docx/doc/xlsx/pdf 解析、施教区配对、CSV 预览 |
| `packages/data-pipeline/scripts/fetch_zones.py` | 抓区教育局招生公告 → 找施教区附件 → 解析成「学校 → 施教区」 |
| `packages/data-pipeline/scripts/promote_real.py` | 把官方施教区 + 挂牌小区/价格提升为正式数据集（schools/zones/communities/prices） |

## 命令

```sh
# 通用工具
python3 packages/data-pipeline/scripts/data_tool.py search "建邺区 2026 小学招生入学" --top 5
python3 packages/data-pipeline/scripts/data_tool.py notice "https://www.njjy.gov.cn/..."
python3 packages/data-pipeline/scripts/data_tool.py attachments "https://www.njjy.gov.cn/..."
python3 packages/data-pipeline/scripts/data_tool.py docx /path/附件1.docx --json
python3 packages/data-pipeline/scripts/data_tool.py doc  /path/施教区范围.doc
python3 packages/data-pipeline/scripts/data_tool.py table /path/附件1.docx --json
python3 packages/data-pipeline/scripts/data_tool.py xlsx /path/表.xlsx
python3 packages/data-pipeline/scripts/data_tool.py pdf  /path/文件.pdf --pages 3
python3 packages/data-pipeline/scripts/data_tool.py csv  /path/prices.csv

# 数据管线
python3 packages/data-pipeline/scripts/fetch_zones.py            # 抓 6 个核心区的施教区附件
python3 packages/data-pipeline/scripts/promote_real.py           # 生成正式数据集
node packages/data-pipeline/scripts/build-snapshot.js          # 生成插件快照
```

`fetch_zones.py` 支持 `--districts 鼓楼区 玄武区` 只处理指定区；`--out` 指定输出目录。

## 已验证的官方渠道（2026-12-15）

| 区 | 来源 | 形式 | 解析结果 |
|---|---|---|---|
| 建邺区 | 2026 小学招生入学工作实施办法 · 附件1.docx | 表格：序号/学校/施教区 | 23 对（含真实小区名） |
| 栖霞区 | 2026 小学招生入学工作实施办法 · 施教区范围.doc | 表格：学校/范围 | 36 对（村/社区/道路描述） |
| 秦淮区 | 2026 初中招生入学工作实施办法 · 正文表格 | 表格：学校/对口小学 | 8 对（对口小学列表） |
| 鼓楼区 / 玄武区 / 雨花台区 | 只有正文或图片 | 图片型 | 未解析（不用 OCR，记为需人工） |

合计 **67 对**「学校 → 施教区」，全部带公告链接与发布日期。

## 解析要点（踩过的坑）

1. **标题里的空格**：搜索结果的标题常夹空格（"建邺区 小学 招生 入学工作 实施办法"），匹配前要 `re.sub(r"\s+","")`。
2. **附件名不含"施教区"**：建邺区把附件叫"附件1.docx"，不能只按标题过滤；要收集全部文档附件，再按内容判断是不是施教区表。
3. **表格行是合并的**：python-docx 把表格行读成 `"1 学校名 范围"` 整行，需要按"序号 + 找到最短学校名前缀"切分。
4. **学校名带括号别名**：`南京市金陵中学南湖小学（南京晓庄学院第一实验小学）` 结尾是"）"，判断学校名要先去掉末尾括号。
5. **初中施教区是对口小学列表**（`南京市游府西街小学、南京市慧园街小学`），以"小学"结尾但属于范围，不能按学校名判断。
6. **合并单元格粘名字**：`南京市中华中学初中部南京市第二十七初级中学南京市第十八中学` 来自合并单元格；不自动拆（会误拆正常长名），只标 `nameNeedsReview`。

## 数据源配置

渠道清单仍按城市维护在 `config/cities/nanjing.json`；脚本只使用 `status: "verified"` 的渠道。

## 依赖

- Python 3.9+，标准库 `urllib`（不依赖 requests）
- `python-docx`、`openpyxl`、`pypdf`、`lxml`（工作区运行时已提供）
- `.doc`（Word 97）用 macOS `textutil` 转换；其他系统会退回"需人工"
- Python 3.12+ 自带 CA 证书问题：若 `urllib` 报 `CERTIFICATE_VERIFY_FAILED`，设置 `SSL_CERT_FILE` 指向系统证书，或改用 Node 的 `src/sources.js` 抓取
