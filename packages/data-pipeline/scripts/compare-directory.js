/**
 * 把自动抓取的学校名录与正式 schools.json 做匹配，找出：
 *   - 正式数据里有、名录里没匹配到的（可能改名/遗漏）
 *   - 名录里有、正式数据里没有的（可补充的候选）
 *   - 性质/学段/地址不一致的（需要人工核对）
 * 只读输出，不改正式数据。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const dataDir = path.join(root, 'data', 'nanjing-2026')

const read = (name) => JSON.parse(fs.readFileSync(path.join(dataDir, name), 'utf8'))
const schools = read('schools.json')
const directory = read(path.join('sources', 'school-directory.json'))

const normalize = (value) =>
  String(value ?? '')
    .replace(/\s+/g, '')
    .replace(/[（）()·\-—]/g, '')
    .replace(/^南京市/, '')
    .toLowerCase()

/** 建立名录条目索引：按规范化校名。 */
const directorySchools = []
for (const dir of directory.directories ?? []) {
  for (const school of dir.schools) {
    directorySchools.push({
      ...school,
      // 名录标题里若带（小学）/（初中），该校条目只属于该学段
      sectionLevel: /（小学）/.test(dir.title) ? 'primary' : /（初中）/.test(dir.title) ? 'junior' : null,
      district: dir.district,
      sourceUrl: dir.url,
      publishedAt: dir.publishedAt,
    })
  }
}

/**
 * 同一所学校可能在多份名录里出现（全区名录 + 分学段名录），
 * 优先取带明确学段的那条，避免"钟英中学"被 2023 年小学名录的 sectionLevel 误判。
 */
const byName = new Map()
for (const school of directorySchools) {
  const key = normalize(school.name)
  const existing = byName.get(key)
  const score = (item) => (item.levelWord ? 2 : 0) + (item.sectionLevel ? 1 : 0)
  if (!existing || score(school) > score(existing)) byName.set(key, school)
}

/** 名录条目的实际学段：行内学段优先，其次标题学段，最后 level 字段。 */
const directoryLevel = (item) => {
  if (item.levelWord === '小学') return 'primary'
  if (item.levelWord === '初中' || item.levelWord === '完全中学' || item.levelWord === '高中') return 'junior'
  if (item.sectionLevel) return item.sectionLevel
  return item.level
}

const matches = []
const missingInDirectory = []
for (const school of schools) {
  const hit = byName.get(normalize(school.name))
  if (hit) {
    const conflicts = []
    if (hit.ownership !== 'unknown' && hit.ownership !== school.type) conflicts.push(`性质：正式=${school.type} 名录=${hit.ownership}`)
    const hitLevel = directoryLevel(hit)
    if (hitLevel !== school.level) conflicts.push(`学段：正式=${school.level} 名录=${hitLevel}`)
    matches.push({
      schoolId: school.id,
      officialName: school.name,
      directoryName: hit.name,
      directoryDistrict: hit.district,
      directorySchoolType: hit.schoolType,
      conflicts,
      sourceUrl: hit.sourceUrl,
      publishedAt: hit.publishedAt,
    })
  } else {
    missingInDirectory.push({ id: school.id, name: school.name, district: school.district, level: school.level })
  }
}

const officialNames = new Set(matches.map((m) => normalize(m.officialName)))
const missingInDataset = directorySchools
  .filter((s) => !officialNames.has(normalize(s.name)))
  .map((s) => ({
    name: s.name,
    district: s.district,
    schoolType: s.schoolType,
    level: s.level,
    sourceUrl: s.sourceUrl,
  }))

const result = {
  generatedAt: new Date().toISOString(),
  note: '名录与正式学校数据的对照结果，只读产出；用于人工补充 schools.json，不改正式数据。',
  matches,
  conflicts: matches.filter((m) => m.conflicts.length > 0),
  missingInDirectory,
  missingInDataset: missingInDataset.slice(0, 300),
  summary: {
    datasetSchools: schools.length,
    directorySchools: directorySchools.length,
    matched: matches.length,
    conflicts: matches.filter((m) => m.conflicts.length > 0).length,
    missingInDirectory: missingInDirectory.length,
    missingInDataset: missingInDataset.length,
  },
}

fs.writeFileSync(path.join(dataDir, 'sources', 'school-directory-diff.json'), `${JSON.stringify(result, null, 2)}\n`)
console.log('学校名录对照完成：', JSON.stringify(result.summary))
console.log('  写入 sources/school-directory-diff.json')
