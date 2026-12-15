/**
 * Host half of the school-district bundle.
 *
 * It owns the static snapshot the page reads, exposes it over one loopback
 * route so the browser half stays a plain view, and adds an agent tool that
 * answers the same questions from the same file.
 *
 * The page does its own weighting in the browser: the snapshot already carries
 * every dimension score, so small adjustments (budget, weights, α) need no
 * round trip and never re-rank the saved school list.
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
  const zone = school.hasAttendanceZone ? '有施教区' : '无施教区'
  return `- ${school.name}（${type}·${school.district}·${LEVEL_LABEL[school.level] ?? school.level}·${zone}）综合分 ${school.score.total ?? '—'}，覆盖率 ${Math.round((school.score.coverage ?? 0) * 100)}%`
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
      'Look up the saved Nanjing school-district snapshot: schools by level/type/district, one school\'s district-home candidates, or the dataset notice. The data is a demo set, not an official ranking.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: ['list_schools', 'school_detail', 'notice'],
          description: 'list_schools ranks schools; school_detail returns one school and its housing rows; notice returns the dataset disclaimer.',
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
          description: 'District filter for list_schools, for example 鼓楼区.',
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
        const block = data.housingBySchool[school.id]
        const rows = (block?.rows ?? []).map((row) => {
          const community = data.communities.find((item) => item.id === row.communityId)
          const price = community?.price
          return `  - ${community?.name ?? row.communityId}：总价 ${price?.medianTotalPriceWan ?? '—'} 万，单价 ${price?.medianUnitPriceYuan ?? '—'} 元/㎡，学区房总分 ${row.total}（置信度 ${row.confidence}）`
        })
        const lines = [
          schoolLine(school),
          `入学方式：${school.admissionMethod}`,
          block ? `学区房候选（共 ${rows.length} 个）：` : '暂无施教区数据，不能按学区房匹配。',
          ...rows,
        ]
        if (!school.hasAttendanceZone) lines.push('说明：民办/特殊招生学校按摇号或测评入学，买学区房不代表能入学。')
        return { action, text: lines.join('\n'), count: rows.length }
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
