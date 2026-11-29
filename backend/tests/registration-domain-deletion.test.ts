import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prepareAdminFixture } from './admin-fixture.js';

describe('Hapus domain registrasi', () => {
  let fixture: Awaited<ReturnType<typeof prepareAdminFixture>>;
  let admin: Awaited<ReturnType<typeof fixture.login>>;
  const sent: { email: string; verificationUrl: string }[] = [];
  const base = '/api/admin/registration/domains';
  beforeAll(async () => {
    fixture = await prepareAdminFixture({ sendRegistration: async mail => { sent.push(mail); } });
    admin = await fixture.login('superadmin@ruangkerja.test');
  }, 30_000);
  afterAll(async () => fixture?.close());

  it('menolak pengunjung, anggota, CEO, origin lain, dan domain tidak valid', async () => {
    const { app, login } = fixture;
    const url = base + '/egiresources.com';
    expect((await app.inject({ method: 'DELETE', url })).statusCode).toBe(401);
    for (const email of ['doni@ruangkerja.test', 'ceo@ruangkerja.test']) {
      expect((await app.inject({ method: 'DELETE', url, headers: await login(email) })).statusCode).toBe(403);
    }
    expect((await app.inject({ method: 'DELETE', url, headers: { ...admin, origin: 'https://other.example' } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'DELETE', url: base + '/invalid', headers: admin })).statusCode).toBe(400);
    expect((await app.inject({ url: base, headers: admin })).json().domains).toEqual(['egiresources.com']);
  });

  it('hapus domain terakhir memblokir pendaftaran baru tanpa mengubah akun, sesi, dan pekerjaan', async () => {
    const { app, db, login } = fixture;
    const email = 'tetap-' + randomUUID().slice(0, 12) + '@egiresources.com';
    const password = randomBytes(24).toString('base64url');
    const divisionId = (await db.query("SELECT id FROM divisions WHERE name='IT'")).rows[0].id;
    const payload = { email, password, name: 'Akun Tetap QA', divisionId, originDevice: 'desktop' };
    const origin = { origin: fixture.config.APP_ORIGIN };
    const created = await app.inject({ method: 'POST', url: '/api/registration', headers: origin, payload });
    expect(created.statusCode).toBe(201);
    const cookie = String(created.headers['set-cookie']).split(';')[0];
    await app.inject({ method: 'POST', url: '/api/registration/send-email', headers: { ...origin, cookie }, payload: {} });
    const token = new URLSearchParams(new URL(sent.at(-1)!.verificationUrl).hash.slice(1)).get('token');
    expect((await app.inject({ method: 'POST', url: '/api/registration/verify', headers: origin, payload: { token } })).statusCode).toBe(200);
    const headers = await login(email, password);
    const original = (await app.inject({ url: '/api/session', headers })).json();
    const project = await app.inject({ method: 'POST', url: '/api/projects', headers, payload: { name: 'Pekerjaan tetap' } });
    expect(project.statusCode).toBe(201);
    const work = { date: '2026-11-29', title: 'Tugas tetap tersimpan', description: '', projectId: project.json().id, picId: original.user.id, status: 'done' };
    const task = await app.inject({ method: 'POST', url: '/api/tasks', headers, payload: work });
    expect(task.statusCode, task.body).toBe(201);
    const removed = await app.inject({ method: 'DELETE', url: base + '/egiresources.com', headers: admin });
    expect(removed.statusCode).toBe(204);
    expect((await app.inject('/api/registration/divisions')).json().emailDomains).toEqual([]);
    expect((await app.inject({ url: base, headers: admin })).json().domains).toEqual([]);
    expect((await app.inject({ url: '/api/session', headers })).json()).toEqual(original);
    expect((await app.inject({ url: '/api/tasks/' + task.json().id, headers })).json()).toEqual(task.json());
    await login(email, password);
    const rejected = await app.inject({ method: 'POST', url: '/api/registration', headers: origin, payload: { ...payload, email: 'baru-' + randomUUID().slice(0, 8) + '@egiresources.com' } });
    expect(rejected.statusCode).toBe(400);
    expect(rejected.json().fields.email).toBe('Domain email belum diizinkan.');
    const again = await Promise.all([1, 2].map(() => app.inject({ method: 'DELETE', url: base + '/egiresources.com', headers: admin })));
    expect(again.map(response => response.statusCode)).toEqual([204, 204]);
  });

  it('progres sah sebelum penghapusan tetap dapat dilanjutkan dengan klaim atau kredensial yang cocok', async () => {
    const { app, db } = fixture;
    const domain = 'pending-domain.test';
    expect((await app.inject({ method: 'POST', url: base, headers: admin, payload: { domain } })).statusCode).toBe(201);
    const password = randomBytes(24).toString('base64url');
    const payload = { email: 'lanjut@' + domain, password, name: 'Progres Domain QA', originDevice: 'mobile',
      divisionId: (await db.query("SELECT id FROM divisions WHERE name='IT'")).rows[0].id };
    const headers = { origin: fixture.config.APP_ORIGIN };
    const first = await app.inject({ method: 'POST', url: '/api/registration', headers, payload });
    expect(first.statusCode).toBe(201);
    const cookie = String(first.headers['set-cookie']).split(';')[0];
    expect((await app.inject({ method: 'DELETE', url: base + '/' + domain, headers: admin })).statusCode).toBe(204);
    const own = await app.inject({ method: 'POST', url: '/api/registration', headers: { ...headers, cookie }, payload });
    expect(own.statusCode, own.body).toBe(201);
    const wrong = await app.inject({ method: 'POST', url: '/api/registration', headers, payload: { ...payload, password: randomBytes(24).toString('base64url') } });
    expect(wrong.statusCode).toBe(400);
    const resumed = await app.inject({ method: 'POST', url: '/api/registration', headers, payload });
    expect(resumed.statusCode, resumed.body).toBe(201);
    expect(resumed.json().registration).toMatchObject({ email: payload.email, verified: false, completed: false });
    expect((await db.query('SELECT id FROM "user" WHERE email=$1', [payload.email])).rowCount).toBe(0);
    expect((await app.inject('/api/registration/divisions')).json().emailDomains).toEqual([]);
  });
});
