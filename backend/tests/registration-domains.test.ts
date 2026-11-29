import { randomBytes, randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prepareAdminFixture } from './admin-fixture.js';

describe('Domain registrasi yang dikelola Superadmin', () => {
  let fixture: Awaited<ReturnType<typeof prepareAdminFixture>>;
  let admin: Awaited<ReturnType<typeof fixture.login>>;
  const sent: { email: string; verificationUrl: string }[] = [];
  const path = '/api/admin/registration/domains';
  beforeAll(async () => {
    fixture = await prepareAdminFixture({ sendRegistration: async mail => { sent.push(mail); } });
    admin = await fixture.login('superadmin@ruangkerja.test');
  }, 30_000);
  afterAll(async () => fixture?.close());

  it('hanya Superadmin dapat membaca pengaturan dan menambah domain', async () => {
    const { app, login } = fixture;
    expect((await app.inject(path)).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: path, payload: { domain: 'other.test' } })).statusCode).toBe(401);
    for (const email of ['doni@ruangkerja.test', 'ceo@ruangkerja.test']) {
      const headers = await login(email);
      expect((await app.inject({ url: path, headers })).statusCode).toBe(403);
      expect((await app.inject({ method: 'POST', url: path, headers, payload: { domain: 'other.test' } })).statusCode).toBe(403);
    }
    expect((await app.inject({ method: 'POST', url: path, headers: { ...admin, origin: 'https://other.example' }, payload: { domain: 'other.test' } })).statusCode).toBe(403);
    expect((await app.inject({ url: path, headers: admin })).json()).toEqual({ domains: ['egiresources.com'] });
  });

  it('validasi, normalisasi, dan konflik bersamaan tidak membuat duplikat', async () => {
    const { app, db } = fixture;
    for (const domain of ['', '@company.com', 'https://company.com', 'company.com/path', '*.company.com', 'company..com', '-company.com', 'company-.com', '127.0.0.1', 'localhost', 'a'.repeat(64) + '.com']) {
      expect((await app.inject({ method: 'POST', url: path, headers: admin, payload: { domain } })).statusCode, domain).toBe(400);
    }
    expect((await app.inject({ method: 'POST', url: path, headers: admin, payload: { domain: 'company.test', created_by: 'someone' } })).statusCode).toBe(400);
    const created = await app.inject({ method: 'POST', url: path, headers: admin, payload: { domain: '  COMPANY.TEST  ' } });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toEqual({ domain: 'company.test' });
    expect((await app.inject({ method: 'POST', url: path, headers: admin, payload: { domain: 'Company.Test' } })).statusCode).toBe(409);
    const outcomes = await Promise.all([1, 2].map(() => app.inject({ method: 'POST', url: path, headers: admin, payload: { domain: 'concurrent.test' } })));
    expect(outcomes.map(response => response.statusCode).sort()).toEqual([201, 409]);
    const actor = (await app.inject({ url: '/api/session', headers: admin })).json().user.id;
    expect((await db.query('SELECT created_by FROM registration_email_domains WHERE domain = $1', ['company.test'])).rows[0].created_by).toBe(actor);
  });

  it('RLS menolak insert langsung dari runtime tanpa otoritas Superadmin', async () => {
    const runtime = new Pool({ connectionString: fixture.config.DATABASE_URL });
    try {
      await expect(runtime.query("INSERT INTO registration_email_domains(domain) VALUES('bypass.test')")).rejects.toMatchObject({ code: '42501' });
      await expect(runtime.query("DELETE FROM registration_email_domains WHERE domain='egiresources.com'")).rejects.toMatchObject({ code: '42501' });
    } finally { await runtime.end(); }
  });

  it('domain baru langsung dipakai registrasi, verifikasi, dan login member tanpa restart', async () => {
    const { app, login, db } = fixture;
    const domain = 'qa-' + randomUUID().slice(0, 12) + '.test';
    const email = 'anggota@' + domain;
    const password = randomBytes(24).toString('base64url');
    const divisionId = (await db.query("SELECT id FROM divisions WHERE name = 'IT'")).rows[0].id;
    const payload = { email, password, divisionId, name: 'Domain QA', originDevice: 'desktop' };
    const headers = { origin: fixture.config.APP_ORIGIN };
    const register = () => app.inject({ method: 'POST', url: '/api/registration', headers, payload });
    expect((await register()).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: path, headers: admin, payload: { domain } })).statusCode).toBe(201);
    expect((await app.inject('/api/registration/divisions')).json().emailDomains).toContain(domain);
    for (const forbidden of ['sub.' + domain, domain + '.evil.test']) {
      expect((await app.inject({ method: 'POST', url: '/api/registration', headers, payload: { ...payload, email: 'anggota@' + forbidden } })).statusCode).toBe(400);
    }
    const registration = await register();
    expect(registration.statusCode, registration.body).toBe(201);
    expect((await db.query('SELECT id FROM "user" WHERE email=$1', [email])).rowCount).toBe(0);
    const cookie = String(registration.headers['set-cookie']).split(';')[0];
    const delivery = await app.inject({ method: 'POST', url: '/api/registration/send-email', headers: { ...headers, cookie }, payload: {} });
    expect(delivery.json().delivery).toBe('sent');
    expect(sent.at(-1)?.email).toBe(email);
    const token = new URLSearchParams(new URL(sent.at(-1)!.verificationUrl).hash.slice(1)).get('token');
    expect((await app.inject({ method: 'POST', url: '/api/registration/verify', headers, payload: { token } })).statusCode).toBe(200);
    const session = await login(email, password);
    expect((await app.inject({ url: '/api/session', headers: session })).json().user).toMatchObject({ email, role: 'member', divisionId });
    expect((await app.inject({ url: path, headers: session })).statusCode).toBe(403);
    expect((await app.inject({ url: path, headers: admin })).json().domains).toContain(domain);
  });
});
