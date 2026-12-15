# @xuequ-scope/core

学区房决策的**纯核心能力**：评分、查询、质量判定、CSV 转换、数据校验。

- 零依赖：没有 `node:` 模块、没有 `fs`、没有 `fetch`、没有 DOM
- 输入是"已加载好的数据集对象"，输出是新对象，不修改入参
- 浏览器可直接 `import`，Node 脚本、Edge Runtime、测试都能用

## 导出

| 模块 | 内容 |
|---|---|
| `scoring.js` | `minMaxNormalize` `weightedAverage` `scoreSchool` `scoreComfort` `scoreHousingCandidates` `combineScores` `rankBy` `DEFAULT_HOUSING_WEIGHTS` |
| `query.js` | `listSchools` `zoneForSchool` `housingCandidatesForSchool` `withJointScore` `latestPricesByCommunity` |
| `quality.js` | `computeDataQuality` |
| `csv.js` | `parseCsv` `toCsv` `datasetFromCsv` |
| `validate.js` | `validateDataset` |
| `snapshot.js` | `snapshotDefaults` `filterSchools` `schoolDistricts` `reweightHousingRow` `withinBudget` `housingRowsForSchool` `snapshotQuality` |

## 用法

```js
import { scoreSchool, scoreHousingCandidates, DEFAULT_HOUSING_WEIGHTS } from '@xuequ-scope/core'

const school = scoreSchool({ dimensionScores: { academic: 90 } })
const rows = scoreHousingCandidates(candidates, { weights: DEFAULT_HOUSING_WEIGHTS })
```

## 约定

- 归一化基准是"筛选前的候选集"，因此调整预算不会让剩余候选分数跳变
- 缺失维度不填 0：从加权平均中剔除并降低覆盖率
- 核心维度（总价/单价）齐全才算可用结果（`coreComplete`）
- 没有公开依据的评分一律留空，不构造数字
