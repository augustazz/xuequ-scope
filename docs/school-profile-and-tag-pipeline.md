# 学校画像与标签数据维护设计

- 状态：基础设计
- 日期：2026-12-16
- 适用范围：南京学校特色描述与标签；数据模型可扩展到其他城市
- 目标：形成可维护、可核验、可供页面和后续数据分析复用的学校研究底座

## 1. 目标与边界

本设计聚焦学校的特异化描述，例如课程、教学实践、学生发展项目、特色资源、合作项目和公开成果。学校名称、地址、学段、招生方式等基本信息继续由现有学校名录与招生数据流程维护，本流程不重复采集这些字段。

学校研究档案回答“学校有哪些有证据支持的办学实践”；标签回答“哪些描述可以稳定归类、检索和比较”。档案与标签都不合成为学校总分或排名，也不把宣传文字改写成主观质量结论。

核心约束：

- 一条描述对应可追溯的来源证据，并标明年份、学校或校区范围及审核状态。
- 机器采集只生成待核验候选，不自动发布学校标签。
- “未找到可靠资料”是采集状态，不是学校属性，也不代表学校没有该项目。
- 一校多校区、教育集团和合作项目必须记录适用范围，不能自动扩展到同名学校或集团成员。
- 原始来源和核验结论作为长期资产；页面快照是构建产物，不作为人工编辑入口。

## 2. 数据流与现有流程整合

```text
现有学校主档与名录核对
  schools.json
  sources/school-directory.json
  sources/school-directory-diff.json
             │ 学校 ID 匹配、名称与校区消歧
             ▼
学校特色来源发现（新增，独立运行）
  sources/school-research-candidates.json
             │ 人工核对页面、提炼事实主张
             ▼
学校研究档案（新增，正式维护输入）
  research/schools/<schoolId>.json
             │ build-school-research.js 校验并导出审核通过内容
             ▼
research/published-profiles.json + tag-values.json
  （画像为构建产物）     + tag-catalog.json（受控词典）
             │ validate → build-snapshot
             ▼
data/nanjing-2026/snapshot.json
  → apps/web-public/data/snapshot.json
  → packages/dsh-plugin/data/snapshot.json
```

现有更新脚本继续负责各自的数据域：

| 现有能力 | 当前产物 | 在本设计中的职责 |
|---|---|---|
| `update-data.js announcements` | `sources/announcements.json` | 继续发现招生和施教区公告；不把招生政策文字直接当作办学特色 |
| `update-data.js schools` 与 `fetch_core_school_sources.py` | `sources/school-directory.json` | 继续采集学校名录；为研究材料提供学校 ID、区、学段和名称匹配依据 |
| `school-directory-diff.json` | 名录差异报告 | 用于发现学校缺项、名称变化和匹配冲突；冲突学校暂停自动关联研究记录 |
| `validate` | 数据校验报告 | 增加研究档案、标签引用和来源状态校验 |
| `build-snapshot.js` | 正式快照及平台副本 | 只发布审核通过的标签值，不把候选来源或草稿写入公开快照 |

新增学校特色来源发现应作为单独的 `research-discover` 或同类命令，不默认并入 `update-data.js all`。现有 `all` 面向公告、学校名录、挂牌和快照更新；研究档案需要人工判断，单独执行可以避免常规数据更新覆盖人工核验成果。

来源发现可复用现有城市配置、请求限速、抓取时间、失败记录和 JSON 输出模式。检索范围优先是教育主管部门、学校官方站点及其公开报道；发现结果进入候选文件，保留标题、发布单位、链接、发布时间、抓取时间、内容摘要或哈希、匹配学校候选和人工核对标记。页面正文、图片或附件无法可靠抽取时标记 `needsManual`，不猜测内容。

## 3. 学校研究档案

### 3.1 文件组织

按城市与学校 ID 分文件维护，避免所有学校材料挤在一个难审阅的大文件中：

```text
data/nanjing-2026/research/
  sources.json                         # 去重的来源注册表
  schools/
    <schoolId>.json                    # 单校研究档案与事实主张
```

