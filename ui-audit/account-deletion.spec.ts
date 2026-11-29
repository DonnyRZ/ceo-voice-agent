import { expect, test } from '@playwright/test';
import { capture } from './capture';
import { mockScreen } from './fixture';
import { mutation } from './mutations';
import { audit, user } from './data';

for (const status of ['active','revoked']) test(`admin-account-delete__${status}-confirm-cancel-busy-error-success`,async({page},info)=>{
  const fixture=await mockScreen(page,'superadmin');
  fixture.overrides.set('/api/admin/users/member-1',{...user,status});
  const deletion=await mutation(page,'/api/admin/users/member-1/account');
  await page.goto('/admin/users/member-1');
  await expect(page.getByRole('heading',{name:user.name,exact:true})).toBeVisible();
  await capture(page,info,`admin-account-delete__${status}-ready`);
  const open=()=>page.getByRole('button',{name:'Hapus akun',exact:true}).click();
  await open();
  const dialog=page.getByRole('dialog');
  await expect(dialog.getByText('Email dapat dipakai untuk akun baru tanpa membawa riwayat lama.')).toBeVisible();
  await capture(page,info,`admin-account-delete__${status}-confirm`);
  await dialog.getByRole('button',{name:'Batal',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/admin\/users\/member-1$/);
  await open();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await open();
  deletion.set(0);
  await dialog.getByRole('button',{name:'Hapus akun',exact:true}).click();
  await expect(dialog.getByRole('button',{name:'Memproses',exact:true})).toBeDisabled();
  await expect(dialog.getByRole('button',{name:'Batal',exact:true})).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await capture(page,info,`admin-account-delete__${status}-pending`);
  await deletion.release(503,{message:'Akun belum dapat dihapus. Coba lagi.'});
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText('Akun belum dapat dihapus. Coba lagi.');
  await capture(page,info,`admin-account-delete__${status}-error`);
  deletion.set(200,{id:user.id,deleted:true});
  fixture.overrides.set('/api/admin/users',[]);
  await open();
  await dialog.getByRole('button',{name:'Hapus akun',exact:true}).click();
  await expect(page).toHaveURL(/\/admin\/users$/);
  await expect(page.getByRole('heading',{name:'Daftar Pengguna'})).toBeVisible();
  await capture(page,info,`admin-account-delete__${status}-success`);
});

test('admin-account-delete__long-name-confirmation',async({page},info)=>{
  const fixture=await mockScreen(page,'superadmin');
  fixture.overrides.set('/api/admin/users/member-1',{...user,name:'Penanggung Jawab Operasional Regional dan Pengembangan Sistem Informasi Perusahaan'});
  await page.goto('/admin/users/member-1');
  await page.getByRole('button',{name:'Hapus akun',exact:true}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await capture(page,info,'admin-account-delete__long-name-confirmation');
  await page.getByRole('dialog').getByRole('button',{name:'Batal',exact:true}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

for (const email of [user.email, 'anggota@egiresources.com']) test(`admin-account-delete__audit-retains-deletion-${email}`,async({page},info)=>{
  const fixture=await mockScreen(page,'superadmin');
  fixture.overrides.set('/api/admin/audit/audit-1',{...audit,entity:'access',recordId:user.id,
    before:{email,state:'revoked',deleted_at:null},
    after:{email,state:'revoked',deleted_at:audit.changedAt}});
  await page.goto('/admin/audit/audit-1');
  await expect(page.getByText('Akun dihapus',{exact:true})).toBeVisible();
  await expect(page.getByText('Waktu penghapusan akun',{exact:true})).toHaveCount(2);
  await capture(page,info,'admin-account-delete__audit-deleted');
});
