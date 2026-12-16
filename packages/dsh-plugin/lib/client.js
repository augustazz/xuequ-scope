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
      panel: '学校信息', title: '南京学校信息聚合平台',
      subtitle: '从学校档案查看年度施教区、关联小区和带来源的标签。',
      level: '学段', primary: '小学', junior: '初中', district: '所在区', allDistricts: '全部区',
      search: '搜索学校', schools: '学校档案', schoolCount: '所', public: '公办', private: '民办',
      zone: '施教区', source: '官方来源', communities: '关联小区', communityCount: '个',
      schoolTags: '学校标签', communityTags: '小区标签', noTags: '暂无可核验的标签资料。',
      noCommunities: '施教区暂未关联到可核验的小区档案，保留官方范围原文。',
      noZone: '暂无施教区资料。', noMatch: '没有匹配的学校。', selectHint: '从左侧选择学校查看档案。',
      noData: '暂无资料', listingTotal: '挂牌总价中位数', dealTotal: '成交总价中位数',
      listingUnit: '挂牌单价中位数', dealUnit: '成交单价中位数', samples: '价格样本',
      buildYear: '建成年代', plotRatio: '容积率', greenRate: '绿化率', propertyFee: '物业费', parkingRatio: '车位比',
      qualityVerified: '来源已核验', qualityPartial: '部分资料待核验', qualityDemo: '演示数据',
      noRank: '资料按来源展示，不生成推荐指数或综合分。', loading: '加载中…', loadFailed: '加载失败：{error}',
    }
    const en = {
      panel: 'Schools', title: 'Nanjing School Information Directory',
      subtitle: 'Browse school profiles, annual attendance zones, linked communities, and sourced tags.',
      level: 'Level', primary: 'Primary', junior: 'Junior', district: 'District', allDistricts: 'All districts',
      search: 'Search schools', schools: 'School profiles', schoolCount: 'schools', public: 'Public', private: 'Private',
      zone: 'Attendance zone', source: 'Official source', communities: 'Linked communities', communityCount: 'communities',
      schoolTags: 'School tags', communityTags: 'Community tags', noTags: 'No verifiable tag records yet.',
      noCommunities: 'No verifiable community record is linked yet; the official zone text is retained.',
      noZone: 'No attendance zone record.', noMatch: 'No matching schools.', selectHint: 'Select a school profile.',
      noData: 'No data', listingTotal: 'Median listing total', dealTotal: 'Median transaction total',
      listingUnit: 'Median listing unit price', dealUnit: 'Median transaction unit price', samples: 'Price samples',
      buildYear: 'Year built', plotRatio: 'Plot ratio', greenRate: 'Green coverage', propertyFee: 'Property fee', parkingRatio: 'Parking ratio',
      qualityVerified: 'Sources verified', qualityPartial: 'Some records need review', qualityDemo: 'Demo data',
      noRank: 'Records are shown with their sources; no recommendation score is calculated.', loading: 'Loading…', loadFailed: 'Load failed: {error}',
    }

    const css = `
      .sd-root{padding:24px;color:var(--dsw-alias-label-primary)}.sd-header{margin-bottom:20px}
      .sd-titleline,.sd-filters,.sd-heading,.sd-cardhead{display:flex;align-items:center;justify-content:space-between;gap:12px}
      .sd-title{margin:0;font-size:22px}.sd-sub,.sd-muted{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.7}
      .sd-filters{justify-content:flex-start;flex-wrap:wrap;padding:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px}
      .sd-filters label{display:grid;gap:5px;font-size:11px;color:var(--dsw-alias-label-secondary)}
      .sd-filters input,.sd-filters select{min-width:160px;padding:8px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
      .sd-level{display:flex;gap:6px}.sd-level button,.sd-school{padding:9px 11px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);cursor:pointer}
      .sd-level button[aria-pressed=true],.sd-school[aria-pressed=true]{border-color:var(--dsw-alias-brand-primary)}
      .sd-body{display:grid;grid-template-columns:minmax(230px,.7fr) minmax(0,1.6fr);gap:14px;margin-top:14px}
      .sd-col{min-width:0;padding:14px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px}
      .sd-list{display:grid;gap:7px;max-height:65vh;overflow:auto;margin-top:10px}.sd-school{text-align:left;display:grid;gap:5px}
      .sd-school span,.sd-small{font-size:11px;color:var(--dsw-alias-label-secondary)}.sd-heading{justify-content:flex-start;margin:18px 0 8px}
      .sd-heading h3,.sd-cardhead h4{margin:0;font-size:14px}.sd-card{padding:12px;margin:9px 0;border:1px solid var(--dsw-alias-border-l1);border-radius:10px}
      .sd-cardhead{justify-content:flex-start}.sd-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:7px;margin-top:10px}
      .sd-field{padding:8px;border-radius:8px;background:var(--dsw-alias-bg-layer-1)}.sd-field small{display:block;color:var(--dsw-alias-label-secondary);font-size:10px}.sd-field b{font-size:12px}
      .sd-scope{padding:10px;border-radius:8px;background:var(--dsw-alias-bg-layer-1);font-size:12px;line-height:1.7;white-space:pre-wrap}
      .sd-tags{display:grid;gap:6px;padding:0;list-style:none}.sd-tags li{display:grid;grid-template-columns:1fr 1fr auto;gap:8px;padding:8px;background:var(--dsw-alias-bg-layer-1);border-radius:8px;font-size:11px}
      .sd-tags a{color:var(--dsw-alias-brand-primary)}.sd-status{padding:24px;color:var(--dsw-alias-label-secondary)}
      @media(max-width:850px){.sd-body{grid-template-columns:1fr}.sd-list{max-height:35vh}.sd-tags li{grid-template-columns:1fr}}
    `

    function Icon({ size }) {
      const edge = typeof size === 'number' ? size : 18
      return h('svg', { width: edge, height: edge, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, 'aria-hidden': true },
        h('path', { d: 'M4 20V8l8-5 8 5v12M9 20v-6h6v6M8 9h.01M16 9h.01' }))
    }

    function Page(props) {
      const t = props.t
      const [state, setState] = useState({ status: 'loading', data: null, error: null })
      const [level, setLevel] = useState('primary')
      const [district, setDistrict] = useState('')
      const [search, setSearch] = useState('')
      const [selectedId, setSelectedId] = useState(null)

      useEffect(() => {
        let live = true
        fetch(ROUTE, { credentials: 'same-origin' })
          .then((response) => { if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json() })
          .then((data) => { if (live) setState({ status: 'ready', data, error: null }) })
          .catch((error) => { if (live) setState({ status: 'failed', data: null, error: String(error.message ?? error) }) })
        return () => { live = false }
      }, [])

      const data = state.data
      const districts = useMemo(() => [...new Set((data?.schools ?? []).filter((item) => item.level === level).map((item) => item.district))], [data, level])
      const schools = useMemo(() => (data?.schools ?? []).filter((item) => item.level === level
        && (!district || item.district === district)
        && (!search || `${item.name} ${(item.aliases ?? []).join(' ')}`.toLowerCase().includes(search.toLowerCase()))), [data, level, district, search])
      const school = schools.find((item) => item.id === selectedId) ?? schools[0] ?? null

      if (state.status !== 'ready') return h('div', { className: 'sd-root' }, h('div', { className: 'sd-status' },
        state.status === 'loading' ? t('loading') : t('loadFailed').replace('{error}', state.error ?? '')))

      const zone = school ? data.zones.filter((item) => item.schoolId === school.id).sort((a, b) => Number(b.year) - Number(a.year))[0] : null
      const communityIds = new Set(zone?.communities ?? [])
      const communities = data.communities.filter((item) => communityIds.has(item.id))
      const tagCatalog = new Map((data.tagCatalog ?? []).map((item) => [item.id, item.label]))
      const tagsFor = (type, id) => (data.tagValues ?? []).filter((item) => item.entityType === type && item.entityId === id)
      const quality = data.metadata?.dataQuality?.status ?? 'demo'
      const qualityText = quality === 'verified' ? t('qualityVerified') : quality === 'partial' ? t('qualityPartial') : t('qualityDemo')

      const renderTags = (records) => records.length
        ? h('ul', { className: 'sd-tags' }, records.map((record, index) => h('li', { key: `${record.tagId}-${index}` },
          h('strong', null, tagCatalog.get(record.tagId) ?? record.tagId),
          h('span', null, `${record.value}${record.yearOrCohort ? ` · ${record.yearOrCohort}` : ''}`),
          record.sourceUrl
            ? h('a', { href: record.sourceUrl, target: '_blank', rel: 'noreferrer' }, record.reviewStatus ?? '来源')
            : h('small', null, record.reviewStatus ?? record.source ?? '待核验'))))
        : h('p', { className: 'sd-muted' }, t('noTags'))

      const renderCommunity = (community) => {
        const price = community.price
        const fields = [
          [price?.priceKind === 'listing' ? t('listingTotal') : t('dealTotal'), price?.medianTotalPriceWan == null ? t('noData') : `${price.medianTotalPriceWan} 万元`],
          [price?.priceKind === 'listing' ? t('listingUnit') : t('dealUnit'), price?.medianUnitPriceYuan == null ? t('noData') : `${price.medianUnitPriceYuan} 元/㎡`],
          [t('samples'), price ? `${price.sampleCount ?? 0} · ${price.month ?? price.capturedAt ?? ''}` : t('noData')],
          [t('buildYear'), community.buildYear ?? t('noData')], [t('plotRatio'), community.plotRatio ?? t('noData')],
          [t('greenRate'), community.greenRate ?? t('noData')], [t('propertyFee'), community.propertyFee ?? t('noData')],
          [t('parkingRatio'), community.parkingRatio ?? t('noData')],
        ]
        return h('article', { className: 'sd-card', key: community.id },
          h('div', { className: 'sd-cardhead' }, h('h4', null, community.name), h('span', { className: 'sd-small' }, community.district)),
          h('div', { className: 'sd-fields' }, fields.map(([label, value]) => h('div', { className: 'sd-field', key: label }, h('small', null, label), h('b', null, value)))),
          h('h4', { className: 'sd-heading' }, t('communityTags')),
          renderTags(tagsFor('community', community.id)))
      }

      return h('div', { className: 'sd-root' }, h('style', null, css),
        h('header', { className: 'sd-header' },
          h('div', { className: 'sd-titleline' }, h('h1', { className: 'sd-title' }, t('title')), h('span', { className: 'sd-tag' }, qualityText)),
          h('p', { className: 'sd-sub' }, t('subtitle')),
          h('p', { className: 'sd-sub' }, t('noRank'))),
        h('div', { className: 'sd-filters' },
          h('div', { className: 'sd-level' }, ['primary', 'junior'].map((item) => h('button', {
            key: item, type: 'button', 'aria-pressed': String(level === item),
            onClick: () => { setLevel(item); setDistrict(''); setSelectedId(null) },
          }, t(item)))),
          h('label', null, t('district'), h('select', { value: district, onChange: (event) => { setDistrict(event.target.value); setSelectedId(null) } },
            h('option', { value: '' }, t('allDistricts')), districts.map((item) => h('option', { key: item, value: item }, item)))),
          h('label', null, t('search'), h('input', { value: search, onChange: (event) => { setSearch(event.target.value); setSelectedId(null) } }))),
        h('div', { className: 'sd-body' },
          h('section', { className: 'sd-col' },
            h('div', { className: 'sd-heading' }, h('h3', null, t('schools')), h('span', { className: 'sd-small' }, `${schools.length} ${t('schoolCount')}`)),
            h('div', { className: 'sd-list' }, schools.length ? schools.map((item) => h('button', {
              key: item.id, className: 'sd-school', type: 'button', 'aria-pressed': String(item.id === school?.id), onClick: () => setSelectedId(item.id),
            }, h('strong', null, item.name), h('span', null, `${item.district} · ${item.type === 'public' ? t('public') : t('private')}`))) : h('p', { className: 'sd-muted' }, t('noMatch')))),
          h('section', { className: 'sd-col' }, school ? h(React.Fragment, null,
            h('div', { className: 'sd-heading' }, h('h2', null, school.name), h('span', { className: 'sd-small' }, `${school.district} · ${school.type === 'public' ? t('public') : t('private')}`)),
            h('h3', { className: 'sd-heading' }, t('zone')),
            zone ? h(React.Fragment, null,
              h('p', { className: 'sd-small' }, `${zone.year} · ${zone.verified ? t('source') : t('qualityPartial')} · ${zone.publishedAt ?? ''} · ${zone.source ?? ''}`),
              h('p', { className: 'sd-scope' }, zone.scopeText)) : h('p', { className: 'sd-muted' }, t('noZone')),
            h('h3', { className: 'sd-heading' }, t('schoolTags')),
            renderTags(tagsFor('school', school.id)),
            h('h3', { className: 'sd-heading' }, `${t('communities')} · ${communities.length}`),
            communities.length ? communities.map(renderCommunity) : h('p', { className: 'sd-muted' }, t('noCommunities')),
          ) : h('p', { className: 'sd-status' }, t('selectHint')))))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'school-district: dictionaries')
        const t = ctx.locale.bind(NS)
        ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID, locale: NS }, Page)), 'school-district: page')
        ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: PANEL_ID, order: 20, label: () => t('panel'), locale: NS,
        }, Icon)), 'school-district: sidebar entry')
      },
    }
  },
})
