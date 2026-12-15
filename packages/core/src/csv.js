/**
 * CSV 工具：解析/序列化 + CSV → 数据集 转换器。
 * 字段名与 templates/*.csv 对齐，产出与 data/nanjing-2026/*.json 相同结构。
 */

/**
 * 最小 CSV 解析器（支持双引号转义、CRLF、BOM）。
 * 仅用于导入模板，不处理多行字段以外的复杂情况。
 */
export function parseCsv(text) {
  const clean = String(text ?? '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < clean.length; i += 1) {
    const char = clean[i];
    if (quoted) {
      if (char === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && clean[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += char;
  }
  row.push(field);
  if (row.length > 1 || row[0] !== '') rows.push(row);

  if (rows.length === 0) return [];
  const [header, ...body] = rows;
  return body.map((cells) => Object.fromEntries(header.map((key, index) => [key.trim(), (cells[index] ?? '').trim()])));
}

export function toCsv(rows) {
  if (!rows || rows.length === 0) return '';
  const headers = Object.keys(rows[0]);
  const escape = (value) => {
    const text = value == null ? '' : String(value);
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [headers.join(','), ...rows.map((row) => headers.map((key) => escape(row[key])).join(','))].join('\n');
}

export const splitList = (value) => String(value ?? '').split('|').map((item) => item.trim()).filter(Boolean);

export const parseBool = (value) => String(value ?? '').toLowerCase() === 'true' || String(value) === '1';

export const parseNumber = (value) => {
  if (value === '' || value == null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

export function schoolsFromCsv(text) {
  return parseCsv(text).map((row) => {
    const dimensionScores = {};
    for (const key of ['academic', 'faculty', 'brand', 'curriculum', 'pathway', 'cost']) {
      const value = parseNumber(row[key]);
      if (value != null) dimensionScores[key] = value;
    }
    return {
      id: row.id,
      name: row.name,
      aliases: splitList(row.aliases),
      level: row.level,
      type: row.type,
      district: row.district,
      hasAttendanceZone: parseBool(row.hasAttendanceZone),
      admissionMethod: row.admissionMethod,
      foundedYear: parseNumber(row.foundedYear),
      dimensionScores,
      reputationTag: row.reputationTag || undefined,
      source: row.source,
      sourceGrade: row.sourceGrade || 'public',
      verifiedAt: row.verifiedAt || undefined,
    };
  });
}

export function communitiesFromCsv(text) {
  return parseCsv(text).map((row) => ({
    id: row.id,
    name: row.name,
    district: row.district,
    address: row.address,
    buildYear: parseNumber(row.buildYear),
    plotRatio: parseNumber(row.plotRatio),
    greenRate: parseNumber(row.greenRate),
    propertyFee: parseNumber(row.propertyFee),
    parkingRatio: parseNumber(row.parkingRatio),
    elevator: parseBool(row.elevator),
    amenityScore: parseNumber(row.amenityScore),
    source: row.source,
    sourceGrade: row.sourceGrade || 'public',
  }));
}

export function zonesFromCsv(text) {
  return parseCsv(text).map((row, index) => ({
    id: row.id || `zone-${row.schoolId}-${row.year || 'latest'}-${index + 1}`,
    schoolId: row.schoolId,
    year: parseNumber(row.year),
    scopeText: row.scopeText,
    communities: splitList(row.communities),
    source: row.source || null,
    publishedAt: row.publishedAt || null,
    verified: parseBool(row.verified),
    note: row.note || undefined,
  }));
}

export function pricesFromCsv(text) {
  return parseCsv(text).map((row) => ({
    communityId: row.communityId,
    month: row.month,
    medianTotalPriceWan: parseNumber(row.medianTotalPriceWan),
    medianUnitPriceYuan: parseNumber(row.medianUnitPriceYuan),
    sampleCount: parseNumber(row.sampleCount),
    source: row.source,
    sourceGrade: row.sourceGrade || 'public',
    capturedAt: row.capturedAt || undefined,
  }));
}

/** 合并四个 CSV 文本为数据集。 */
export function datasetFromCsv({ schools, communities, zones, prices, metadata }) {
  return {
    metadata: metadata ?? {
      city: '未知',
      year: null,
      status: 'imported',
      disclaimer: '由 CSV 导入，请核对每条记录的来源与年份。',
      generatedAt: new Date().toISOString().slice(0, 10),
    },
    schools: schoolsFromCsv(schools ?? ''),
    zones: zonesFromCsv(zones ?? ''),
    communities: communitiesFromCsv(communities ?? ''),
    prices: pricesFromCsv(prices ?? ''),
  };
}
