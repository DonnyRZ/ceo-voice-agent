import { expect, test } from '@playwright/test';
import { mockScreen } from './fixture';
import { capture } from './capture';
import { paged } from './data';

for(const kind of ['project','task'] as const) test(`member-${kind}__filtered-no-results`, async ({page}, info)=>{
  await mockScreen(page,'member');
  await page.route(url=>url.pathname===(kind==='project'?'/api/projects':'/api/tasks') && url.searchParams.has('search'),route=>route.fulfill({json:paged([])}));
  await page.goto(kind==='project'?'/timesheet':'/timesheet/projects/project-1');
  await page.getByRole('searchbox',{name:kind==='project'?'Cari proyek':'Cari tugas',exact:true}).fill('Tidak Ada');
  await expect(page.getByRole('heading',{name:kind==='project'?'Proyek tidak ditemukan':'Tugas tidak ditemukan',exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:/Tambah .* pertama/})).toHaveCount(0);
  await capture(page,info,`member-${kind}__filtered-empty`);
  await page.getByRole('searchbox').fill('');
  await expect(page.getByRole('heading',{name:/tidak ditemukan/})).toHaveCount(0);
});
