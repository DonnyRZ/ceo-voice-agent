import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { prepareAdminFixture } from './admin-fixture.js';
export type Fixture = Awaited<ReturnType<typeof prepareAdminFixture>>;
export type Session = Awaited<ReturnType<Fixture['login']>>;
export const cookieOf = (response: { headers: Record<string, unknown> }) => String(response.headers['set-cookie']).split(';')[0];
export async function createDeletionAccount(f: Fixture, role = 'member') {
  const id = randomUUID(), email = `delete-${id}@egiresources.com`, name = 'Pengguna Hapus QA';
  const divisionId = role === 'member' ? (await f.db.query("SELECT id FROM divisions WHERE status='active' LIMIT 1")).rows[0].id : null;
  await f.db.query('INSERT INTO "user" (id,name,email,"emailVerified") VALUES($1,$2,$3,true)', [id,name,email]);
  await f.db.query(`INSERT INTO account(id,"accountId","providerId","userId",password)
    SELECT $1,$2,'credential',$2,a.password FROM account a JOIN "user" u ON u.id=a."userId"
    WHERE a."providerId"='credential' AND u.email='doni@ruangkerja.test'`, [randomUUID(),id]);
  await f.db.query('INSERT INTO account_access(user_id,role,division_id) VALUES($1,$2,$3)',[id,role,divisionId]);
  if(divisionId) await f.db.query('INSERT INTO members(id,division_id,name) VALUES($1,$2,$3)',[id,divisionId,name]);
  return {id,email,name,divisionId,version:1};
}
export function deleteRequest(f: Fixture, id: string, headers?: Session, version = 1) {
  return f.app.inject({method:'DELETE',url:`/api/admin/users/${id}/account`,headers,payload:{version}});
}
export async function registerAgain(f: Fixture, email: string, divisionId: string, mails: string[], password: string) {
  const response=await f.app.inject({method:'POST',url:'/api/registration',payload:{email,name:'Pengguna Hapus QA',divisionId,password,originDevice:'desktop'}});
  expect(response.statusCode,response.body).toBe(201);
  const cookie=cookieOf(response);
  expect((await f.app.inject({method:'POST',url:'/api/registration/send-email',headers:{cookie},payload:{}})).statusCode).toBe(200);
  const token=new URLSearchParams(new URL(mails.at(-1)!).hash.slice(1)).get('token');
  expect((await f.app.inject({method:'POST',url:'/api/registration/verify',headers:{cookie},payload:{token}})).statusCode).toBe(200);
  return {cookie,token};
}
