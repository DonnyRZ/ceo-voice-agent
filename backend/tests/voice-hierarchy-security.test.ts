import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { devCeoEmail } from '../db/admin-account.js';
import { finance, firstTaskId, it as itDivision } from '../db/seed-data.js';
import { authorizeVoice, retrievalDatabase } from '../modules/ai/voice/runtime-database.js';
import type { VoiceOwner } from '../modules/ai/voice/types.js';
import { prepareAdminFixture } from './admin-fixture.js';

describe('delegasi hierarki memakai database baca-saja dan identitas sesi aktual', () => {
  let fixture: Awaited<ReturnType<typeof prepareAdminFixture>>;
  let runtime: Pool;
  let owner: VoiceOwner;
  let member: VoiceOwner;

  async function signedInOwner(email: string) {
    await fixture.login(email);
    const { rows: [value] } = await fixture.db.query<VoiceOwner>(`
      SELECT profile.id AS "userId", login.id AS "sessionKey"
      FROM "user" profile JOIN session login ON login."userId" = profile.id
      WHERE profile.email = $1 ORDER BY login."createdAt" DESC LIMIT 1`, [email]);
    expect(value).toBeTruthy();
    return value;
  }

  beforeAll(async () => {
    fixture = await prepareAdminFixture();
    runtime = new Pool({ connectionString: fixture.config.DATABASE_URL, connectionTimeoutMillis: 5_000 });
    owner = await signedInOwner(devCeoEmail);
    member = await signedInOwner('doni@ruangkerja.test');
  }, 30_000);

  afterAll(async () => {
    await runtime?.end();
    await fixture?.close();
  }, 15_000);

  it('CEO dapat membaca tugas seluruh divisi yang diizinkan tanpa mengubah data', async () => {
    const db = retrievalDatabase(runtime, owner, new AbortController().signal);
    const { rows } = await db.query<{ divisionId: string }>(`
      SELECT DISTINCT division_id::text AS "divisionId" FROM public.tasks ORDER BY "divisionId"`);
    expect(rows.map(({ divisionId }) => divisionId)).toEqual([itDivision, finance].sort());
    await expect(db.query('UPDATE public.tasks SET description = description WHERE id = $1', [firstTaskId]))
      .rejects.toMatchObject({ code: '25006' });
    // A rejected statement rolls back cleanly instead of poisoning the next delegated read.
    expect((await db.query('SELECT id FROM public.tasks WHERE id = $1', [firstTaskId])).rows).toHaveLength(1);
  });

  it('menolak anggota, pasangan sesi milik pengguna lain, dan sesi yang sudah berakhir', async () => {
    const invalidOwners = [member, { ...owner, sessionKey: member.sessionKey }, { ...owner, sessionKey: 'missing-session' }];
    for (const invalid of invalidOwners) {
      expect(await authorizeVoice(runtime, invalid)).toBe(false);
      await expect(retrievalDatabase(runtime, invalid, new AbortController().signal).query('SELECT id FROM public.tasks'))
        .rejects.toThrow('Akses CEO berakhir.');
    }
    expect(await authorizeVoice(runtime, owner)).toBe(true);
  });

  it('membaca ulang pencabutan akses pada delegasi berikutnya', async () => {
    const db = retrievalDatabase(runtime, owner, new AbortController().signal);
    expect((await db.query('SELECT id FROM public.tasks')).rows.length).toBeGreaterThan(0);
    try {
      await fixture.db.query("UPDATE public.account_access SET state = 'revoked' WHERE user_id = $1", [owner.userId]);
      expect(await authorizeVoice(runtime, owner)).toBe(false);
      await expect(db.query('SELECT id FROM public.tasks')).rejects.toThrow('Akses CEO berakhir.');
    } finally {
      await fixture.db.query("UPDATE public.account_access SET state = 'active' WHERE user_id = $1", [owner.userId]);
    }
  });

  it('satu hasil delegasi konsisten saat data berubah, delegasi berikutnya membaca versi terbaru', async () => {
    const db = retrievalDatabase(runtime, owner, new AbortController().signal);
    const read = (scope: Pick<typeof db, 'query'>) => scope.query<{ description: string }>(
      'SELECT description FROM public.tasks WHERE id = $1', [firstTaskId]);
    const { rows: [original] } = await read(db);
    const changed = `${original.description} [perubahan serentak]`;
    try {
      await db.withSnapshot!(async (snapshot) => {
        const { rows: [before] } = await read(snapshot);
        await fixture.db.query('UPDATE public.tasks SET description = $2 WHERE id = $1', [firstTaskId, changed]);
        const { rows: [after] } = await read(snapshot);
        expect(after.description).toBe(before.description);
      });
      expect((await read(db)).rows[0].description).toBe(changed);
    } finally {
      await fixture.db.query('UPDATE public.tasks SET description = $2 WHERE id = $1', [firstTaskId, original.description]);
    }
  });

  it('membatalkan pembacaan lanjutan pada giliran yang sudah dibatalkan', async () => {
    const controller = new AbortController();
    const db = retrievalDatabase(runtime, owner, controller.signal);
    await expect(db.withSnapshot!(async (snapshot) => {
      expect((await snapshot.query('SELECT id FROM public.tasks')).rows.length).toBeGreaterThan(0);
      controller.abort(new Error('Giliran dikoreksi CEO.'));
      return snapshot.query('SELECT id FROM public.tasks');
    })).rejects.toThrow('Giliran dikoreksi CEO.');
    await expect(db.query('SELECT id FROM public.tasks')).rejects.toThrow('Giliran dikoreksi CEO.');
  });

  it('membatasi waktu kueri database tanpa meninggalkan transaksi gagal', async () => {
    const db = retrievalDatabase(runtime, owner, new AbortController().signal);
    await expect(db.query('SELECT pg_sleep(1)')).rejects.toMatchObject({ code: '57014' });
    expect((await db.query('SELECT id FROM public.tasks WHERE id = $1', [firstTaskId])).rows).toHaveLength(1);
  });
});
