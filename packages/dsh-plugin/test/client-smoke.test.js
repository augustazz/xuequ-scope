/**
 * Smoke-test the client module outside the browser: provide a fake
 * `__ModuleLoader__` and a fake React, then run `apply(ctx)` against a fake
 * ctx to check the registrations it declares.
 *
 * Run: node test/client-smoke.test.js
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const clientPath = path.resolve(here, '../lib/client.js')

/** Minimal React stand-in: createElement returns a descriptor tree. */
function fakeReact() {
  const createElement = (type, props, ...children) => ({ type, props, children })
  const Fragment = Symbol('Fragment')
  const hooks = []
  const useState = (initial) => {
    const slot = { value: typeof initial === 'function' ? initial() : initial }
    hooks.push(slot)
    return [slot.value, (next) => { slot.value = typeof next === 'function' ? next(slot.value) : next }]
  }
  const useMemo = (factory) => factory()
  const useEffect = () => {}
  return { createElement, Fragment, useState, useMemo, useEffect }
}

function loadClient() {
  const source = fs.readFileSync(clientPath, 'utf8')
  let registration
  const sandboxWindow = {
    __ModuleLoader__: {
      load(entry) { registration = entry },
    },
  }
  // The module is browser code; evaluate it with our own window/require.
  const run = new Function('window', 'require', source)
  run(sandboxWindow, (specifier) => {
    if (specifier === 'react') return fakeReact()
    throw new Error(`unexpected require: ${specifier}`)
  })
  return registration
}

test('client module registers the expected shape', () => {
  const registration = loadClient()
  assert.ok(registration, 'no registration')
  assert.equal(registration.id, 'dsh-school-district')
  assert.equal(typeof registration.factory, 'function')
})

test('apply contributes the main panel and the sidebar entry', () => {
  const registration = loadClient()
  const exports = registration.factory(() => fakeReact())
  assert.deepEqual(exports.inject, ['slots', 'locale'])
  assert.equal(typeof exports.apply, 'function')

  const registrations = []
  const localeCalls = []
  const ctx = {
    effect(fn, label) {
      const dispose = fn()
      return () => { if (typeof dispose === 'function') dispose() }
    },
    locale: {
      register: (ns, dicts) => { localeCalls.push({ ns, keys: Object.keys(dicts) }); return () => {} },
      bind: (ns) => {
        assert.equal(ns, 'schoolDistrict')
        return (key) => key
      },
    },
    slots: {
      inject(key, callback) { callback(); return () => {} },
      register(def, component) { registrations.push({ def, component }); return () => {} },
    },
  }
  exports.apply(ctx)

  assert.equal(localeCalls.length, 1)
  assert.equal(localeCalls[0].ns, 'schoolDistrict')
  assert.deepEqual(localeCalls[0].keys.sort(), ['en', 'zh'])

  const main = registrations.find((item) => item.def.name === 'main')
  const entry = registrations.find((item) => item.def.name === 'sidebar.panellist')
  assert.ok(main, 'no main panel registration')
  assert.equal(main.def.key, 'school-district')
  assert.equal(main.def.locale, 'schoolDistrict')
  assert.equal(typeof main.component, 'function')

  assert.ok(entry, 'no sidebar entry registration')
  assert.equal(entry.def.id, 'school-district')
  assert.equal(entry.def.label(), 'panel')
  assert.equal(entry.def.locale, 'schoolDistrict')
  assert.equal(typeof entry.component, 'function')
})

test('the page renders the loading state before data arrives', () => {
  const registration = loadClient()
  const exports = registration.factory(() => fakeReact())
  const registrations = []
  exports.apply({
    effect: (fn) => { fn(); return () => {} },
    locale: { register: () => () => {}, bind: () => (key) => key },
    slots: {
      inject: (key, callback) => { callback(); return () => {} },
      register: (def, component) => { registrations.push({ def, component }); return () => {} },
    },
  })
  const Page = registrations.find((item) => item.def.name === 'main').component
  // Fake global fetch that never resolves, so the first render is "loading".
  const originalFetch = globalThis.fetch
  globalThis.fetch = () => new Promise(() => {})
  try {
    const tree = Page({ t: (key) => key })
    assert.equal(tree.type, 'div')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('zh and en dictionaries carry the same keys', () => {
  const registration = loadClient()
  const captured = []
  const exports = registration.factory(() => fakeReact())
  exports.apply({
    effect: (fn) => { fn(); return () => {} },
    locale: {
      register: (ns, dicts) => { captured.push(dicts); return () => {} },
      bind: () => (key) => key,
    },
    slots: {
      inject: (key, callback) => { callback(); return () => {} },
      register: () => () => {},
    },
  })
  const [dicts] = captured
  assert.deepEqual(Object.keys(dicts.zh).sort(), Object.keys(dicts.en).sort())
})
