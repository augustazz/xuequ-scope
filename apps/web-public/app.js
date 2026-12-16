import { filterSchools, schoolDistricts, schoolProfile, snapshotQuality } from './core/snapshot.js';

const state = { snapshot: null, level: 'primary', district: '', search: '', communitySearch: '', selectedId: null };
const $ = (id) => document.getElementById(id);
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]));
const qualityNames = { verified: '来源已核验', partial: '部分资料待核验', demo: '演示数据' };
const integratedDistrict = '江北新区（浦口区）';
const districtOptions = ['鼓楼区', '玄武区', '秦淮区', '建邺区', '雨花台区', '栖霞区', integratedDistrict];

function normalizeSchoolName(value) {
  return [...String(value ?? '').toLowerCase().replace(/[\s（）()·\-—]/g, '')];
}

function editDistance(left, right) {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= right.length; column += 1) {
      current[column] = Math.min(
        current[column - 1] + 1,
        previous[column] + 1,
        previous[column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[right.length];
}

function schoolNameMatchDistance(school, query) {
  const term = normalizeSchoolName(query);
  if (!term.length) return 0;
  const names = [school.name, ...(school.aliases ?? [])].map(normalizeSchoolName);
  if (names.some((name) => name.join('').includes(term.join('')))) return 0;
  if (term.length < 3) return Infinity;

  const maxDistance = term.length >= 7 ? 2 : 1;
  let best = Infinity;
  for (const name of names) {
    for (let length = Math.max(1, term.length - maxDistance); length <= term.length + maxDistance; length += 1) {
      for (let start = 0; start + length <= name.length; start += 1) {
        const distance = editDistance(term, name.slice(start, start + length));
        if (distance < best) best = distance;
        if (best === 0) return 0;
      }
    }
  }
  return best <= maxDistance ? best : Infinity;
}

function entityTags(entityType, entityId) {
  const definitions = new Map(state.snapshot.tagCatalog.map((tag) => [tag.id, tag]));
  return state.snapshot.tagValues
    .filter((record) => record.entityType === entityType && record.entityId === entityId)
    .map((record) => ({ ...record, definition: definitions.get(record.tagId) }));
}

function renderTags(records) {
  if (!records.length) return '<p class="empty-note">暂无可核验的标签资料。</p>';
  return `<ul class="tag-records">${records.map((record) => {
    const label = record.definition?.label ?? record.tagId;
    const year = record.yearOrCohort ? ` · ${esc(record.yearOrCohort)}` : '';
    const source = record.sourceUrl
      ? `<a href="${esc(record.sourceUrl)}" target="_blank" rel="noopener noreferrer">查看来源</a>`
      : `<span>${esc(record.source ?? '来源待补')}</span>`;
    return `<li><strong>${esc(label)}</strong><span>${esc(record.value)}${year}</span><small>${source} · ${esc(record.reviewStatus ?? '待核验')}</small></li>`;
  }).join('')}</ul>`;
}

function renderResearch(research) {
  if (!research?.claims?.length) return '<p class="empty-note">该校暂无已核验的特色资料。</p>';
  return `<p class="research-summary">${esc(research.summary)}</p>
    <div class="research-claims">${research.claims.map((claim) => `<article class="research-claim">
      <div class="research-claim-meta"><span>${esc(claim.dimensionLabel ?? claim.dimension)}</span><span>${esc(claim.yearOrCohort ?? '年份待补')}</span><span>${esc(claim.claimType === 'school-self-description' ? '学校公开介绍' : '公开资料核验')}</span></div>
      <h4>${esc(claim.title)}</h4>
      <p>${esc(claim.description)}</p>
      ${claim.tags?.length ? `<ul class="research-tags">${claim.tags.map((tag) => `<li><strong>${esc(tag.label)}</strong><span>${esc(tag.value)}</span></li>`).join('')}</ul>` : ''}
      <div class="research-sources">${(claim.sources ?? []).map((source) => `<a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.publisher)} · ${esc(source.title)}${source.publishedAt ? `（${esc(source.publishedAt)}）` : ''}</a>`).join('')}</div>
    </article>`).join('')}</div>`;
}

function visibleSchools() {
  const schools = filterSchools(state.snapshot, {
    level: state.level,
  });
  const filtered = schools.filter((school) => {
    if (state.district && school.district !== state.district) return false;
    return schoolNameMatchDistance(school, state.search) !== Infinity;
  });
  return state.search
    ? filtered.sort((left, right) => schoolNameMatchDistance(left, state.search) - schoolNameMatchDistance(right, state.search))
    : filtered;
}

function renderDistrictOptions() {
  const existingDistricts = new Set(schoolDistricts(state.snapshot));
  const districts = districtOptions.filter((district) => existingDistricts.has(district));
  if (state.district && !districts.includes(state.district)) state.district = '';
  $('district').innerHTML = ['<option value="">全部区</option>', ...districts
    .map((district) => `<option value="${esc(district)}">${esc(district)}</option>`)].join('');
  $('district').value = state.district;
}

function renderSchools() {
  const schools = visibleSchools();
  if (!schools.some((school) => school.id === state.selectedId)) state.selectedId = schools[0]?.id ?? null;
  $('schoolCount').textContent = `${schools.length} 所`;
  const grouped = new Map();
  for (const school of schools) {
    if (!grouped.has(school.district)) grouped.set(school.district, []);
    grouped.get(school.district).push(school);
  }
  const districtOrder = [...districtOptions, ...schoolDistricts(state.snapshot, state.level).filter((district) => !districtOptions.includes(district))];
  const groups = [...grouped.entries()].sort(([left], [right]) => districtOrder.indexOf(left) - districtOrder.indexOf(right));
  $('schoolList').innerHTML = schools.length
    ? groups.map(([district, districtSchools]) => `<section class="district-group"><header><h3>${esc(district)}</h3><span>${districtSchools.length} 所学校</span></header><div class="district-school-list">${districtSchools.map((school) => {
      const communityCount = schoolProfile(state.snapshot, school.id)?.communities.length ?? 0;
      return `<button class="school-card" data-school-id="${esc(school.id)}" aria-pressed="${school.id === state.selectedId}">
        <span class="school-card-main"><strong>${esc(school.name)}</strong><small>${school.level === 'primary' ? '小学' : '初中'} · ${school.type === 'public' ? '公办' : school.type === 'private' ? '民办' : '性质待核'}</small></span><span class="community-count">关联小区 <b>${communityCount}</b></span>
      </button>`;
    }).join('')}</div></section>`).join('')
    : '<p class="empty-note">没有匹配的学校，试试更换学段、区或搜索词。</p>';
}

function renderCommunity(community) {
  const price = community.price;
  const fields = [
    ['建成年代', community.buildYear ? `${community.buildYear} 年` : null],
    ['容积率', community.plotRatio],
    ['绿化率', community.greenRate],
    ['物业费', community.propertyFee],
    ['车位比', community.parkingRatio],
    ['电梯', community.elevator],
  ].filter(([, value]) => value !== null && value !== undefined && value !== '');
  return `<article class="community-card">
    <div class="community-heading"><h4>${esc(community.name)}</h4><span>${esc(community.district)}</span></div>
    ${community.address ? `<p class="community-address">${esc(community.address)}</p>` : ''}
    <dl class="raw-fields">
      <div><dt>${price?.priceKind === 'listing' ? '挂牌总价中位数' : '成交总价中位数'}</dt><dd>${price ? `${esc(price.medianTotalPriceWan)} 万元` : '暂无数据'}</dd></div>
      <div><dt>${price?.priceKind === 'listing' ? '挂牌单价中位数' : '成交单价中位数'}</dt><dd>${price ? `${esc(price.medianUnitPriceYuan)} 元/㎡` : '暂无数据'}</dd></div>
      <div><dt>价格样本</dt><dd>${price ? `${esc(price.sampleCount ?? 0)} 条 · ${esc(price.month ?? price.capturedAt ?? '')}` : '暂无数据'}</dd></div>
      ${fields.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}
    </dl>
    <div class="tag-section"><h5>小区标签</h5>${renderTags(entityTags('community', community.id))}</div>
  </article>`;
}

function renderDetail() {
  const school = state.snapshot.schools.find((item) => item.id === state.selectedId);
  if (!school) {
    $('detailPanel').innerHTML = '<p class="empty-note">从学校列表选择一所学校查看档案。</p>';
    return;
  }

  const profile = schoolProfile(state.snapshot, school.id);
  const { zone, communities, research } = profile;
  const relatedCommunities = communities.filter((community) =>
    !state.communitySearch || `${community.name} ${community.address ?? ''}`.toLowerCase().includes(state.communitySearch.toLowerCase()));
  const zoneHtml = zone
    ? `<section class="profile-section"><h3>${esc(zone.year)} 年施教区</h3><p class="scope-text">${esc(zone.scopeText)}</p></section>`
    : '<section class="profile-section"><h3>施教区</h3><p class="empty-note">暂无施教区资料。</p></section>';

  $('detailPanel').innerHTML = `<header class="profile-heading">
      <div><p class="eyebrow">${esc(school.district)} · ${school.level === 'primary' ? '小学' : '初中'}</p><h2>${esc(school.name)}</h2></div>
      <span class="school-type">${school.type === 'public' ? '公办' : school.type === 'private' ? '民办' : '性质待核'}</span>
    </header>
    ${school.address ? `<p class="admission-method">地址：${esc(school.address)}</p>` : ''}
    ${school.admissionMethod ? `<p class="admission-method">${esc(school.admissionMethod)}</p>` : ''}
    ${school.sourceUrl ? `<p class="admission-method"><a href="${esc(school.sourceUrl)}" target="_blank" rel="noopener noreferrer">查看官方来源${school.sourcePublishedAt ? `（${esc(school.sourcePublishedAt)}）` : ''}</a></p>` : ''}
    ${zoneHtml}
    <section class="profile-section school-research"><div class="section-heading"><h3>学校特色画像</h3><span>${research ? `更新于 ${esc(research.lastReviewedAt ?? '未知')}` : '研究资料建设中'}</span></div>${renderResearch(research)}</section>
    <section class="profile-section"><div class="section-heading"><h3>关联小区</h3><span>${communities.length} 个</span>
      ${communities.length ? `<input class="community-search" id="communitySearch" type="search" value="${esc(state.communitySearch)}" placeholder="在本校关联小区中搜索" aria-label="在本校关联小区中搜索" />` : ''}</div>
      ${communities.length ? `<div class="community-list" id="communityList">${relatedCommunities.length
        ? relatedCommunities.map(renderCommunity).join('')
        : '<p class="empty-note">没有匹配的小区。</p>'}</div>`
        : '<p class="empty-note">施教区范围暂未关联到可核验的小区档案，以上保留官方范围原文。</p>'}
    </section>`;
}

function render() {
  renderDistrictOptions();
  renderSchools();
  renderDetail();
}

function bindEvents() {
  document.querySelectorAll('[data-level]').forEach((button) => button.addEventListener('click', () => {
    state.level = button.dataset.level;
    state.district = '';
    document.querySelectorAll('[data-level]').forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
    render();
  }));
  $('district').addEventListener('change', (event) => { state.district = event.target.value; render(); });
  $('search').addEventListener('input', (event) => { state.search = event.target.value.trim(); render(); });
  $('schoolList').addEventListener('click', (event) => {
    const button = event.target.closest('[data-school-id]');
    if (!button) return;
    state.selectedId = button.dataset.schoolId;
    state.communitySearch = '';
    renderSchools();
    renderDetail();
  });
  $('detailPanel').addEventListener('input', (event) => {
    if (event.target.id !== 'communitySearch') return;
    state.communitySearch = event.target.value.trim();
    const school = state.snapshot.schools.find((item) => item.id === state.selectedId);
    if (school) {
      const profile = schoolProfile(state.snapshot, school.id);
      const matched = profile.communities.filter((community) =>
        !state.communitySearch || `${community.name} ${community.address ?? ''}`.toLowerCase().includes(state.communitySearch.toLowerCase()));
      const list = $('communityList');
      if (list) list.innerHTML = matched.length ? matched.map(renderCommunity).join('') : '<p class="empty-note">没有匹配的小区。</p>';
    }
  });
}

async function init() {
  const response = await fetch('./data/snapshot.json');
  if (!response.ok) throw new Error(`快照读取失败：${response.status}`);
  state.snapshot = await response.json();
  $('overviewSchools').textContent = state.snapshot.schools.length.toLocaleString('zh-CN');
  $('overviewZones').textContent = state.snapshot.zones.length.toLocaleString('zh-CN');
  $('overviewCommunities').textContent = state.snapshot.communities.length.toLocaleString('zh-CN');
  const quality = snapshotQuality(state.snapshot);
  $('qualityBadge').textContent = qualityNames[quality.status] ?? '资料状态未知';
  $('qualityBadge').dataset.quality = quality.status;
  $('qualityReasons').textContent = quality.reasons.join('；');
  $('qualityReasons').hidden = quality.reasons.length === 0;
  const targetDistricts = state.snapshot.metadata.targetDistricts ?? [];
  const zoneDistricts = new Set(state.snapshot.metadata.districts ?? []);
  if (zoneDistricts.has('江北新区（浦口区）')) {
    zoneDistricts.add('浦口区');
    zoneDistricts.add('江北新区');
  }
  const communityDistricts = new Set(state.snapshot.communities.map((community) => community.district));
  const zoneCovered = targetDistricts.filter((district) => zoneDistricts.has(district));
  const zoneMissing = targetDistricts.filter((district) => !zoneDistricts.has(district));
  const communityCovered = targetDistricts.filter((district) => communityDistricts.has(district));
  const communityMissing = targetDistricts.filter((district) => !communityDistricts.has(district));
  $('coverageSummary').textContent = `施教区资料：${zoneCovered.join('、') || '暂无'}${zoneMissing.length ? `；待补 ${zoneMissing.join('、')}` : ''}。小区挂牌档案：${communityCovered.join('、') || '暂无'}${communityMissing.length ? `；当前缺少 ${communityMissing.join('、')}` : ''}。浦口与江北新区的 2026 招生资料按官方融合发布口径归档。`;
  bindEvents();
  render();
}

init().catch((error) => {
  $('schoolList').innerHTML = `<p class="empty-note">${esc(error.message)}</p>`;
});
