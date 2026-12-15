/**
 * 静态站点适配层：只做三件事 —— 取快照、维护页面状态、渲染 DOM。
 * 所有筛选、权重重算、预算过滤、联合分与质量判定都调用 @xuequ-scope/core 的 snapshot.js，
 * 不在本文件里重复实现公式。
 */
import {
  filterSchools,
  housingRowsForSchool,
  schoolDistricts,
  snapshotDefaults,
  snapshotQuality,
} from './core/snapshot.js';

const state = {
  snapshot: null,
  level: 'primary',
  district: '',
  search: '',
  selectedId: null,
  budget: null,
  weights: null,
  alpha: 0.5,
  defaults: null,
};

const $ = (id) => document.getElementById(id);
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]));
const fmt = (value) => (typeof value === 'number' && Number.isFinite(value) ? String(Math.round(value * 10) / 10) : null);
const qualityLabel = { verified: '官方来源 · 非官方排名', partial: '部分真实 · 非官方排名', demo: '演示数据 · 非官方排名' };

function setQuality() {
  const quality = snapshotQuality(state.snapshot);
  const badge = $('qualityBadge');
  badge.textContent = qualityLabel[quality.status];
  badge.dataset.quality = quality.status;
  const reasons = $('qualityReasons');
  reasons.hidden = quality.reasons.length === 0;
  reasons.textContent = quality.reasons.join('；');
}

function renderDistrictOptions() {
  const select = $('district');
  const districts = schoolDistricts(state.snapshot, state.level);
  if (!districts.includes(state.district)) state.district = '';
  select.innerHTML = '<option value="">全部区</option>'
    + districts.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('');
  select.value = state.district;
}

function visibleSchools() {
  return filterSchools(state.snapshot, {
    level: state.level,
    district: state.district || undefined,
    name: state.search || undefined,
  });
}

function renderSchools() {
  const list = visibleSchools();
  if (!list.some((s) => s.id === state.selectedId)) {
    state.selectedId = list[0]?.id ?? null;
  }
  $('schoolCount').textContent = `${list.length} 所`;
  const col = $('schoolCol');
  if (list.length === 0) {
    col.innerHTML = '<div class="empty">没有匹配的学校，试试更换学段、区或搜索词。</div>';
    return;
  }
  col.innerHTML = list.map((school) => {
    const score = fmt(school.score?.total);
    const tags = [
      `<span class="tag">${school.type === 'public' ? '公办' : '民办'}</span>`,
      `<span class="tag">${esc(school.district)}</span>`,
      school.hasAttendanceZone ? '' : '<span class="tag">无施教区</span>',
      score === null ? '<span class="tag">学校评分数据不足</span>' : `<span class="tag">学校分 ${esc(score)}</span>`,
    ].join('');
    return `<button type="button" class="school" data-id="${esc(school.id)}" aria-pressed="${school.id === state.selectedId}">
      <span><span class="name">${esc(school.name)}</span><br><span class="meta">${tags}</span></span>
    </button>`;
  }).join('');
}

function bar(value) {
  const width = typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
  return `<span class="bar" aria-hidden="true"><span style="width:${width}%"></span></span>`;
}

function renderSchoolPanel(school) {
  const dims = Object.entries(school.score?.dims ?? {});
  if (dims.length === 0) return '';
  const coverage = Math.round((school.score?.coverage ?? 0) * 100);
  const items = dims.map(([key, dim]) => {
    const score = fmt(dim.score);
    return `<div class="dim">
      <div class="dimhead"><span>${esc(dim.label)}</span><b>${score === null ? '数据不足' : esc(score)}</b></div>
      ${bar(score === null ? null : Number(score))}
      <span>权重 ${esc(dim.weight)}</span>
    </div>`;
  }).join('');
  return `<details class="schoolpanel">
    <summary>学校评分维度（${dims.length} 项，覆盖率 ${coverage}%）</summary>
    <div class="dims">${items}</div>
    <p class="note">学校评分没有公开依据的维度留空，不构造数字；全部缺失时显示“数据不足”，不参与排名。</p>
  </details>`;
}

