import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const dataDir = path.join(root, 'data', 'nanjing-2026');
const researchDir = path.join(dataDir, 'research');
const dossierDir = path.join(researchDir, 'schools');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const writeJson = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
const sources = readJson(path.join(researchDir, 'sources.json'));
const dimensions = readJson(path.join(researchDir, 'dimensions.json'));
const schools = readJson(path.join(dataDir, 'schools.json'));
const catalog = readJson(path.join(dataDir, 'tag-catalog.json'));
const existingTagValues = readJson(path.join(dataDir, 'tag-values.json'));
const errors = [];
const sourceById = new Map();
for (const source of sources) {
  if (!source.id || sourceById.has(source.id)) errors.push(`来源 ID 缺失或重复：${source.id ?? ''}`);
  if (!source.url || !/^https?:\/\//.test(source.url)) errors.push(`${source.id ?? '未知来源'}：URL 必须是 HTTP(S) 链接`);
  if (!source.title?.trim() || !source.publisher?.trim()) errors.push(`${source.id ?? '未知来源'}：缺少标题或发布方`);
  if (source.id) sourceById.set(source.id, source);
}
const schoolById = new Map(schools.map((school) => [school.id, school]));
const definitionById = new Map(catalog.map((definition) => [definition.id, definition]));
const dimensionById = new Map(dimensions.map((dimension) => [dimension.id, dimension]));
const dossierFiles = fs.readdirSync(dossierDir).filter((file) => file.endsWith('.json')).sort();
const profiles = [];
const generatedTagValues = [];
const seenSchoolIds = new Set();
const seenClaimIds = new Set();
const seenGeneratedTagIds = new Set();

for (const file of dossierFiles) {
  const dossier = readJson(path.join(dossierDir, file));
  const school = schoolById.get(dossier.schoolId);
  if (!school) {
    errors.push(`${file}: schoolId 不存在：${dossier.schoolId}`);
    continue;
  }
  if (seenSchoolIds.has(dossier.schoolId)) errors.push(`${file}: 学校研究档案重复：${dossier.schoolId}`);
  seenSchoolIds.add(dossier.schoolId);
  if (dossier.schemaVersion !== 1) errors.push(`${file}: 不支持的 schemaVersion：${dossier.schemaVersion}`);
  if (!dossier.summary?.trim()) errors.push(`${file}: 缺少学校画像摘要`);
  if (!Array.isArray(dossier.claims)) {
    errors.push(`${file}: claims 必须是数组`);
    continue;
  }

  const publicClaims = [];
  for (const claim of dossier.claims) {
    if (!claim.id || seenClaimIds.has(claim.id)) errors.push(`${file}: 主张 ID 缺失或重复：${claim.id ?? ''}`);
    seenClaimIds.add(claim.id);
    if (!claim.title?.trim() || !claim.description?.trim()) errors.push(`${file}/${claim.id}: 缺少标题或描述`);
    if (!dimensionById.has(claim.dimension)) errors.push(`${file}/${claim.id}: 未定义画像维度：${claim.dimension}`);
    if (!claim.scope?.type || !claim.scope?.name) errors.push(`${file}/${claim.id}: 缺少学校或校区适用范围`);
    if (!Array.isArray(claim.evidenceIds) || claim.evidenceIds.length === 0) {
      errors.push(`${file}/${claim.id}: 至少需要一个来源证据`);
      continue;
    }

    const evidence = claim.evidenceIds.map((id) => sourceById.get(id));
    const missingEvidence = claim.evidenceIds.filter((id, index) => !evidence[index]);
    if (missingEvidence.length) {
      errors.push(`${file}/${claim.id}: 来源 ID 不存在：${missingEvidence.join(', ')}`);
      continue;
    }
    if (!Array.isArray(claim.tags) || claim.tags.length === 0) errors.push(`${file}/${claim.id}: 至少需要一个标签候选`);

    const enrichedTags = [];
    for (const [index, tag] of (claim.tags ?? []).entries()) {
      const definition = definitionById.get(tag.tagId);
      if (!definition) {
        errors.push(`${file}/${claim.id}: 标签词典不存在：${tag.tagId}`);
        continue;
      }
      if (!definition.entityTypes?.includes('school')) {
        errors.push(`${file}/${claim.id}: 标签 ${tag.tagId} 不适用于学校`);
        continue;
      }
      if (definition.valueType === 'text' && typeof tag.value !== 'string') {
        errors.push(`${file}/${claim.id}: 标签 ${tag.tagId} 的 value 必须为文本`);
        continue;
      }
      enrichedTags.push({
        tagId: tag.tagId,
        label: definition.label,
        category: definition.category,
        value: tag.value,
      });

      if (claim.reviewStatus === 'verified' && claim.publicationStatus === 'public') {
        const id = `research-${claim.id}-${index + 1}`;
        if (seenGeneratedTagIds.has(id)) errors.push(`${file}/${claim.id}: 生成标签 ID 重复：${id}`);
        seenGeneratedTagIds.add(id);
        generatedTagValues.push({
          id,
          entityType: 'school',
          entityId: dossier.schoolId,
          tagId: tag.tagId,
          value: tag.value,
          claimId: claim.id,
          evidenceIds: claim.evidenceIds,
          yearOrCohort: claim.yearOrCohort ?? null,
          sourceUrl: evidence[0].url,
          source: evidence.map((source) => `${source.publisher}：${source.title}`).join('；'),
          reviewStatus: claim.reviewStatus,
          publicationStatus: claim.publicationStatus,
          updatedAt: dossier.lastReviewedAt ?? null,
        });
      }
    }

    if (claim.reviewStatus === 'verified' && claim.publicationStatus === 'public') {
      publicClaims.push({
        id: claim.id,
        dimension: claim.dimension,
        dimensionLabel: dimensionById.get(claim.dimension)?.label ?? claim.dimension,
        title: claim.title,
        description: claim.description,
        claimType: claim.claimType,
        scope: claim.scope,
        yearOrCohort: claim.yearOrCohort ?? null,
        tags: enrichedTags,
        sources: evidence.map((source) => ({
          id: source.id,
          url: source.url,
          title: source.title,
          publisher: source.publisher,
          publishedAt: source.publishedAt,
          sourceType: source.sourceType,
        })),
      });
    }
  }

  if (dossier.researchStatus === 'published' && publicClaims.length === 0) {
    errors.push(`${file}: researchStatus 为 published，但没有可公开的已核验主张`);
  }
  profiles.push({
    schoolId: dossier.schoolId,
    researchStatus: dossier.researchStatus,
    lastReviewedAt: dossier.lastReviewedAt ?? null,
    summary: dossier.summary,
    claims: publicClaims,
  });
}

const unmanagedSchoolTags = existingTagValues.filter((record) =>
  record.entityType === 'school' && !(record.id?.startsWith('research-') && record.claimId),
);
if (unmanagedSchoolTags.length) {
  errors.push(`tag-values.json 中还有 ${unmanagedSchoolTags.length} 条非研究档案生成的学校标签；请先迁入 research/schools 档案，避免生成时覆盖`);
}

if (errors.length) {
  console.error(`学校研究构建失败（${errors.length} 项）：`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

const communityTags = existingTagValues.filter((record) => record.entityType !== 'school');
writeJson(path.join(dataDir, 'tag-values.json'), [...communityTags, ...generatedTagValues]);
writeJson(path.join(researchDir, 'published-profiles.json'), profiles);
console.log(`学校研究档案校验通过：${dossierFiles.length} 所学校，${generatedTagValues.length} 条公开标签`);
console.log(`已生成 ${path.relative(root, path.join(researchDir, 'published-profiles.json'))} 与 data/nanjing-2026/tag-values.json`);