`schoolId` 使用 `schools.json` 的稳定 ID。学校名称不能唯一匹配、来源实际指向校区或集团、或校区对应关系不清时，档案可以保留待匹配状态，但不进入正式标签值。

机器字段采用 JSON，保证 Node/Python 工具和校验器可以直接处理。每个学校档案同时包含简洁的描述性摘要和结构化主张；摘要只由已核验主张整理，或在审核后人工撰写，并明确区分事实与学校自述。`build-school-research.js` 读取档案及来源注册表，校验后生成 `tag-values.json` 中的学校标签值与 `research/published-profiles.json` 中的页面画像。页面画像是构建产物，不能人工编辑；未来可以从同一数据生成 Markdown 研究卡，避免维护两份事实内容。

### 3.2 来源记录

```json
{
  "id": "src-nj-solar-city-course-2024",
  "url": "https://example.gov.cn/schools/report.html",
  "title": "学校特色课程报道",
  "publisher": "区教育局",
  "publishedAt": "2024-09-04",
  "capturedAt": "2026-12-16T08:00:00Z",
  "sourceType": "government-report",
  "contentHash": "sha256:...",
  "retrievalStatus": "captured",
  "needsManual": false
}
```

`sourceType` 至少区分 `education-authority`、`school-official`、`government-report`、`independent-report` 和 `other-public`。来源类型表示发布方，不替代对具体主张的审核。内容哈希用于识别页面变更；来源链接失效或内容发生变化时，对关联主张生成复核提示。

### 3.3 学校档案与主张

```json
{
  "schemaVersion": 1,
  "schoolId": "njs-栖霞区-太阳城小学",
  "researchStatus": "in-progress",
  "lastReviewedAt": "2026-12-16",
  "summary": "公开资料显示，学校开设服饰文化相关课程，并结合艺术设计与劳动实践。",
  "claims": [
    {
      "id": "claim-course-001",
      "dimension": "curriculum",
      "title": "服饰文化课程",
      "description": "学校公开介绍“慧美衣+”课程，内容结合服饰文化、艺术设计与劳动实践。",
      "claimType": "documented-practice",
      "scope": { "type": "school", "name": "太阳城小学" },
      "period": { "from": 2024, "to": null, "label": "2024 年公开报道" },
      "evidenceIds": ["src-nj-solar-city-course-2024"],
      "reviewStatus": "verified",
      "publicationStatus": "public",
      "tagCandidates": [
        { "tagId": "course-theme-fashion", "value": "服饰文化" },
        { "tagId": "learning-mode-interdisciplinary", "value": true },
        { "tagId": "practice-labor", "value": true }
      ]
    }
  ]
}
```

字段约定：

- `dimension` 是稳定的大类，如 `curriculum`、`teaching-practice`、`student-development`、`learning-resource`、`partnership`、`public-achievement`。
- `claimType` 区分 `documented-practice`（有材料记录的实践）、`school-self-description`（学校自述）、`measured-result`（有统计口径的结果）和 `recognition`（外部认定或奖项）。
- `scope` 明确是全校、校区、学段、年级或特定项目；无法确认范围时标记 `needs-scope-review`，不得发布为全校标签。
- `period` 记录资料适用时间。短期活动与长期课程分别描述，不把一次活动概括成长期办学特色。
- `evidenceIds` 指向来源注册表。标签数据库引用主张 ID，由构建过程解析来源；避免标签记录复制另一套来源信息。
- `reviewStatus` 取 `discovered`、`draft`、`needs-review`、`verified`、`rejected`、`stale`。只有 `verified` 且 `publicationStatus: public` 的主张可以产生公开标签。

## 4. 标签维度与使用标准

第一版使用可持续采集、能解释学校差异的维度，不追求每校每维度填满：