function renderDetail() {
  const detail = $('detailCol');
  const school = state.snapshot.schools.find((s) => s.id === state.selectedId);
  if (!school) {
    detail.innerHTML = '<div class="empty">从左侧选择一所学校，查看施教区与候选小区。</div>';
    return;
  }

  const view = housingRowsForSchool(state.snapshot, school.id, {
    weights: state.weights,
    alpha: state.alpha,
    budgetWan: state.budget,
  });

  const head = `<div class="detailhead">
    <h2>${esc(school.name)}</h2>
    <span class="tag">${school.type === 'public' ? '公办' : '民办'}</span>
    <span class="tag">${esc(school.district)}</span>
    ${school.admissionMethod ? `<span class="tag">${esc(school.admissionMethod)}</span>` : ''}
  </div>`;

  if (!school.hasAttendanceZone) {
    detail.innerHTML = `${head}<div class="empty">该校为民办或特殊招生，无施教区，不能按学区房匹配。民办需摇号，买学区房不代表能入学。</div>${renderSchoolPanel(school)}`;
    return;
  }

  const zone = view?.zone;
  const zoneSource = zone?.source
    ? `<a class="tag" href="${esc(zone.source)}" target="_blank" rel="noopener noreferrer">公告来源${zone.publishedAt ? ` · ${esc(zone.publishedAt)}` : ''}</a>`
    : '';
  const scopeText = zone?.scopeText ?? '暂无施教区范围原文';
  const warnings = (view?.warnings ?? []).length > 0
    ? `<p class="warn">${esc(view.warnings.join('；'))}</p>` : '';

  // 缺口：无候选也要能看到范围原文，view 在 block 缺失时 rows 为空但 zone 仍可用
  const zoneHtml = `<div class="zone">
    <div class="zonehead">
      <strong>施教区范围</strong>
      ${zone?.verified ? '<span class="tag">官方文件</span>' : '<span class="tag">未核对</span>'}
      ${zoneSource}
    </div>
    <p class="zonetext">${esc(scopeText)}</p>
  </div>${warnings}`;

  let rowsHtml = '';
  if (view.rows.length === 0) {
    const emptyText = view.allCount > 0
      ? `预算内没有候选（共 ${view.allCount} 个，已隐藏 ${view.hiddenByBudget} 个），试着放宽预算。`
      : '该施教区范围是文字描述（社区/村/道路），暂未与挂牌小区名对应；以上为范围原文，请对照当年区教育局公告。';
    rowsHtml = `<div class="empty">${emptyText}</div>`;
  } else {
    const headRow = `<div class="row head" aria-hidden="true">
      <div>小区</div><div>总价</div><div>单价</div><div>舒适度</div><div>联合分</div><div>总分</div>
    </div>`;
    const body = view.rows.map((row) => {
      const community = row.community;
      const price = row.price;
      const kind = price?.priceKind === 'listing' ? '挂牌价（非成交价）' : '成交价';
      const total = fmt(row.total);
      const joint = fmt(row.joint);
      const comfort = fmt(row.dims?.comfort?.score);
      const breakdown = Object.entries(row.comfortBreakdown ?? {});
      const breakdownHtml = breakdown.length > 0
        ? `<details class="breakdown"><summary>舒适度子项</summary><span>${esc(breakdown
          .map(([, dim]) => `${dim.label} ${dim.raw ?? '—'}（${dim.score ?? '—'}）`).join(' · '))}</span></details>`
        : '';
      const sample = price ? `样本 ${esc(price.sampleCount)}` : '缺价格';
      const conf = `置信度 ${esc({ high: '高', medium: '中', low: '低' }[row.confidence] ?? '低')}`;
      return `<div class="row">
        <div class="cell primary">
          <div class="label">小区</div>
          <strong>${esc(community?.name ?? row.communityId)}</strong>
          <small>${esc(community?.district ?? '')}${community?.buildYear ? ` · ${esc(community.buildYear)} 年建` : ''}</small>
          ${breakdownHtml}
        </div>
        <div class="cell">
          <div class="label">总价</div>
          <span class="num">${price ? `${esc(price.medianTotalPriceWan)} 万` : '—'}</span>
          <small>${kind}</small>
          ${bar(row.dims?.totalPrice?.score)}
        </div>
        <div class="cell">
          <div class="label">单价</div>
          <span class="num">${price ? `${esc(price.medianUnitPriceYuan)} 元/㎡` : '—'}</span>
          ${bar(row.dims?.unitPrice?.score)}
        </div>
        <div class="cell">
          <div class="label">舒适度</div>
          <span class="num">${comfort ?? '数据不足'}</span>
          ${bar(comfort === null ? null : Number(comfort))}
        </div>
        <div class="cell">
          <div class="label">联合分（α=${Math.round(state.alpha * 100)}%）</div>
          <span class="num joint">${joint ?? '—'}</span>
          <small>${fmt(school.score?.total) === null ? '学校评分不足' : ''}</small>
        </div>
        <div class="cell">
          <div class="label">总分</div>
          <span class="num total">${total ?? '—'}</span>
          <small>${conf} · ${sample}</small>
        </div>
      </div>`;
    }).join('');
    rowsHtml = `<div class="rows">${headRow}${body}</div>
      <p class="note">当前权重：总价 ${state.weights.totalPrice} / 单价 ${state.weights.unitPrice} / 舒适度 ${state.weights.comfort}。归一化基准是施教区内筛选前的全部候选，调整预算不会让剩余候选分数跳变。舒适度子项缺公开数据时显示“数据不足”，不参与加权。</p>`;
  }

  detail.innerHTML = `${head}${zoneHtml}${rowsHtml}${renderSchoolPanel(school)}`;
}

