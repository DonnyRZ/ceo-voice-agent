import { expect, type Page } from '@playwright/test';
import { requireLocalSmtp } from './mailpit';
import { submitLogin } from '../session';

export async function registerDeletionMember(page: Page, email: string, password: string, name: string) {
  requireLocalSmtp();
  await page.goto('/register');
  for(const [label,value] of [['Nama lengkap',name],['Email perusahaan',email],['Kata sandi',password],['Konfirmasi kata sandi',password]])
    await page.getByLabel(label,{exact:true}).fill(value);
  await page.getByLabel('Divisi',{exact:true}).selectOption({label:'IT'});
  await page.getByRole('button',{name:'Simpan dan lanjut',exact:true}).click();
  await expect(page).toHaveURL(/\/register\/check-email$/);
  await page.getByRole('button',{name:'Kirim email verifikasi',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Periksa email Anda',exact:true})).toBeVisible();
  const base=new URL(process.env.E2E_MAILPIT_URL??'http://127.0.0.1:8025');
  if(!['localhost','127.0.0.1','[::1]'].includes(base.hostname))throw Error('Local Mailpit only');
  let id:string|undefined;
  await expect.poll(async()=>{const result=await(await fetch(new URL('/api/v1/search?'+new URLSearchParams({query:'to:'+email}),base))).json();id=result.messages?.[0]?.ID;return !!id;}).toBe(true);
  const message=await(await fetch(new URL('/api/v1/message/'+id,base))).json();
  const link=(message.Text.match(/https?:\/\/[^\s<>]+/g)??[]).map((url:string)=>new URL(url)).find((url:URL)=>url.pathname==='/register/verify');
  if(!link||link.origin!==new URL(page.url()).origin)throw Error('Expected local verification link');
  await page.goto(link.href);
  await page.getByRole('button',{name:'Verifikasi email',exact:true}).click();
  await expect(page.getByRole('heading',{name:/^(Email terverifikasi|Registrasi selesai)$/})).toBeVisible();
  const registration=(await(await page.request.get('/api/registration/status')).json()).registration;
  if(registration.origin_device==='mobile'){
    await page.goto('/register/check-email');
    await page.getByRole('link',{name:'Lanjutkan',exact:true}).click();
    await page.getByRole('radio',{name:/iPhone/}).click();
    await page.getByRole('button',{name:'Lanjutkan',exact:true}).click();
    await page.getByRole('button',{name:'Lanjutkan',exact:true}).click();
    await page.getByRole('button',{name:'Sudah ditambahkan',exact:true}).click();
    await page.getByRole('button',{name:'Selesai',exact:true}).click();
    await expect(page.getByRole('heading',{name:'Panduan selesai',exact:true})).toBeVisible();
  }
  await page.goto('/login');
  await submitLogin(page,email,password);
  await expect(page.getByRole('heading',{name:'Dashboard Divisi',exact:true})).toBeVisible();
  return {link:link.href,user:(await(await page.request.get('/api/session')).json()).user};
}