| 维度 ID | 描述范围 | 可形成的标签例子 | 主要证据 |
|---|---|---|---|
| `curriculum` | 校本课程、特色课程及其主题 | 乡土文化、科创、艺术设计、生态教育 | 课程介绍、课程实施报道、官方课程材料 |
| `teaching-practice` | 教学与学习组织方式 | 跨学科项目、田野学习、项目式学习 | 教育主管部门或学校对具体实施的说明 |
| `student-development` | 持续开展的学生实践、社团和活动 | 合唱、体育、科技制作、劳动实践 | 社团/项目说明、持续活动报道 |
| `learning-resource` | 被实际用于教学的校内或校外资源 | 农场、实验室、工作坊、馆校课程 | 资源介绍及其课程/教学用途 |
| `partnership` | 有实际教学内容的外部合作 | 高校课程合作、场馆课程、社区项目 | 双方公开材料或项目介绍 |
| `public-achievement` | 可核对的项目成果、教学成果或外部认定 | 课程基地、教学成果奖、赛事项目成果 | 授予单位、年份、项目范围和名单 |
| `measured-outcome` | 可复核且口径清楚的统计结果 | 届别升学比例、参与人数、课程覆盖率 | 原始统计、分子/分母、年份及适用群体 |

标签表达具体事实或主题，不表达未经定义的质量等级。诸如“教学氛围好”“师资强”“升学优秀”等判断，在没有稳定定义、可比口径和足够证据前不作为标签值。学校自述可以展示，但须显式标注“学校介绍/自述”，不能包装成独立核验结果。

定量标签必须带单位、年份/届别、统计范围、分子和分母（适用时）及来源。不同口径的数字不直接横向比较。荣誉与竞赛记录必须保留赛事、届次、获奖级别和学校参与范围，不把个别学生成绩推导为全校质量。

## 5. 标签词典与正式标签值

现有 `tag-catalog.json` 是受控标签定义；`tag-values.json` 是页面可读的正式标签值。建议扩展定义字段，使每个标签明确：

- `id`、`label`、`category`、`entityTypes`、`valueType`；
- 适用范围、定义、判定规则、示例和反例；
- 单位、枚举选项、是否定量、是否要求统计口径；
- `evidenceRequired`、允许的证据类型及过期/复核建议。

正式学校标签值从已核验的研究主张导出，最少包含：

```json
{
  "id": "tagval-claim-course-001-course-theme-fashion",
  "entityType": "school",
  "entityId": "njs-栖霞区-太阳城小学",
  "tagId": "course-theme-fashion",
  "value": "服饰文化",
  "claimId": "claim-course-001",
  "evidenceIds": ["src-nj-solar-city-course-2024"],
  "period": "2024 年公开报道",
  "reviewStatus": "verified",
  "publicationStatus": "public",
  "updatedAt": "2026-12-16"
}
```

为兼容当前页面，快照可以继续输出现有 `sourceUrl`、`source` 和 `reviewStatus` 字段；构建时从 `claimId` / `evidenceIds` 解析并展开来源。原始研究记录保留规范化引用，快照负责适配现有展示契约。

当前词典中“教学氛围”属于主观判断，建议标记为停用，不再新增该标签值；“四星级高中录取率”只有明确来源、届别及分子/分母时才可录入。小区类标签不属于本流程范围，保持原有数据域。

## 6. 采集、处理与审核闭环

1. **发现来源**：按学校名录学校逐项检索学校官网、区/市教育主管部门及政府公开报道。自动抓取只保存来源候选，不自动给标签。
2. **匹配学校**：通过 `school-directory.json`、`schools.json` 与别名表候选匹配。精确匹配且学校/校区范围清楚时可预填 `schoolId`；集团、分校、同名校或简称冲突必须人工确认。
3. **记录事实主张**：维护者从来源摘录可核对事实，写清项目内容、年份、适用范围和证据 ID。区级汇总材料需确认名单确实包含该校。
4. **整理描述档案**：按课程、教学实践、学生发展、资源、合作与成果归纳，摘要不得超出主张证据的范围。
5. **映射标签候选**：从已记录主张映射到受控 `tag-catalog.json`。词典缺少准确标签时先提议新定义，不为迁就旧词典改写事实。
6. **人工审核发布**：审核来源可信度、学校匹配、适用范围、持续性、时间和标签语义。只有审核通过的主张进入公开标签值。
7. **校验与发布**：运行研究数据校验、正式数据校验和快照构建；检查来源引用、学校 ID、标签类型、年份、状态及平台快照一致性。
8. **定期复核**：来源失效、页面内容变更、项目结束或学校组织调整时，将相关主张标记为 `stale` 或更新适用期；不静默删除历史证据。

