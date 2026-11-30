import { expect,test } from '@playwright/test';
import { fixtureName } from './data';
import { navLink,signIn } from './session';

test('proyek dikelola di Timesheet; nama/deskripsi bisa diedit tanpa status manual',async({page})=>{
  await signIn(page);await navLink(page,'Timesheet').click();
  await page.getByRole('link',{name:'Tambah proyek',exact:true}).click();
  const name=fixtureName('Proyek E2E');
  await page.getByLabel('Nama proyek',{exact:true}).fill(name);
  await page.getByLabel('Deskripsi (opsional)',{exact:true}).fill('Deskripsi awal proyek.');
  await expect(page.getByRole('combobox')).toHaveCount(0);
  await page.getByRole('button',{name:'Simpan proyek',exact:true}).click();
  await page.getByRole('link',{name:'Edit proyek',exact:true}).click();
  await page.getByLabel('Nama proyek',{exact:true}).fill(name+' Final');
  await page.getByLabel('Deskripsi (opsional)',{exact:true}).fill('Deskripsi diperbarui.');
  await page.getByRole('button',{name:'Simpan perubahan',exact:true}).click();
  await expect(page.getByRole('heading',{name:name+' Final',exact:true})).toBeVisible();
  await navLink(page,'Timesheet').click();
  await page.getByRole('searchbox',{name:'Cari proyek',exact:true}).fill(name+' Final');
  await expect(page.getByText(name+' Final',{exact:true}).filter({visible:true})).toBeVisible();
  await expect(page.getByRole('navigation',{name:'Pagination'})).toHaveText('1/1');
  await page.getByRole('searchbox',{name:'Cari proyek',exact:true}).fill(fixtureName('Tidak ditemukan'));
  await expect(page.getByRole('heading',{name:'Proyek tidak ditemukan',exact:true})).toBeVisible();
  await expect(navLink(page,'Dashboard')).toBeVisible();
  await expect(page.getByRole('navigation',{name:'Navigasi Anggota Divisi'}).getByRole('link',{name:'Proyek',exact:true})).toHaveCount(0);
});
