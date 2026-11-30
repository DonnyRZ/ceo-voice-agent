import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { devAdminEmail } from '../db/admin-account.js';
import { prepareAdminFixture } from './admin-fixture.js';
import { createDeletionAccount, deleteRequest, registerAgain, type Fixture, type Session } from './account-deletion-fixture.js';

describe('penghapusan akun menjaga pekerjaan dan memisahkan identitas baru',()=>{
  let f:Fixture, admin:Session;
  const mails:string[]=[];
  beforeAll(async()=>{f=await prepareAdminFixture({sendRegistration:async mail=>{mails.push(mail.verificationUrl);}});admin=await f.login(devAdminEmail);},45000);
  afterAll(async()=>{await f?.close();});

  test('hapus akun aktif, batalkan seluruh sesi/kredensial/draft/token, daftar ulang tanpa mengambil PIC lama',async()=>{
    const target=await createDeletionAccount(f);
    const identity=await f.login(target.email);
    const project=await f.app.inject({method:'POST',url:'/api/projects',headers:identity,payload:{name:'Proyek dipertahankan'}});
    expect(project.statusCode).toBe(201);
    const draft={date:'2026-11-29',title:'Pekerjaan selesai tetap selesai',description:'Riwayat penghapusan QA',projectId:project.json().id,picId:target.id,status:'pending'};
    const created=await f.app.inject({method:'POST',url:'/api/tasks',headers:identity,payload:draft});
    expect(created.statusCode).toBe(201);
    const task=created.json();
    expect((await f.app.inject({method:'PATCH',url:`/api/tasks/${task.id}`,headers:identity,payload:{...draft,status:'done',version:task.version}})).statusCode).toBe(200);
    const before=(await f.db.query('SELECT * FROM tasks WHERE id=$1',[task.id])).rows[0];
    const projectBefore=(await f.db.query('SELECT * FROM projects WHERE id=$1',[project.json().id])).rows[0];
    const historyBefore=(await f.db.query("SELECT * FROM audit_log WHERE record_table='tasks' AND record_id=$1 ORDER BY id",[task.id])).rows;
    const claim=randomUUID(), token=randomUUID();
    await f.db.query(`INSERT INTO app_private.member_registrations(email,full_name,division_id,claim_hash,token_hash,credential_hash,legacy_user_id)
      VALUES($1,$2,$3,$4,$5,'retired-test-hash',$6)`,[target.email,target.name,target.divisionId,claim,token,target.id]);
    await f.db.query('INSERT INTO verification(id,identifier,value,"expiresAt") VALUES($1,$2,$3,now()+interval \'1 hour\')',[randomUUID(),'reset-password:deletion-qa',target.id]);
    const parent=(await f.db.query('SELECT id FROM app_private.member_registrations WHERE claim_hash=$1',[claim])).rows[0].id;
    await f.db.query(`INSERT INTO app_private.member_registrations(email,full_name,division_id,claim_hash,recovery_target_id)
      VALUES($1,$2,$3,$4,$5)`,['related-'+target.email,target.name,target.divisionId,randomUUID(),parent]);
    const deleted=await deleteRequest(f,target.id,admin);
    expect(deleted.statusCode,deleted.body).toBe(200);
    expect(deleted.json()).toEqual({id:target.id,deleted:true});
    const deletionAudit=(await f.db.query("SELECT new_row FROM audit_log WHERE record_table='account_access' AND record_id=$1 AND new_row->>'deleted_at' IS NOT NULL",[target.id])).rows;
    expect(deletionAudit).toHaveLength(1);
    expect(deletionAudit[0].new_row.email).toBe(target.email);
    expect((await f.app.inject({url:'/api/session',headers:identity})).statusCode).toBe(401);
    expect((await f.app.inject({method:'POST',url:'/api/auth/sign-in/email',payload:{email:target.email,password:process.env.SEED_PASSWORD}})).statusCode).toBe(401);
    for(const table of ['session','account']) expect((await f.db.query(`SELECT FROM ${table} WHERE "userId"=$1`,[target.id])).rowCount).toBe(0);
    expect((await f.db.query('SELECT FROM verification WHERE value=$1',[target.id])).rowCount).toBe(0);
    expect((await f.db.query('SELECT FROM app_private.member_registrations WHERE email=ANY($1::text[])',[[target.email,'related-'+target.email]])).rowCount).toBe(0);
    expect((await f.app.inject({url:`/api/admin/users/${target.id}`,headers:admin})).statusCode).toBe(404);
    expect((await f.app.inject({url:'/api/admin/users',headers:admin})).json().some((u:{id:string})=>u.id===target.id)).toBe(false);
    expect((await f.db.query('SELECT * FROM tasks WHERE id=$1',[task.id])).rows[0]).toEqual(before);
    expect((await f.db.query('SELECT * FROM projects WHERE id=$1',[project.json().id])).rows[0]).toEqual(projectBefore);
    expect((await f.db.query("SELECT * FROM audit_log WHERE record_table='tasks' AND record_id=$1 ORDER BY id",[task.id])).rows).toEqual(historyBefore);
    const records=(await f.app.inject({url:`/api/admin/tasks?picId=${target.id}`,headers:admin})).json();
    expect(records).toEqual(expect.arrayContaining([expect.objectContaining({id:task.id,picId:target.id,picName:target.name+' (Akun dihapus)',status:'done'})]));
    expect((await deleteRequest(f,target.id,admin)).statusCode).toBe(404);
    const password='Daftar-ulang-'+randomUUID();
    await registerAgain(f,target.email,target.divisionId,mails,password);
    const replacement=(await f.db.query('SELECT id FROM "user" WHERE email=$1',[target.email])).rows[0];
    expect(replacement.id).not.toBe(target.id);
    const fresh=await f.login(target.email,password);
    expect((await f.app.inject({url:`/api/tasks?picId=${replacement.id}`,headers:fresh})).json()).toMatchObject({ items: [], total: 0 });
    expect((await f.app.inject({url:'/api/session',headers:identity})).statusCode).toBe(401);
    expect((await f.db.query('SELECT pic_id,status FROM tasks WHERE id=$1',[task.id])).rows[0]).toEqual({pic_id:target.id,status:'done'});
  },30000);

  test('akun tanpa pekerjaan dan akun dicabut tetap bisa dihapus dan emailnya bebas',async()=>{
    for(const revoked of [false,true]){
      const target=await createDeletionAccount(f);
      if(revoked) expect((await f.app.inject({method:'DELETE',url:`/api/admin/users/${target.id}`,headers:admin,payload:{version:1}})).statusCode).toBe(200);
      expect((await deleteRequest(f,target.id,admin,revoked?2:1)).statusCode).toBe(200);
      expect((await f.db.query('SELECT FROM "user" WHERE email=$1',[target.email])).rowCount).toBe(0);
      expect((await f.db.query('SELECT deleted_at,state FROM account_access WHERE user_id=$1',[target.id])).rows[0]).toMatchObject({deleted_at:expect.any(Date),state:'revoked'});
    }
  });

  test('gagal di tengah transaksi tidak menghapus akses atau kredensial sebagian',async()=>{
    const target=await createDeletionAccount(f);
    const identity=await f.login(target.email);
    await f.db.query(`CREATE FUNCTION public.reject_deletion_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'forced rollback'; END $$;
      CREATE TRIGGER reject_deletion_test BEFORE UPDATE ON members FOR EACH ROW EXECUTE FUNCTION public.reject_deletion_test();`);
    try{expect((await deleteRequest(f,target.id,admin)).statusCode).toBe(500);}
    finally{await f.db.query('DROP TRIGGER reject_deletion_test ON members; DROP FUNCTION public.reject_deletion_test()');}
    expect((await f.app.inject({url:'/api/session',headers:identity})).statusCode).toBe(200);
    expect((await f.db.query('SELECT email FROM "user" WHERE id=$1',[target.id])).rows[0].email).toBe(target.email);
    expect((await f.db.query('SELECT deleted_at,state,version FROM account_access WHERE user_id=$1',[target.id])).rows[0]).toEqual({deleted_at:null,state:'active',version:1});
    expect((await f.db.query('SELECT FROM account WHERE "userId"=$1',[target.id])).rowCount).toBe(1);
  });
});
