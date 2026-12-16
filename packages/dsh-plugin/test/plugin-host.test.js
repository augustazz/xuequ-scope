import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { apply, inject, name } from '../lib/index.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const snapshot = JSON.parse(fs.readFileSync(path.resolve(here, '../data/snapshot.json'), 'utf8'))

function fakeCtx() {
  const routes = []
  const tools = []
  const disposers = []
  return {
    routes,
    tools,
    disposers,
    ctx: {
      effect(fn) {
        const dispose = fn()
        disposers.push(dispose)
        return dispose
      },
      webServer: {
        register(route) {
          routes.push(route)
          return () => {}
        },
      },
      tools: {
        register(tool) {
          tools.push(tool)
          return () => {}
        },
      },
    },
  }
}

test('host plugin declares name and inject', () => {
  assert.equal(name, 'school-district')
  assert.deepEqual([...inject].sort(), ['tools', 'webServer'])
  assert.equal(typeof apply, 'function')
})

test('apply registers one anonymous snapshot route and one tool', () => {
  const fake = fakeCtx()
  apply(fake.ctx)
  assert.equal(fake.routes.length, 1)
  assert.equal(fake.routes[0].kind, 'exact')
  assert.equal(fake.routes[0].path, '/api/dsh-school-district/snapshot')
  assert.equal(fake.routes[0].auth, 'anonymous')

  assert.equal(fake.tools.length, 1)
  assert.equal(fake.tools[0].name, 'school_district')
  assert.equal(typeof fake.tools[0].execute, 'function')
  assert.equal(typeof fake.tools[0].output.render, 'function')
  assert.ok(fake.tools[0].output.schema, 'tool must declare an output schema')
})

test('snapshot route serves the bundled snapshot JSON', () => {
  const fake = fakeCtx()
  apply(fake.ctx)
  let status
  let body
  fake.routes[0].handler(
    { method: 'GET' },
    {
      writeHead(code) { status = code },
      end(text) { body = text },
    },
  )
  assert.equal(status, 200)
  const parsed = JSON.parse(body)
  assert.equal(parsed.schools.length, snapshot.schools.length)
  assert.equal(parsed.communities.length, snapshot.communities.length)
  assert.equal(parsed.metadata.status, snapshot.metadata.status)
  assert.ok(parsed.metadata.dataQuality && typeof parsed.metadata.dataQuality.status === 'string')
})

test('snapshot route rejects non-GET requests', () => {
  const fake = fakeCtx()
  apply(fake.ctx)
  let status
  fake.routes[0].handler(
    { method: 'POST' },
    {
      writeHead(code) { status = code },
      end() {},
    },
  )
  assert.equal(status, 405)
})

test('tool lists schools by level, type and district', () => {
  const fake = fakeCtx()
  apply(fake.ctx)
  const tool = fake.tools[0]

  const primary = tool.execute({ action: 'list_schools', level: 'primary' })
  assert.equal(primary.count, snapshot.schools.filter((s) => s.level === 'primary').length)
  assert.match(primary.text, /公办/)
  assert.ok(primary.text.includes('施教区'))

  const junior = tool.execute({ action: 'list_schools', level: 'junior' })
  assert.equal(junior.count, snapshot.schools.filter((s) => s.level === 'junior').length)

  const jianye = tool.execute({ action: 'list_schools', district: '建邺区' })
  assert.ok(jianye.count > 0)
  assert.ok(jianye.text.includes('建邺区'))
})

test('tool returns school profile with annual zone and linked communities', () => {
  const fake = fakeCtx()
  apply(fake.ctx)
  const tool = fake.tools[0]

  const withCandidates = snapshot.zones.find((zone) => zone.communities.length > 0)
  const school = snapshot.schools.find((item) => item.id === withCandidates.schoolId)
  const detail = tool.execute({ action: 'school_detail', school: school.name })
  assert.equal(detail.count, withCandidates.communities.length)
  assert.ok(detail.text.includes(school.name))
  assert.match(detail.text, /施教区（2026）/)
  assert.match(detail.text, /关联小区/)

  const byId = tool.execute({ action: 'school_detail', school: school.id })
  assert.equal(byId.count, detail.count)

  const empty = snapshot.zones.find((zone) => zone.communities.length === 0)
  const emptySchool = snapshot.schools.find((item) => item.id === empty.schoolId)
  const emptyDetail = tool.execute({ action: 'school_detail', school: emptySchool.name })
  assert.equal(emptyDetail.count, 0)
  assert.ok(emptyDetail.text.includes('施教区'))

  const missing = tool.execute({ action: 'school_detail', school: '不存在学校' })
  assert.equal(missing.count, 0)
  assert.match(missing.text, /未找到学校/)
})

test('tool notice carries the official-source disclaimer', () => {
  const fake = fakeCtx()
  apply(fake.ctx)
  const notice = fake.tools[0].execute({ action: 'notice' })
  assert.equal(notice.action, 'notice')
  assert.ok(notice.text.includes('官方'))
  assert.ok(notice.text.includes(snapshot.metadata.city))
})

test('tool render falls back to the text result', () => {
  const fake = fakeCtx()
  apply(fake.ctx)
  const tool = fake.tools[0]
  const value = tool.execute({ action: 'notice' })
  const rendered = tool.output.render({}, value)
  assert.deepEqual(rendered, [{ type: 'text', text: value.text }])
})
