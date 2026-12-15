/**
 * @xuequ-scope/core —— 核心能力统一出口。
 *
 * 这一层只包含纯计算：没有文件系统、没有网络、没有 DOM、没有 Node 专有 API。
 * 因此它可以直接被浏览器（GitHub Pages / 任何静态站点）、Node 脚本、
 * Edge Runtime、测试或其他平台复用；平台适配层只负责取数据与渲染。
 *
 * 模块划分：
 *   - scoring  维度归一化、加权总分、舒适度子项、置信度、联合分、排序
 *   - query    学校筛选、施教区查找、学区房候选评分（输入为已加载的数据集）
 *   - quality  数据集质量判定（demo / partial / verified）
 *   - csv      CSV 解析/序列化与 CSV→数据集 转换
 *   - validate 数据集校验（引用完整性、字段范围、来源标注）
 *   - snapshot 快照读取与本地重算（学校筛选、候选重算权重/预算/联合分）
 */
export * from './scoring.js';
export * from './query.js';
export * from './quality.js';
export * from './csv.js';
export * from './validate.js';
export * from './snapshot.js';
