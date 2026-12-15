window.__ModuleLoader__.load({
  id: 'dsh-school-district',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useMemo, useState } = React

    const NS = 'schoolDistrict'
    const PANEL_ID = 'school-district'
    const ROUTE = '/api/dsh-school-district/snapshot'

    const zh = {
      panel: '学区房',
      title: '南京学区房决策助手',
      subtitle: '先看学校榜单，再看该校学区房；预算、权重与 α 调整后总分和排序同步变化。',
      demo: '演示数据 · 非官方排名',
      partial: '部分真实 · 施教区待核对 · 非官方排名',
      verified: '官方来源 · 非官方排名',
      qualityDemo: '当前为演示数据：学校评分、小区与成交价为构造值；施教区未核对官方公告。',
      qualityPartial: '学校与价格来自公开来源；施教区尚未全部核对官方公告。',
      qualityVerified: '学校、施教区与成交价均来自已核对来源；评分仍是非官方排名。',
      level: '学段',
      primary: '小学',
      junior: '初中',
      budget: '预算上限',
      budgetUnit: '万元（留空 = 不限）',
      weights: '维度权重',
      totalPrice: '总价',
      comfort: '居住舒适度',
      unitPrice: '单价',
      schoolWeight: '学校权重 α',
      alphaHint: 'α 越大越看重学校；联合分 = α×学校分 + (1−α)×学区房分',
      reset: '恢复默认',
      schools: '学校榜单',
      schoolCount: '所',
      public: '公办',
      private: '民办',
      hasZone: '有施教区',
      noZone: '无施教区',
      coverage: '覆盖率',
      missing: '缺失',
      selectHint: '从左侧选择一所学校，查看它的学区房候选。',
      housing: '学区房候选',
      zoneScope: '施教区范围',
      zoneScopeSource: '来源',
      zoneNoMatch: '官方施教区范围是文字描述（社区/村/道路），未能与挂牌小区名对应；下方只展示范围原文。',
      zoneEmpty: '该范围暂未匹配到挂牌小区。',
      noneAfterBudget: '预算内没有候选，试着放宽预算。',
      noZoneBody: '该校为民办或特殊招生，无施教区，不能按学区房匹配。民办需摇号、买学区房不代表能入学。',
      totalPriceWan: '万',
      listingPrice: '挂牌价（非成交价）',
      dealPrice: '成交价',
      unitPriceYuan: '元/㎡',
      comfortScore: '舒适度',
      totalScore: '总分',
      joint: '联合分',
      confidence: '置信度',
      missingDims: '缺失维度',
      coverageLabel: '覆盖率',
      comfortMissing: '该小区缺容积率/绿化率等公开数据，舒适度未参与评分',
      core: '核心',
      supplementary: '补充',
      comfortOptional: '舒适度（补充，可调）',
      coreNote: '总分以总价与单价为主；舒适度是补充信息，数据常缺失。',
      low: '低',
      medium: '中',
      high: '高',
      details: '评分明细',
      schoolDims: '学校维度分',
      comfortDims: '舒适度子项',
      dataNote: '学校名为真实校名，评分、小区、成交价与施教区对应关系均为构造值；施教区未核对官方公告，置信度按低处理。',
      loading: '加载中…',
      loadFailed: '加载失败：{error}',
      sample: '样本',
      noData: '暂无',
      allSchools: '全部',
      weightsNow: '当前权重',
      baseline: '归一化基准：施教区内全部候选（筛选前），因此调整预算不会让剩余候选分数跳变。',
    }

    const en = {
      panel: 'School district',
      title: 'Nanjing school-district finder',
      subtitle: 'Browse schools, then their district homes. Budget, weights and α update totals and order in place.',
      demo: 'Demo data · not an official ranking',
      partial: 'Part real · zones unverified · not an official ranking',
      verified: 'Official sources · not an official ranking',
      qualityDemo: 'Demo data: school scores, communities and prices are constructed; zones are not verified against official notices.',
      qualityPartial: 'Schools and prices come from public sources; zones are not yet all verified against official notices.',
      qualityVerified: 'Schools, zones and prices come from verified sources; scores are still not an official ranking.',
      level: 'Level',
      primary: 'Primary',
      junior: 'Junior',
      budget: 'Budget cap',
      budgetUnit: '10k CNY (blank = none)',
      weights: 'Weights',
      totalPrice: 'Total price',
      comfort: 'Comfort',
      unitPrice: 'Unit price',
      schoolWeight: 'School weight α',
      alphaHint: 'Higher α favours the school; joint = α×school + (1−α)×housing',
      reset: 'Reset',
      schools: 'Schools',
      schoolCount: 'schools',
      public: 'Public',
      private: 'Private',
      hasZone: 'District zone',
      noZone: 'No zone',
      coverage: 'Coverage',
      missing: 'missing',
      selectHint: 'Pick a school on the left to see its district-home candidates.',
      housing: 'District homes',
      zoneScope: 'Attendance-zone scope',
      zoneScopeSource: 'Source',
      zoneNoMatch: 'The official scope is described by villages/communities/roads and could not be matched to listed community names; the scope text is shown instead.',
      zoneEmpty: 'No listed community matched this scope.',
      noneAfterBudget: 'No candidate within the budget; try raising it.',
      noZoneBody: 'This school is private or admits by test, so it has no attendance zone. Private schools use a lottery; buying a home does not guarantee admission.',
      totalPriceWan: '10k',
      listingPrice: 'Listing price (not a deal)',
      dealPrice: 'Deal price',
      unitPriceYuan: 'CNY/㎡',
      comfortScore: 'Comfort',
      totalScore: 'Total',
      joint: 'Joint',
      confidence: 'Confidence',
      missingDims: 'Missing',
      coverageLabel: 'Coverage',
      comfortMissing: 'No public plot-ratio/green-rate data; comfort excluded from scoring',
      core: 'Core',
      supplementary: 'Supplement',
      comfortOptional: 'Comfort (supplement)',
      coreNote: 'Totals are driven by total price and unit price; comfort is supplementary and often missing.',
      low: 'low',
      medium: 'medium',
      high: 'high',
      details: 'Score detail',
      schoolDims: 'School dimensions',
      comfortDims: 'Comfort components',
      dataNote: 'School names are real; scores, communities, prices and zone mappings are constructed. Zones are not verified against official notices, so confidence stays low.',
      loading: 'Loading…',
      loadFailed: 'Load failed: {error}',
      sample: 'samples',
      noData: 'n/a',
      allSchools: 'All',
      weightsNow: 'Active weights',
      baseline: 'Normalisation baseline: every candidate in the zone before filtering, so changing the budget never shifts the remaining scores.',
    }

    const css = `
.sd-root { display:flex; flex-direction:column; height:100%; min-height:0; color:var(--dsw-alias-label-primary); background:var(--dsw-alias-bg-base); }
.sd-head { flex:none; padding:22px 28px 14px; border-bottom:1px solid var(--dsw-alias-border-l1); }
.sd-titlerow { display:flex; align-items:baseline; gap:10px; flex-wrap:wrap; }
.sd-title { font-size:17px; font-weight:600; margin:0; }
.sd-badge { font-size:11px; line-height:16px; padding:1px 8px; border-radius:9px; border:1px solid var(--dsw-alias-state-warn-primary); color:var(--dsw-alias-state-warn-primary); }
.sd-sub { margin:6px 0 0; font-size:12.5px; color:var(--dsw-alias-label-secondary); }
.sd-controls { flex:none; display:flex; flex-wrap:wrap; gap:14px 22px; align-items:flex-end; padding:14px 28px; border-bottom:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); }
.sd-field { display:flex; flex-direction:column; gap:5px; }
.sd-label { font-size:11.5px; color:var(--dsw-alias-label-secondary); }
.sd-seg { display:inline-flex; border:1px solid var(--dsw-alias-border-l1); border-radius:8px; overflow:hidden; }
.sd-seg button { appearance:none; border:0; background:transparent; color:var(--dsw-alias-label-secondary); font:inherit; font-size:12.5px; padding:5px 14px; cursor:pointer; }
.sd-seg button[data-active="true"] { background:var(--dsw-alias-brand-primary); color:#fff; }
.sd-input { width:110px; font:inherit; font-size:12.5px; padding:5px 8px; border-radius:8px; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); }
.sd-input:focus { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:1px; }
.sd-slider { display:flex; flex-direction:column; gap:2px; min-width:132px; }
.sd-sliderhead { display:flex; justify-content:space-between; gap:8px; font-size:11.5px; color:var(--dsw-alias-label-secondary); }
.sd-sliderhead b { color:var(--dsw-alias-label-primary); font-weight:600; }
.sd-slider input { width:100%; accent-color:var(--dsw-alias-brand-primary); }
.sd-reset { appearance:none; font:inherit; font-size:12px; padding:5px 12px; border-radius:8px; border:1px solid var(--dsw-alias-border-l1); background:transparent; color:var(--dsw-alias-label-secondary); cursor:pointer; }
.sd-reset:hover { border-color:var(--dsw-alias-border-l2); color:var(--dsw-alias-label-primary); }
.sd-body { flex:1; min-height:0; display:grid; grid-template-columns:minmax(300px, 380px) 1fr; }
.sd-col { min-height:0; overflow:auto; padding:16px 20px 40px; }
.sd-col + .sd-col { border-left:1px solid var(--dsw-alias-border-l1); }
.sd-sectionhead { display:flex; align-items:baseline; justify-content:space-between; gap:10px; margin:0 0 10px; }
.sd-sectiontitle { font-size:12.5px; font-weight:600; color:var(--dsw-alias-label-secondary); letter-spacing:.02em; }
.sd-list { display:flex; flex-direction:column; gap:8px; }
.sd-card { text-align:left; appearance:none; font:inherit; cursor:pointer; display:flex; flex-direction:column; gap:6px; padding:10px 12px; border-radius:10px; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); color:inherit; }
.sd-card:hover { border-color:var(--dsw-alias-border-l2); }
.sd-card[data-active="true"] { border-color:var(--dsw-alias-brand-primary); box-shadow:inset 0 0 0 1px var(--dsw-alias-brand-primary); }
.sd-cardtop { display:flex; align-items:flex-start; justify-content:space-between; gap:10px; }
.sd-name { font-size:13px; font-weight:600; line-height:1.35; }
.sd-score { font-size:18px; font-weight:650; font-variant-numeric:tabular-nums; color:var(--dsw-alias-brand-primary); }
.sd-meta { display:flex; flex-wrap:wrap; gap:6px; }
.sd-tag { font-size:11px; line-height:16px; padding:0 7px; border-radius:8px; border:1px solid var(--dsw-alias-border-l1); color:var(--dsw-alias-label-secondary); white-space:nowrap; }
.sd-tag[data-kind="public"] { border-color:var(--dsw-alias-state-success-primary); color:var(--dsw-alias-state-success-primary); }
.sd-tag[data-kind="private"] { border-color:var(--dsw-alias-state-warn-primary); color:var(--dsw-alias-state-warn-primary); }
.sd-tag[data-kind="nozone"] { border-color:var(--dsw-alias-border-l2); color:var(--dsw-alias-label-secondary); }
.sd-empty { padding:26px 4px; font-size:12.5px; line-height:1.7; color:var(--dsw-alias-label-secondary); max-width:560px; }
.sd-warn { margin:0 0 12px; padding:9px 12px; border-radius:9px; border:1px solid var(--dsw-alias-state-warn-primary); color:var(--dsw-alias-state-warn-primary); font-size:12px; line-height:1.6; }
.sd-zone { margin-bottom: 10px; }
.sd-scope { margin: 0; padding: 9px 12px; border-radius: 9px; background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); font-size: 12px; line-height: 1.7; color: var(--dsw-alias-label-primary); }
.sd-housing { display:flex; flex-direction:column; gap:10px; }
.sd-row { display:grid; grid-template-columns:1.4fr 1fr 1fr 1fr .9fr .9fr; gap:10px; align-items:center; padding:10px 12px; border-radius:10px; border:1px solid var(--dsw-alias-border-l1); background:var(--dsw-alias-bg-layer-1); }
.sd-rowhead { font-size:11px; color:var(--dsw-alias-label-secondary); padding:0 12px; }
.sd-cell { display:flex; flex-direction:column; gap:2px; font-size:12px; font-variant-numeric:tabular-nums; }
.sd-cell small { font-size:10.5px; color:var(--dsw-alias-label-secondary); }
.sd-cell b { font-weight:600; }
.sd-bar { position:relative; height:4px; border-radius:2px; background:var(--dsw-alias-border-l1); overflow:hidden; margin-top:3px; }
.sd-bar span { position:absolute; inset:0 auto 0 0; background:var(--dsw-alias-brand-primary); }
.sd-total { font-size:16px; font-weight:650; color:var(--dsw-alias-brand-primary); }
.sd-joint { color:var(--dsw-alias-state-success-primary); }
.sd-broken { font-size:11px; }
.sd-details { margin-top:22px; }
.sd-details summary { cursor:pointer; font-size:12px; color:var(--dsw-alias-label-secondary); }
.sd-dims { display:grid; grid-template-columns:repeat(auto-fill, minmax(180px, 1fr)); gap:8px 16px; margin:10px 0 0; }
.sd-dim { font-size:11.5px; color:var(--dsw-alias-label-secondary); display:flex; flex-direction:column; gap:3px; }
.sd-dimhead { display:flex; justify-content:space-between; gap:8px; }
.sd-dimhead b { color:var(--dsw-alias-label-primary); font-weight:600; }
.sd-note { margin:18px 0 0; font-size:11px; line-height:1.7; color:var(--dsw-alias-label-secondary); }
.sd-status { padding:28px; font-size:13px; color:var(--dsw-alias-label-secondary); }
@media (max-width: 900px) {
  .sd-body { grid-template-columns:1fr; }
  .sd-col + .sd-col { border-left:0; border-top:1px solid var(--dsw-alias-border-l1); }
  .sd-row { grid-template-columns:1fr 1fr; }
  .sd-rowhead { display:none; }
}
`

    // 注意：这里是 @xuequ-scope/core 评分逻辑的**镜像副本**。
    // DSH 浏览器端的 require 只能解析 client 模块表里的包，核心包没有 client bundle，
    // 无法直接 require('@xuequ-scope/core')；因此权重与加权逻辑在此保留一份。
    // 修改规则时请同步 packages/core/src/scoring.js（见 docs/architecture.md「已知重复」）。
    const DEFAULT_WEIGHTS = { totalPrice: 45, comfort: 20, unitPrice: 35 }
    const DEFAULT_ALPHA = 0.5

    const levelLabel = (t, level) => (level === 'junior' ? t('junior') : t('primary'))
    const confidenceLabel = (t, value) => t(value === 'high' ? 'high' : value === 'medium' ? 'medium' : 'low')
    const round1 = (value) => (typeof value === 'number' && Number.isFinite(value) ? Math.round(value * 10) / 10 : null)

    /** Re-weight one housing row from its saved dimension scores; the scores themselves never change. */
    function housingTotal(row, weights) {
      const parts = [
        [row.dims?.totalPrice?.score, weights.totalPrice],
        [row.dims?.comfort?.score, weights.comfort],
        [row.dims?.unitPrice?.score, weights.unitPrice],
      ]
      let sum = 0
      let used = 0
      for (const [score, weight] of parts) {
        if (typeof score !== 'number' || !Number.isFinite(score)) continue
        if (!(weight > 0)) continue
        sum += score * weight
        used += weight
      }
      return used > 0 ? sum / used : null
    }

    function Bar({ value }) {
      const width = typeof value === 'number' ? Math.max(0, Math.min(100, value)) : 0
      return h('span', { className: 'sd-bar' }, h('span', { style: { width: `${width}%` } }))
    }

    function Slider({ label, value, onChange, suffix }) {
      return h('label', { className: 'sd-slider' },
        h('span', { className: 'sd-sliderhead' },
          h('span', null, label),
          h('b', null, suffix === undefined ? String(value) : `${value}${suffix}`)),
        h('input', {
          type: 'range',
          min: 0,
          max: 100,
          step: 5,
          value,
          onChange: (event) => { onChange(Number(event.target.value)) },
        }))
    }

    function Icon({ size }) {
      const edge = typeof size === 'number' ? size : 18
      return h('svg', {
        width: edge, height: edge, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true,
      },
        h('path', { d: 'M3 10.5 12 4l9 6.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z' }))
    }

    function SchoolCard({ school, active, t, onSelect }) {
      return h('button', {
        type: 'button',
        className: 'sd-card',
        'data-active': active ? 'true' : 'false',
        onClick: onSelect,
      },
      h('span', { className: 'sd-cardtop' },
        h('span', { className: 'sd-name' }, school.name),
        h('span', { className: 'sd-score' }, school.score.total ?? '—')),
      h('span', { className: 'sd-meta' },
        h('span', { className: 'sd-tag', 'data-kind': school.type }, school.type === 'public' ? t('public') : t('private')),
        h('span', { className: 'sd-tag' }, school.district),
        h('span', {
          className: 'sd-tag',
          'data-kind': school.hasAttendanceZone ? undefined : 'nozone',
        }, school.hasAttendanceZone ? t('hasZone') : t('noZone')),
        h('span', { className: 'sd-tag' }, `${t('coverage')} ${Math.round((school.score.coverage ?? 0) * 100)}%`)))
    }

    function SchoolPanel({ school, t }) {
      const dims = Object.entries(school.score.dims ?? {})
      return h('details', { className: 'sd-details' },
        h('summary', null, `${t('schoolDims')} · ${t('details')}`),
        h('div', { className: 'sd-dims' },
          dims.map(([key, dim]) => h('div', { className: 'sd-dim', key },
            h('span', { className: 'sd-dimhead' },
              h('span', null, dim.label),
              h('b', null, dim.score === null || dim.score === undefined ? t('noData') : String(dim.score))),
            h(Bar, { value: dim.score }),
            h('span', null, `w${dim.weight}`)))))
    }

    function HousingRow({ row, community, schoolScore, weights, alpha, t }) {
      const total = housingTotal(row, weights)
      const joint = typeof total === 'number' && typeof schoolScore === 'number'
        ? round1(alpha * schoolScore + (1 - alpha) * total)
        : null
      const price = community?.price ?? null
      const priceKindLabel = price && price.priceKind === 'listing' ? t('listingPrice') : t('dealPrice')
      const comfortDims = Object.entries(row.comfortBreakdown ?? {})

      return h('div', { className: 'sd-row' },
        h('div', { className: 'sd-cell' },
          h('b', null, community?.name ?? row.communityId),
          h('small', null, `${community?.district ?? ''}${community?.buildYear ? ` · ${community.buildYear}年建` : ''}`),
          comfortDims.length > 0 && h('details', { className: 'sd-details', style: { marginTop: '2px' } },
            h('summary', null, t('comfortDims')),
            h('small', null, comfortDims
              .map(([, dim]) => `${dim.label} ${dim.raw ?? '—'}（${dim.score ?? '—'}）`)
              .join(' · ')))),
        h('div', { className: 'sd-cell' },
          h('small', null, `${t('totalPrice')} · ${priceKindLabel}`),
          h('b', null, price ? `${price.medianTotalPriceWan} ${t('totalPriceWan')}` : t('noData')),
          h(Bar, { value: row.dims?.totalPrice?.score })),
        h('div', { className: 'sd-cell' },
          h('small', null, t('unitPrice')),
          h('b', null, price ? `${price.medianUnitPriceYuan}` : t('noData')),
          h(Bar, { value: row.dims?.unitPrice?.score })),
        h('div', { className: 'sd-cell' },
          h('small', null, t('comfortScore')),
          h('b', null, row.dims?.comfort?.score ?? t('noData')),
          h(Bar, { value: row.dims?.comfort?.score })),
        h('div', { className: 'sd-cell' },
          h('small', null, t('joint')),
          h('b', { className: 'sd-joint' }, joint ?? t('noData'))),
        h('div', { className: 'sd-cell' },
          h('small', null, t('totalScore')),
          h('b', { className: 'sd-total' }, total === null ? t('noData') : round1(total)),
          h('small', { className: 'sd-broken' },
            `${t('confidence')} ${confidenceLabel(t, row.confidence)}${price ? ` · ${t('sample')} ${price.sampleCount}` : ''}
            ${typeof row.coverage === 'number' ? ` · ${t('coverageLabel')} ${Math.round(row.coverage * 100)}%` : ''}`),
          Array.isArray(row.missing) && row.missing.includes('comfort')
            && h('small', { className: 'sd-broken', title: t('comfortMissing') }, t('comfortMissing'))))
    }

    /** 按快照的数据质量选择角标与说明；快照缺 dataQuality 时退回 demo，绝不假装真实。 */
    function qualityOf(data) {
      const status = data?.metadata?.dataQuality?.status
      if (status === 'verified' || status === 'partial') return status
      return 'demo'
    }

    function Page(props) {
      const t = props.t
      const [state, setState] = useState({ status: 'loading', data: null, error: null })
      const [level, setLevel] = useState('primary')
      const [selectedId, setSelectedId] = useState(null)
      const [budget, setBudget] = useState('')
      const [weights, setWeights] = useState(DEFAULT_WEIGHTS)
      const [alpha, setAlpha] = useState(DEFAULT_ALPHA)

      useEffect(() => {
        let live = true
        fetch(ROUTE, { credentials: 'same-origin' })
          .then((response) => {
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            return response.json()
          })
          .then((data) => { if (live) setState({ status: 'ready', data, error: null }) })
          .catch((error) => { if (live) setState({ status: 'failed', data: null, error: String(error.message ?? error) }) })
        return () => { live = false }
      }, [])

      const data = state.data
      const schools = useMemo(() => {
        if (!data) return []
        return data.schools.filter((school) => school.level === level)
      }, [data, level])

      const school = useMemo(
        () => schools.find((item) => item.id === selectedId) ?? schools[0] ?? null,
        [schools, selectedId],
      )

      const budgetWan = Number.parseFloat(budget)
      const hasBudget = Number.isFinite(budgetWan) && budgetWan > 0

      const rows = useMemo(() => {
        if (!data || !school) return []
        const block = data.housingBySchool?.[school.id]
        const communityById = new Map((data.communities ?? []).map((item) => [item.id, item]))
        const list = (block?.rows ?? []).map((row) => ({
          row,
          community: communityById.get(row.communityId) ?? null,
        }))
        const filtered = hasBudget
          ? list.filter(({ community }) => (community?.price?.medianTotalPriceWan ?? Infinity) <= budgetWan)
          : list
        return filtered
          .map((item) => ({ ...item, total: housingTotal(item.row, weights) }))
          .sort((a, b) => (b.total ?? -1) - (a.total ?? -1))
      }, [data, school, hasBudget, budgetWan, weights])

      const reset = () => {
        setBudget('')
        setWeights(DEFAULT_WEIGHTS)
        setAlpha(DEFAULT_ALPHA)
      }

      if (state.status === 'loading') {
        return h('div', { className: 'sd-root' }, h('div', { className: 'sd-status' }, t('loading')))
      }
      if (state.status === 'failed') {
        return h('div', { className: 'sd-root' },
          h('div', { className: 'sd-status' }, t('loadFailed').replace('{error}', state.error ?? '')))
      }

      const zoneBlock = school ? data.housingBySchool?.[school.id] : null
      const quality = qualityOf(data)
      const qualityText = quality === 'verified' ? t('qualityVerified') : quality === 'partial' ? t('qualityPartial') : t('qualityDemo')
      const qualityReasons = Array.isArray(data?.metadata?.dataQuality?.reasons) ? data.metadata.dataQuality.reasons : []

      return h('div', { className: 'sd-root' },
        h('style', null, css),
        h('header', { className: 'sd-head' },
          h('div', { className: 'sd-titlerow' },
            h('h1', { className: 'sd-title' }, t('title')),
            h('span', { className: 'sd-badge' }, t(quality))),
          h('p', { className: 'sd-sub' }, t('subtitle')),
          qualityReasons.length > 0 && h('p', { className: 'sd-sub' }, qualityReasons.join('；'))),

        h('div', { className: 'sd-controls' },
          h('div', { className: 'sd-field' },
            h('span', { className: 'sd-label' }, t('level')),
            h('div', { className: 'sd-seg', role: 'group', 'aria-label': t('level') },
              ['primary', 'junior'].map((value) => h('button', {
                key: value,
                type: 'button',
                'data-active': level === value ? 'true' : 'false',
                onClick: () => { setLevel(value) },
              }, value === 'primary' ? t('primary') : t('junior'))))),
          h('div', { className: 'sd-field' },
            h('label', { className: 'sd-label', htmlFor: 'sd-budget' }, `${t('budget')} · ${t('budgetUnit')}`),
            h('input', {
              id: 'sd-budget',
              className: 'sd-input',
              type: 'number',
              min: 0,
              step: 10,
              inputMode: 'numeric',
              placeholder: '600',
              value: budget,
              onChange: (event) => { setBudget(event.target.value) },
            })),
          h(Slider, {
            label: t('totalPrice'),
            value: weights.totalPrice,
            onChange: (value) => { setWeights((current) => ({ ...current, totalPrice: value })) },
          }),
          h(Slider, {
            label: t('unitPrice'),
            value: weights.unitPrice,
            onChange: (value) => { setWeights((current) => ({ ...current, unitPrice: value })) },
          }),
          h(Slider, {
            label: t('comfortOptional'),
            value: weights.comfort,
            onChange: (value) => { setWeights((current) => ({ ...current, comfort: value })) },
          }),
          h(Slider, {
            label: t('schoolWeight'),
            value: Math.round(alpha * 100),
            suffix: '%',
            onChange: (value) => { setAlpha(value / 100) },
          }),
          h('button', { type: 'button', className: 'sd-reset', onClick: reset }, t('reset'))),

        h('div', { className: 'sd-body' },
          h('section', { className: 'sd-col', 'aria-label': t('schools') },
            h('div', { className: 'sd-sectionhead' },
              h('span', { className: 'sd-sectiontitle' }, t('schools')),
              h('span', { className: 'sd-tag' }, `${schools.length} ${t('schoolCount')}`)),
            h('div', { className: 'sd-list' },
              schools.map((item) => h(SchoolCard, {
                key: item.id,
                school: item,
                active: item.id === selectedId,
                t,
                onSelect: () => { setSelectedId(item.id) },
              })))),

          h('section', { className: 'sd-col', 'aria-label': t('housing') },
            school === null
              ? h('div', { className: 'sd-empty' }, t('selectHint'))
              : h(React.Fragment, null,
                h('div', { className: 'sd-sectionhead' },
                  h('span', { className: 'sd-sectiontitle' },
                    `${school.name} · ${t('housing')}`),
                  h('span', { className: 'sd-tag' },
                    `${t('weightsNow')} ${weights.totalPrice}/${weights.comfort}/${weights.unitPrice}`)),
                school.hasAttendanceZone
                  ? h(React.Fragment, null,
                    (zoneBlock?.warnings ?? []).length > 0
                      && h('p', { className: 'sd-warn' }, zoneBlock.warnings.join('；')),
                    h('div', { className: 'sd-zone' },
                      h('div', { className: 'sd-sectionhead' },
                        h('span', { className: 'sd-sectiontitle' }, t('zoneScope')),
                        zoneBlock && zoneBlock.zoneSource
                          ? h('a', { className: 'sd-tag', href: zoneBlock.zoneSource, target: '_blank', rel: 'noreferrer' }, t('zoneScopeSource'))
                          : null),
                      h('p', { className: 'sd-scope' }, zoneBlock?.zoneScopeText ?? t('noData'))),
                    rows.length === 0
                      ? h('div', { className: 'sd-empty' }, zoneBlock?.zoneScopeText ? t('zoneNoMatch') : t('noneAfterBudget'))
                      : h('div', { className: 'sd-housing' },
                        h('div', { className: 'sd-row sd-rowhead' },
                          h('span', null, t('housing')),
                          h('span', null, `${t('totalPrice')} · ${t('core')}`),
                          h('span', null, `${t('unitPrice')} · ${t('core')}`),
                          h('span', null, `${t('comfortScore')} · ${t('supplementary')}`),
                          h('span', null, t('joint')),
                          h('span', null, t('totalScore'))),
                        rows.map(({ row, community }) => h(HousingRow, {
                          key: row.communityId,
                          row,
                          community,
                          schoolScore: school.score.total,
                          weights,
                          alpha,
                          t,
                        }))),
                    h('p', { className: 'sd-note' }, t('coreNote')),
                    h('p', { className: 'sd-note' }, t('baseline')))
                  : h('div', { className: 'sd-empty' }, t('noZoneBody')),
                h(SchoolPanel, { school, t }),
                h('p', { className: 'sd-note' }, qualityText)))))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'school-district: dictionaries')
        const t = ctx.locale.bind(NS)
        ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
        }, Page)), 'school-district: page')
        ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 20,
          label: () => t('panel'),
          locale: NS,
        }, Icon)), 'school-district: sidebar entry')
      },
    }
  },
})