建议分开提供以下操作入口，避免候选与正式数据混写：

```text
research-discover [--city nanjing] [--districts ...]  # 发现学校特色来源候选
research-review [schoolId]                            # 输出待核验主张与标签候选
research-validate [--city nanjing]                    # 校验研究档案及词典引用
validate                                              # 校验正式数据集
snapshot                                              # 构建并同步各平台快照
```

命令名称是设计建议；实现时可并入 `update-data.js` 子命令，但来源发现不能默认改变正式标签值。学校档案的审核和标签发布应是明确动作，并保留 Git diff 作为修改记录。

## 7. 覆盖状态与维护队列

每所学校保留一个研究状态：

- `not-started`：尚未检索；
- `discovering`：已发现候选来源，未形成完整档案；
- `in-review`：有主张等待核验或校区范围确认；
- `published`：至少一条有效公开标签；
- `researched-no-evidence`：完成约定范围的检索，未发现可用公开证据；
- `stale`：已有内容需要复核。

状态描述采集进展，不作为学校评价。报告按学校、区、学段和标签维度列出“未检索、待匹配、待核验、已发布、待复核”数量，帮助安排后续工作。不能以标签数量多少暗示学校优劣。

## 8. 校验规则

新增 `research-validate` 至少检查：

- 每个研究档案的 `schoolId` 存在且唯一；每个 `claimId`、来源 ID 全局唯一；
- 每条已核验主张至少有一个有效来源，来源 URL、发布方和时间字段格式正确；
- 已发布标签必须引用已核验主张，学校实体 ID 与主张学校 ID 一致；
- 标签 ID 存在于词典，值类型、枚举值、单位和必需上下文符合定义；
- 定量结果具备规定统计范围；学校、校区、集团的范围不得互相隐式转换；
- `stale`、`rejected`、`needs-review` 主张不会进入正式标签值或公开快照；
- 研究记录的已生成标签与 `tag-values.json` 一致，避免人工改写快照副本。

已有 `validateDataset` 继续校验学校、施教区、小区和价格的引用完整性；研究验证应作为独立检查步骤，避免把特色标签校验与施教区完整性混成一套难定位的错误报告。

## 9. 迭代顺序

### 阶段一：建立规则和样板

- 定义研究档案 schema、状态枚举、来源类型和首批标签维度。
- 选取少量学校试填，覆盖官方课程、政府报道、校区项目和统计指标等不同证据情形。
- 走通学校匹配、人工审核、标签导出、校验和快照展示。

### 阶段二：接入现有数据管道

- 增加来源发现候选产物和研究档案校验命令。
- 复用学校名录、公告抓取的请求与来源元数据处理能力；为特色来源配置单独搜索词、页面解析器与限速。
- 将审核通过的研究主张生成正式标签值，并纳入快照构建。

### 阶段三：按区批量覆盖

- 依据学校主档逐校建立档案，优先处理官方资料丰富、特色明确、名称匹配可靠的学校。
- 以覆盖报告驱动采集，而不是按标签数量排序学校。
- 形成来源复核、学校校区变更和标签词典变更的常规维护流程。

## 10. 对现有项目的影响

- `schools.json`、`zones.json`、`communities.json` 与 `prices.json` 的现有维护职责不变。
- `sources/school-directory.json` 仍是学校名录候选，不承载办学特色结论。
- `tag-catalog.json` 增补可解释的学校维度定义；对主观或未定义维度采取停用策略，不做破坏性删除。
- `tag-values.json` 只包含审核通过并允许公开的学校/小区标签值；学校特色标签来源于研究档案。
- `build-school-research.js` 校验来源、学校 ID、标签词典和审核状态，并生成学校标签值与可展示画像；不推断未记录的标签。
- `build-snapshot.js` 读取研究画像与标签值，保持平台快照生成职责；不负责推断学校标签。
- Web 与 DSH 继续读取同一份快照；前端可以显示维度描述、年份、来源和核验状态，不计算综合评价。

这套底座将学校来源、事实主张、文字画像和标签关联起来，使未来增加城市、学校类型、评价维度或其他展示端时，沿用同一证据与审核流程。
