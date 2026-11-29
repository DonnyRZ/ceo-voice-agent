import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prepareAdminFixture } from './admin-fixture.js';

describe('Perubahan nama akun', () => {
  let fixture: Awaited<ReturnType<typeof prepareAdminFixture>>;
  beforeAll(async () => { fixture = await prepareAdminFixture(); }, 30_000);
  afterAll(async () => fixture?.close());
  const path = '/api/account/profile';

  it('membatasi profil sendiri, isian, origin, dan peran', async () => {
    const { app, login } = fixture;
    expect((await app.inject({ method: 'PATCH', url: path, payload: { name: 'Baru' } })).statusCode).toBe(401);
    const headers = await login('doni@ruangkerja.test');
    for (const payload of [{ name: '' }, { name: '  ' }, { name: 'x'.repeat(121) },
      { name: 'Baru', email: 'other@example.test' }, { name: 'Baru', divisionId: null },
      { name: 'Baru', role: 'superadmin' }, { name: 'Baru', userId: 'another' }]) {
      expect((await app.inject({ method: 'PATCH', url: path, headers, payload })).statusCode).toBe(400);
    }
    expect((await app.inject({ method: 'PATCH', url: path,
      headers: { ...headers, origin: 'https://other.example' }, payload: { name: 'Baru' } })).statusCode).toBe(403);
    const admin = await login('superadmin@ruangkerja.test');
    expect((await app.inject({ method: 'PATCH', url: path, headers: admin, payload: { name: 'Baru' } })).statusCode).toBe(403);
  });

  it('menyimpan nama, identitas dan pekerjaan tetap, audit tercatat, admin lama tidak menimpa', async () => {
    const { app, login, db } = fixture;
    const headers = await login('doni@ruangkerja.test');
    const original = (await app.inject({ url: '/api/session', headers })).json().user;
    const admin = await login('superadmin@ruangkerja.test');
    const adminPath = '/api/admin/users/' + original.id;
    const before = (await app.inject({ url: adminPath, headers: admin })).json();
    const work = await db.query('SELECT id, status, version, pic_id FROM tasks WHERE pic_id = $1 ORDER BY id', [original.id]);
    const changed = await app.inject({ method: 'PATCH', url: path, headers, payload: { name: '  Doni Nama Baru  ' } });
    expect(changed.statusCode, changed.body).toBe(200);
    expect(changed.json().user).toEqual({ ...original, name: 'Doni Nama Baru' });
    expect((await app.inject({ url: '/api/session', headers })).json().user.name).toBe('Doni Nama Baru');
    const member = await db.query('SELECT name FROM members WHERE id = $1 AND division_id = $2', [original.id, original.divisionId]);
    expect(member.rows[0].name).toBe('Doni Nama Baru');
    expect((await db.query('SELECT id, status, version, pic_id FROM tasks WHERE pic_id = $1 ORDER BY id', [original.id])).rows).toEqual(work.rows);
    const after = (await app.inject({ url: adminPath, headers: admin })).json();
    expect(after).toMatchObject({ ...before, name: 'Doni Nama Baru', version: before.version + 1, updatedAt: expect.any(String) });
    const audit = await db.query("SELECT actor_id, new_row FROM audit_log WHERE record_id = $1 AND new_row ->> 'name' = $2", [original.id, 'Doni Nama Baru']);
    expect(audit.rows).toEqual(expect.arrayContaining([expect.objectContaining({ actor_id: original.id })]));
    const stale = await app.inject({ method: 'PATCH', url: adminPath, headers: admin,
      payload: { name: 'Menimpa', role: before.role, divisionId: before.divisionId, version: before.version } });
    expect(stale.statusCode).toBe(409);
    await app.inject({ method: 'PATCH', url: path, headers, payload: { name: 'Doni Nama Baru' } });
    expect((await app.inject({ url: adminPath, headers: admin })).json().version).toBe(after.version);
  });

  it('Superadmin dapat menyimpan nama tanpa mengubah divisi, peran, sesi, atau pekerjaan', async () => {
    const { app, login } = fixture;
    const headers = await login('doni@ruangkerja.test');
    const original = (await app.inject({ url: '/api/session', headers })).json().user;
    const admin = await login('superadmin@ruangkerja.test');
    const url = '/api/admin/users/' + original.id;
    const base = (await app.inject({ url, headers: admin })).json();
    const updated = await app.inject({ method: 'PATCH', url, headers: admin,
      payload: { name: 'Doni Oleh Admin', role: base.role, divisionId: base.divisionId, version: base.version } });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({ id: original.id, name: 'Doni Oleh Admin', role: original.role, divisionId: original.divisionId, email: original.email });
    expect((await app.inject({ url: '/api/session', headers })).json().user.name).toBe('Doni Oleh Admin');
    expect((await app.inject({ method: 'PATCH', url, headers,
      payload: { name: 'Tidak boleh', role: base.role, divisionId: base.divisionId, version: updated.json().version } })).statusCode).toBe(403);
  });

  it('akun dicabut tidak dapat mengubah nama dengan sesi lama', async () => {
    const { app, login, db } = fixture;
    const headers = await login('hakim@ruangkerja.test');
    const { user } = (await app.inject({ url: '/api/session', headers })).json();
    await db.query("UPDATE account_access SET state = 'revoked' WHERE user_id = $1", [user.id]);
    expect((await app.inject({ method: 'PATCH', url: path, headers, payload: { name: 'Ditolak' } })).statusCode).toBe(401);
    expect((await db.query('SELECT name FROM "user" WHERE id = $1', [user.id])).rows[0].name).toBe(user.name);
  });
});
