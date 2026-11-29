import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { devAdminEmail } from '../db/admin-account.js';
import { prepareAdminFixture } from './admin-fixture.js';
import { createDeletionAccount, deleteRequest, type Fixture, type Session } from './account-deletion-fixture.js';

describe('otorisasi, konkurensi, dan capability penghapusan akun',()=>{
  let f:Fixture,admin:Session;
  beforeAll(async()=>{f=await prepareAdminFixture({sendInvitation:async()=>{}});admin=await f.login(devAdminEmail);},45000);
  afterAll(async()=>{await f?.close();});
  test('hanya Superadmin dengan origin, versi, dan target akun yang benar',async()=>{
    const target=await createDeletionAccount(f);
    expect((await deleteRequest(f,target.id)).statusCode).toBe(401);
    for(const role of ['member','ceo']){
      const denied=await createDeletionAccount(f,role);
      expect((await deleteRequest(f,target.id,await f.login(denied.email))).statusCode).toBe(403);
    }
    expect((await deleteRequest(f,target.id,{...admin,origin:'https://other.invalid'})).statusCode).toBe(403);
    expect((await deleteRequest(f,target.id,admin,99)).statusCode).toBe(409);
    for(const payload of [{},{version:-1},{version:1,force:true}]) expect((await f.app.inject({method:'DELETE',url:`/api/admin/users/${target.id}/account`,headers:admin,payload})).statusCode).toBe(400);
    const self=(await f.db.query('SELECT id FROM "user" WHERE email=$1',[devAdminEmail])).rows[0].id;
    expect((await deleteRequest(f,self,admin)).statusCode).toBe(409);
    const invite=await f.app.inject({method:'POST',url:'/api/admin/invitations',headers:admin,payload:{email:`invite-${randomUUID()}@egiresources.com`,role:'member',divisionId:target.divisionId}});
    expect(invite.statusCode).toBe(201);
    expect((await deleteRequest(f,invite.json().id,admin)).statusCode).toBe(409);
    expect((await deleteRequest(f,'missing-id',admin)).statusCode).toBe(404);
    expect((await f.db.query('SELECT deleted_at,state FROM account_access WHERE user_id=$1',[target.id])).rows[0]).toEqual({deleted_at:null,state:'active'});
  });
  test('fungsi privileged tidak tersedia bagi PUBLIC dan menolak role runtime tanpa aktor Superadmin',async()=>{
    const target=await createDeletionAccount(f);
    const url=new URL(process.env.TEST_DATABASE_URL??process.env.DATABASE_URL!);
    url.pathname=new URL(f.config.DATABASE_URL).pathname;
    const runtime=new Pool({connectionString:url.href});
    try{
      expect((await runtime.query('SELECT public.delete_user_account($1,1) AS outcome',[target.id])).rows[0].outcome).toBe('forbidden');
      expect((await f.db.query(`SELECT EXISTS(SELECT FROM pg_proc p,aclexplode(p.proacl) a WHERE p.oid='public.delete_user_account(text,integer)'::regprocedure AND a.grantee=0 AND a.privilege_type='EXECUTE') AS public_access`)).rows[0].public_access).toBe(false);
    }finally{await runtime.end();}
  });
  test('dua penghapusan bersamaan hanya berhasil sekali dan tidak menggandakan penanda nama',async()=>{
    const target=await createDeletionAccount(f);
    const replies=await Promise.all([deleteRequest(f,target.id,admin),deleteRequest(f,target.id,admin)]);
    expect(replies.map(r=>r.statusCode).sort()).toEqual([200,404]);
    expect((await f.db.query('SELECT name FROM members WHERE id=$1',[target.id])).rows[0].name).toBe(target.name+' (Akun dihapus)');
    expect((await f.app.inject({method:'PATCH',url:`/api/admin/users/${target.id}`,headers:admin,payload:{role:'member',divisionId:target.divisionId,version:2}})).statusCode).toBe(404);
  });
  test('perubahan akses yang menang lebih dulu membuat permintaan hapus usang ditolak',async()=>{
    const target=await createDeletionAccount(f);
    const changed=await f.app.inject({method:'PATCH',url:`/api/admin/users/${target.id}`,headers:admin,payload:{role:'ceo',divisionId:null,version:1}});
    expect(changed.statusCode).toBe(200);
    expect((await deleteRequest(f,target.id,admin)).statusCode).toBe(409);
    expect((await deleteRequest(f,target.id,admin,2)).statusCode).toBe(200);
  });
  test('akun Superadmin lain bisa dihapus; akun sendiri tetap terlindungi',async()=>{
    const target=await createDeletionAccount(f,'superadmin');
    const elevated=await f.login(target.email);
    expect((await deleteRequest(f,target.id,elevated)).statusCode).toBe(409);
    expect((await deleteRequest(f,target.id,admin)).statusCode).toBe(200);
    expect((await f.app.inject({url:'/api/admin/dashboard',headers:elevated})).statusCode).toBe(401);
    expect((await f.app.inject({url:'/api/admin/dashboard',headers:admin})).statusCode).toBe(200);
  });
  test('sesi dan kredensial yang terlambat masuk tidak dapat menghidupkan identitas terhapus',async()=>{
    const target=await createDeletionAccount(f);
    expect((await deleteRequest(f,target.id,admin)).statusCode).toBe(200);
    await expect(f.db.query('INSERT INTO session(id,token,"userId","expiresAt") VALUES($1,$2,$3,now()+interval \'1 hour\')',[randomUUID(),randomUUID(),target.id])).rejects.toMatchObject({code:'23514'});
    await expect(f.db.query('INSERT INTO account(id,"accountId","providerId","userId",password) VALUES($1,$2,\'credential\',$2,\'obsolete\')',[randomUUID(),target.id])).rejects.toMatchObject({code:'23514'});
  });
  test('sesi yang dibuat tepat sebelum penghapusan ikut dibersihkan setelah transaksi selesai',async()=>{
    const target=await createDeletionAccount(f);
    const writer=await f.db.connect();
    let deletion:ReturnType<typeof deleteRequest>|undefined;
    try{
      await writer.query('BEGIN');
      await writer.query('INSERT INTO session(id,token,"userId","expiresAt") VALUES($1,$2,$3,now()+interval \'1 hour\')',[randomUUID(),randomUUID(),target.id]);
      deletion=deleteRequest(f,target.id,admin);
      await writer.query('COMMIT');
      expect((await deletion).statusCode).toBe(200);
      expect((await f.db.query('SELECT FROM session WHERE "userId"=$1',[target.id])).rowCount).toBe(0);
    }finally{await writer.query('ROLLBACK');writer.release();}
  });
  test('undangan lama dan tokennya tidak dapat mengaktifkan ulang akun yang dihapus',async()=>{
    const target=await createDeletionAccount(f);
    const token=randomBytes(32).toString('base64url');
    const hash=createHash('sha256').update(token).digest('hex');
    await f.db.query("INSERT INTO invitations(email,role,division_id,token_hash,expires_at) VALUES($1,'member',$2,$3,now()+interval '1 hour')",[target.email,target.divisionId,hash]);
    expect((await deleteRequest(f,target.id,admin)).statusCode).toBe(200);
    expect((await f.db.query('SELECT public.invitation_is_open($1) AS open',[hash])).rows[0].open).toBe(false);
    expect((await f.app.inject({method:'POST',url:'/api/activate',payload:{token,name:target.name,password:'New-'+randomUUID()}})).statusCode).toBe(400);
    const fresh=await f.app.inject({method:'POST',url:'/api/admin/invitations',headers:admin,payload:{email:target.email,role:'member',divisionId:target.divisionId}});
    expect(fresh.statusCode,fresh.body).toBe(201);
  });

  test('dua Superadmin terakhir tidak bisa saling menghapus hingga tidak ada admin aktif',async()=>{
    const a=await createDeletionAccount(f,'superadmin'),b=await createDeletionAccount(f,'superadmin');
    const actorA=await f.login(a.email),actorB=await f.login(b.email);
    await f.db.query("UPDATE account_access SET state='revoked' WHERE role='superadmin' AND user_id NOT IN ($1,$2)",[a.id,b.id]);
    const results=await Promise.all([deleteRequest(f,b.id,actorA),deleteRequest(f,a.id,actorB)]);
    expect(results.map(r=>r.statusCode).sort()).toEqual([200,401]);
    expect((await f.db.query("SELECT count(*)::integer AS remaining FROM account_access WHERE role='superadmin' AND state='active' AND deleted_at IS NULL")).rows[0].remaining).toBe(1);
  });

});