function render() {
  renderDistrictOptions();
  renderSchools();
  renderDetail();
  syncControlLabels();
}

function syncControlLabels() {
  $('wTotalVal').textContent = String(state.weights.totalPrice);
  $('wUnitVal').textContent = String(state.weights.unitPrice);
  $('wComfortVal').textContent = String(state.weights.comfort);
  $('alphaVal').textContent = String(Math.round(state.alpha * 100));
  $('wTotal').value = state.weights.totalPrice;
  $('wUnit').value = state.weights.unitPrice;
  $('wComfort').value = state.weights.comfort;
  $('alpha').value = Math.round(state.alpha * 100);
}

function resetControls() {
  state.weights = { ...state.defaults.weights };
  state.alpha = state.defaults.alpha;
  state.budget = null;
  $('budget').value = '';
}

function bindEvents() {
  for (const level of ['primary', 'junior']) {
    $(level === 'primary' ? 'levelPrimary' : 'levelJunior').addEventListener('click', () => {
      state.level = level;
      state.selectedId = null;
      state.district = '';
      $('levelPrimary').setAttribute('aria-pressed', String(level === 'primary'));
      $('levelJunior').setAttribute('aria-pressed', String(level === 'junior'));
      render();
    });
  }
  $('district').addEventListener('change', (e) => { state.district = e.target.value; state.selectedId = null; renderSchools(); renderDetail(); });
  $('search').addEventListener('input', (e) => { state.search = e.target.value.trim(); state.selectedId = null; renderSchools(); renderDetail(); });
  $('schoolCol').addEventListener('click', (e) => {
    const button = e.target.closest('button.school');
    if (!button) return;
    state.selectedId = button.dataset.id;
    renderSchools();
    renderDetail();
  });
  $('budget').addEventListener('input', (e) => {
    const value = Number.parseFloat(e.target.value);
    state.budget = Number.isFinite(value) && value > 0 ? value : null;
    renderDetail();
  });
  for (const [id, key] of [['wTotal', 'totalPrice'], ['wUnit', 'unitPrice'], ['wComfort', 'comfort']]) {
    $(id).addEventListener('input', (e) => {
      state.weights = { ...state.weights, [key]: Number(e.target.value) };
      syncControlLabels();
      renderDetail();
    });
  }
  $('alpha').addEventListener('input', (e) => {
    state.alpha = Number(e.target.value) / 100;
    syncControlLabels();
    renderDetail();
  });
  $('reset').addEventListener('click', () => {
    resetControls();
    syncControlLabels();
    renderDetail();
  });
}

async function load() {
  const res = await fetch('./data/snapshot.json', { cache: 'no-store' });
  if (!res.ok) throw new Error(`快照加载失败：HTTP ${res.status}`);
  state.snapshot = await res.json();
  const defaults = snapshotDefaults(state.snapshot);
  state.defaults = defaults;
  state.weights = { ...defaults.weights };
  state.alpha = defaults.alpha;

  const meta = state.snapshot.metadata ?? {};
  $('title').textContent = `${meta.city ?? ''}学区房决策助手`;
  $('subtitle').innerHTML = `数据来自官方施教区文件与公开挂牌；<strong>不是官方排名</strong>，挂牌价不是成交价。评分权重可调，总分即时变化。`;
  $('note').textContent = `${meta.disclaimer ?? ''} 数据版本：${meta.city ?? ''} ${meta.year ?? ''}，构建于 ${meta.builtAt ?? meta.generatedAt ?? '—'}。`
    + ' 官方施教区文件可能滞后，请以当年区教育局公告为准。';

  setQuality();
  bindEvents();
  render();
}

load().catch((err) => {
  const message = String(err?.message ?? err);
  $('qualityBadge').textContent = '加载失败';
  $('note').textContent = `加载失败：${message}`;
  $('schoolCol').innerHTML = `<div class="empty">无法加载数据快照（${esc(message)}）。</div>`;
});
