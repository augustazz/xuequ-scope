import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { filterSchools, schoolDistricts, schoolProfile, snapshotQuality } from '../src/snapshot.js';

const dataDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../data/nanjing-2026');
const snapshot = JSON.parse(fs.readFileSync(path.join(dataDir, 'snapshot.json'), 'utf8'));

test('filterSchools: 按学段、区、性质和名称筛选', () => {
  const primary = filterSchools(snapshot, { level: 'primary' });
  assert.ok(primary.length > 0);
  assert.ok(primary.every((school) => school.level === 'primary'));

  const district = primary[0].district;
  const inDistrict = filterSchools(snapshot, { level: 'primary', district });
  assert.ok(inDistrict.length > 0);
  assert.ok(inDistrict.every((school) => school.district === district));

  const byName = filterSchools(snapshot, { name: primary[0].name.slice(0, 4) });
  assert.ok(byName.some((school) => school.id === primary[0].id));
  assert.equal(filterSchools(snapshot, { type: 'private' }).length, snapshot.schools.filter((school) => school.type === 'private').length);
});

test('schoolDistricts: 按学段去重并保持快照顺序', () => {
  for (const level of ['primary', 'junior']) {
    const districts = schoolDistricts(snapshot, level);
    assert.equal(new Set(districts).size, districts.length);
    assert.ok(districts.every((district) => snapshot.schools.some((school) => school.level === level && school.district === district)));
  }
});

test('schoolProfile: 返回施教区、关联小区及带词典定义的标签', () => {
  const zone = snapshot.zones.find((item) => item.communities.length > 0);
  assert.ok(zone);
  const profile = schoolProfile(snapshot, zone.schoolId);

  assert.equal(profile.school.id, zone.schoolId);
  assert.equal(profile.zone.id, zone.id);
  assert.deepEqual(profile.communities.map((community) => community.id), zone.communities);
  assert.ok(profile.tags.every((tag) => tag.definition));
  assert.equal(schoolProfile(snapshot, 'missing-school'), null);
});

test('snapshotQuality: 使用快照质量状态，缺省时按 demo 处理', () => {
  assert.equal(snapshotQuality(snapshot).status, snapshot.metadata.dataQuality.status);
  assert.equal(snapshotQuality({}).status, 'demo');
  assert.deepEqual(snapshotQuality({ metadata: { dataQuality: { status: 'partial', reasons: ['x'] } } }).reasons, ['x']);
});
