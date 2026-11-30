import { expect,test } from '@playwright/test';
import { navLink,signIn } from './session';
const pages=[{link:'Dashboard',heading:'Dashboard Divisi'},{link:'Timesheet',heading:'Timesheet'},{link:'Akun',heading:'Akun'}] as const;
test('tiga menu utama berfungsi tanpa overflow halaman',async({page})=>{
  await signIn(page);
  for(const {link,heading} of pages){
    await navLink(page,link).click();
    await expect(page.getByRole('heading',{name:heading,exact:true})).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
});
