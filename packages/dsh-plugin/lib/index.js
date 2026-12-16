/**
 * Host half of the school-district bundle.
 *
 * It owns the static snapshot the page reads, exposes it over one loopback
 * route so the browser half stays a plain view, and adds an agent tool that
 * answers the same questions from the same file.
 *
 * The page and agent tool read the same source-backed school, zone, community,
 * and tag records from the static snapshot.
 */
import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const name = 'school-district'
const ROUTE = '/api/dsh-school-district/snapshot'
const MAX_BYTES = 8 * 1024 * 1024

/** Host services required before the plugin can apply. */
const inject = ['webServer', 'tools']

let cached

/**
 * Read the bundled snapshot, reusing the parsed copy while the file is unchanged.
 * Rebuilding the snapshot on disk therefore reaches the page without a restart.
 */
function snapshot() {
  const file = fileURLToPath(new URL('../data/snapshot.json', import.meta.url))
  const { mtimeMs, ctimeMs, size } = statSync(file)
  const stamp = `${mtimeMs}:${ctimeMs}:${size}`
  if (cached !== undefined && cached.stamp === stamp) return cached.data
  if (size > MAX_BYTES) throw new Error(`snapshot is larger than ${MAX_BYTES} bytes`)
  const text = readFileSync(file, 'utf8')
  cached = { stamp, data: JSON.parse(text) }
  return cached.data
}

const LEVEL_LABEL = { primary: '小学', junior: '初中' }

/** One school line for the tool's text answer. */
function schoolLine(school) {
  const type = school.type === 'public' ? '公办' : '民办'
  const zone = school.hasAttendanceZone ? '有施教区资料' : '暂无施教区资料'
  return `- ${school.name}（${type}·${school.district}·${LEVEL_LABEL[school.level] ?? school.level}·${zone}）`
}

export function apply(ctx) {
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: ROUTE,
    // The snapshot is public demo data; read-only and safe without credentials.
    auth: 'anonymous',
    handler: (req, res) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: 'method not allowed' }))
        return
      }
      try {
        const body = JSON.stringify(snapshot())
        res.writeHead(200, {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
        })
        res.end(req.method === 'HEAD' ? undefined : body)
      } catch (error) {
        res.writeHead(500, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }))
      }
    },
  }), 'school-district: snapshot route')

  ctx.effect(() => ctx.tools.register({
    name: 'school_district',
    description:
      'Look up source-backed Nanjing school profiles by level/type/district, one school\'s annual attendance zone, linked community records and maintained tags, or the dataset notice. No recommendation scores are calculated.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: ['list_schools', 'school_detail', 'notice'],
          description: 'list_schools filters school records; school_detail returns the school profile, annual zone, linked communities and tags; notice returns data source and coverage notes.',
        },
        level: {
          type: 'string',
          enum: ['primary', 'junior'],
          description: 'School level filter for list_schools.',
        },
        type: {
          type: 'string',
          enum: ['public', 'private'],
          description: 'School type filter for list_schools.',
        },
        district: {
          type: 'string',
          description: 'District filter for list_schools, for example 鼓楼区 or 江北新区（浦口区）.',
        },
        school: {
          type: 'string',
          description: 'School id or name (or alias) for school_detail.',
        },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          action: { type: 'string' },
          text: { type: 'string' },
          count: { type: 'integer' },
        },
        required: ['action', 'text'],
      },
      render: (_args, value) => [{ type: 'text', text: value.text }],
    },
    execute: (args) => {
      const data = snapshot()
      const action = typeof args.action === 'string' ? args.action : 'list_schools'

      if (action === 'notice') {
        return {
          action,
          text: [
            data.metadata.disclaimer,
            `数据版本：${data.metadata.city} ${data.metadata.year}，构建于 ${data.metadata.builtAt}`,
            `快照说明：${data.metadata.note}`,
          ].join('\n'),
        }
      }

      if (action === 'school_detail') {
        const key = String(args.school ?? '').trim().toLowerCase()
        const school = data.schools.find((item) =>
          item.id.toLowerCase() === key
          || item.name.toLowerCase() === key
          || (item.aliases ?? []).some((alias) => alias.toLowerCase() === key),
        )
        if (school === undefined) {
          return { action, text: `未找到学校：${args.school ?? ''}`, count: 0 }
        }
        const zone = data.zones
          .filter((item) => item.schoolId === school.id)
          .sort((a, b) => Number(b.year) - Number(a.year))[0]
        const communityIds = new Set(zone?.communities ?? [])
        const communities = data.communities.filter((item) => communityIds.has(item.id))
        const tagCatalog = new Map((data.tagCatalog ?? []).map((item) => [item.id, item.label]))
        const tags = (data.tagValues ?? []).filter((item) => item.entityType === 'school' && item.entityId === school.id)
        const lines = [
          schoolLine(school),
          `入学方式：${school.admissionMethod ?? '暂无资料'}`,
          zone
            ? `施教区（${zone.year}）：${zone.scopeText}\n来源：${zone.source ?? '暂无'}${zone.publishedAt ? ` · ${zone.publishedAt}` : ''}`
            : '暂无施教区数据。',
          `关联小区（${communities.length} 个）：`,
          ...communities.map((community) => {
            const price = community.price
            return `  - ${community.name}：${price ? `${price.priceKind === 'listing' ? '挂牌' : '成交'}总价 ${price.medianTotalPriceWan ?? '—'} 万元，单价 ${price.medianUnitPriceYuan ?? '—'} 元/㎡，${price.sampleCount ?? 0} 条样本` : '暂无价格记录'}；建成年代 ${community.buildYear ?? '暂无资料'}；容积率 ${community.plotRatio ?? '暂无资料'}；绿化率 ${community.greenRate ?? '暂无资料'}`
          }),
          `学校标签（${tags.length} 条）：`,
          ...tags.map((tag) => `  - ${tagCatalog.get(tag.tagId) ?? tag.tagId}：${tag.value}${tag.yearOrCohort ? `（${tag.yearOrCohort}）` : ''}；来源 ${tag.sourceUrl ?? tag.source ?? '暂无'}；状态 ${tag.reviewStatus ?? '待核验'}`),
        ]
        return { action, text: lines.join('\n'), count: communities.length }
      }

      const schools = data.schools.filter((school) => {
        if (args.level !== undefined && school.level !== args.level) return false
        if (args.type !== undefined && school.type !== args.type) return false
        if (args.district !== undefined && school.district !== args.district) return false
        return true
      })
      return {
        action: 'list_schools',
        count: schools.length,
        text: schools.length === 0
          ? '没有匹配的学校。'
          : schools.map(schoolLine).join('\n'),
      }
    },
  }), 'school-district: agent tool')
}

export { name, inject }
