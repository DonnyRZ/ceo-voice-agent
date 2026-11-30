import { expect, test } from '@playwright/test';
import { capture } from './capture';
import { mockScreen } from './fixture';
import { mutation } from './mutations';
import { task, project } from './data';

const forms = [
  { id:'project-new', path:'/timesheet/projects/new', endpoint:'/api/projects', field:'Nama proyek', submit:'Simpan proyek', value:project.name, result:project },
  { id:'project-edit', path:'/timesheet/projects/project-1/edit', endpoint:'/api/projects/project-1', field:'Nama proyek', submit:'Simpan perubahan', value:project.name, result:project },
  { id:'task-new', path:'/timesheet/projects/project-1/tasks/new', endpoint:'/api/tasks', field:'Nama tugas', submit:'Simpan tugas', value:task.title, result:task },
  { id:'task-edit', path:'/timesheet/tasks/task-1/edit', endpoint:'/api/tasks/task-1', field:'Nama tugas', submit:'Simpan perubahan', value:task.title, result:task },
  { id:'update-new', path:'/timesheet/tasks/task-1/updates/new', endpoint:'/api/tasks/task-1/updates', field:'Uraian perkembangan', submit:'Simpan update', value:'Review dan revisi video podcast.', result:{} },
];
for (const form of forms) test(`member-${form.id}__form-states`, async ({page}, info) => {
  await mockScreen(page,'member');
  const write=await mutation(page,form.endpoint);
  await page.goto(form.path);
  const submit=()=>page.getByRole('button',{name:form.submit,exact:true}).click();
  await page.getByLabel(form.field,{exact:true}).fill('');
  write.set(400,{message:'Periksa isian.',fields:{[form.id.startsWith('project')?'name':form.id.startsWith('task')?'title':'description']:'Isian wajib dilengkapi.'}});
  await submit();
  await expect(page.getByText('Isian wajib dilengkapi.',{exact:true})).toBeVisible();
  await capture(page,info,`member-${form.id}__validation`);
  await page.getByLabel(form.field,{exact:true}).fill(form.value);
  if(form.id==='task-new') await page.getByLabel('PIC',{exact:true}).selectOption(task.picId);
  write.set(503,{message:'Perubahan belum tersimpan.'});
  await submit();
  await expect(page.getByText('Perubahan belum tersimpan.',{exact:true})).toBeVisible();
  await capture(page,info,`member-${form.id}__save-error`);
  if(form.id.endsWith('edit')) {
    write.set(409,{message:'Data sudah diperbarui pengguna lain.'});
    await submit();
    await expect(page.getByRole('button',{name:'Muat data terbaru'})).toBeVisible();
    await capture(page,info,`member-${form.id}__conflict`);
  }
  write.set(0);
  await submit();
  await expect(page.getByRole('button',{name:'Menyimpan',exact:true})).toBeDisabled();
  await expect(page.locator('button[aria-busy=true] .ui-spinner')).toBeVisible();
  await capture(page,info,`member-${form.id}__saving`);
  await write.release(200,form.result);
  await expect(page.getByRole('heading',{name:form.id.startsWith('project')?'Detail Proyek':'Detail Tugas',exact:true})).toBeVisible();
  await capture(page,info,`member-${form.id}__saved`);
});
