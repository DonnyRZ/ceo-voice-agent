import { describe, expect, it } from 'vitest';
import { retrieveCeoAnswer } from './index.js';
import { candidateChoices, searchSemantic } from './candidates.js';
import { database, divisions, finance, interpreter, lookup, mobile, noLookup, now, web } from './retrieval-test-fixture.js';

const editing = { ...mobile, kind: 'task' as const, id: 'ea0e00b0-401c-4000-8000-000000000001', name: 'Editing',
  projectId: mobile.id, projectName: mobile.name, picName: 'Rina' };
const otherEditing = { ...editing, id: 'ea0e00b0-401c-4000-8000-000000000002', projectId: web.id, projectName: web.name };

describe('project → task delegation context', () => {
  it('scopes a same-name task to a verified parent project and retains that parent on a PIC follow-up', async () => {
    const { db, calls } = database([mobile, web, editing, otherEditing]);
    const initial = await retrieveCeoAnswer({ db, now, transcript: `Status proyek ${mobile.name}?`, interpret: interpreter(lookup()) });
    const task = await retrieveCeoAnswer({ db, now, transcript: 'Status tugas Editing?', context: initial.context,
      interpret: interpreter(lookup({ subject: 'Editing', workKind: 'task', parentProjectId: mobile.id })) });
    expect(task).toMatchObject({ kind: 'facts', context: { request: { parentProjectId: mobile.id,
      entity: { id: editing.id, projectId: mobile.id } } } });
    calls.length = 0;
    const pic = await retrieveCeoAnswer({ db, now, transcript: 'Siapa PIC-nya?', context: task.context,
      interpret: interpreter(lookup({ subject: null, target: 'previous_work', workKind: null, operation: 'pic' })) });
    expect(pic).toMatchObject({ kind: 'facts', facts: { entity: { id: editing.id }, picName: 'Rina' } });
    expect(calls.find(({ sql }) => sql.includes('WITH selected AS MATERIALIZED'))?.parameters.slice(0, 3))
      .toEqual([divisions[0].id, mobile.id, editing.id]);
  });

  it('shows parent names when a task name is ambiguous without project context', async () => {
    const { db } = database([mobile, web, editing, otherEditing]);
    const result = await retrieveCeoAnswer({ db, now, transcript: 'Status tugas Editing?',
      interpret: interpreter(lookup({ subject: 'Editing', workKind: 'task' })) });
    expect(result.kind).toBe('clarify');
    expect(result.text).toContain(`dalam proyek ${mobile.name}`);
    expect(result.text).toContain(`dalam proyek ${web.name}`);
    expect(result.context.choices).toHaveLength(2);
    const chosen = await retrieveCeoAnswer({ db, now, transcript: `Yang proyek ${web.name}.`, context: result.context,
      interpret: interpreter({ ...noLookup, kind: 'select_candidate', selectionId: otherEditing.id }) });
    expect(chosen).toMatchObject({ kind: 'facts', facts: { entity: { id: otherEditing.id } } });
  });

  it('rejects invented or unverified parent IDs before reading facts', async () => {
    const { db, calls } = database([mobile, web, editing]);
    const result = await retrieveCeoAnswer({ db, now, transcript: 'Status tugas Editing?',
      interpret: interpreter(lookup({ subject: 'Editing', workKind: 'task', parentProjectId: mobile.id })) });
    expect(result.kind).toBe('clarify');
    expect(calls.some(({ sql }) => sql.includes('WITH selected AS MATERIALIZED'))).toBe(false);
  });

  it('resolves an explicitly spoken parent before its child without borrowing a previous parent', async () => {
    const { db } = database([mobile, web, editing, otherEditing]);
    const initial = await retrieveCeoAnswer({ db, now, transcript: `Status proyek ${mobile.name}?`, interpret: interpreter(lookup()) });
    const result = await retrieveCeoAnswer({ db, now, transcript: `Siapa PIC tugas Editing dalam proyek ${web.name}?`, context: initial.context,
      interpret: interpreter(lookup({ subject: 'Editing', workKind: 'task', operation: 'pic', projectSubject: web.name })) });
    expect(result).toMatchObject({ kind: 'facts', context: { request: { parentProjectId: web.id,
      entity: { id: otherEditing.id } } } });
  });

  it('clears the old task and parent when switching to a different named project', async () => {
    const { db } = database([mobile, web, editing, otherEditing]);
    const initial = await retrieveCeoAnswer({ db, now, transcript: 'Status tugas Editing?',
      interpret: interpreter(lookup({ subject: 'Editing', workKind: 'task', projectSubject: mobile.name })) });
    // Parent phrases must actually be spoken, so a model cannot invent them.
    expect(initial.kind).toBe('clarify');
    const first = await retrieveCeoAnswer({ db, now, transcript: `Status tugas Editing dalam proyek ${mobile.name}?`,
      interpret: interpreter(lookup({ subject: 'Editing', workKind: 'task', projectSubject: mobile.name })) });
    const switched = await retrieveCeoAnswer({ db, now, transcript: `Sekarang proyek ${web.name}?`, context: first.context,
      interpret: interpreter(lookup({ subject: web.name })) });
    expect(switched).toMatchObject({ kind: 'facts', context: { request: { entity: { kind: 'project', id: web.id } } } });
    expect(switched.context.request?.parentProjectId).toBeUndefined();
  });

  it('clarifies duplicate parent projects, then resumes the original child lookup after selection', async () => {
    const duplicate = { ...mobile, id: web.id, divisionId: finance.id, divisionName: finance.name };
    const financeEditing = { ...otherEditing, projectName: mobile.name, divisionId: finance.id, divisionName: finance.name };
    const { db } = database([mobile, duplicate, editing, financeEditing]);
    const initial = await retrieveCeoAnswer({ db, now, transcript: `Status tugas Editing dalam proyek ${mobile.name}?`,
      interpret: interpreter(lookup({ subject: 'Editing', workKind: 'task', projectSubject: mobile.name })) });
    expect(initial.kind).toBe('clarify');
    expect(initial.context.pendingChildRequest?.subject).toBe('editing');
    const selected = await retrieveCeoAnswer({ db, now, transcript: 'Yang di Finance.', context: initial.context,
      interpret: interpreter({ ...noLookup, kind: 'select_candidate', selectionId: duplicate.id }) });
    expect(selected).toMatchObject({ kind: 'facts', facts: { entity: { id: financeEditing.id } } });
  });

  it('selects only a previously returned task for a natural proposal follow-up', async () => {
    const { db } = database([mobile, editing]);
    const context = { request: { intent: 'status' as const, latest: false,
      entity: { kind: 'project' as const, id: mobile.id, name: mobile.name }, entityDivisionId: divisions[0].id },
      relatedTasks: [{ ...editing, divisionId: divisions[0].id }] };
    const selected = await retrieveCeoAnswer({ db, now, transcript: 'Iya, siapa yang mengerjakan?', context,
      history: [{ role: 'assistant', text: 'Mau kita bahas Editing?' }],
      interpret: interpreter(lookup({ target: 'related_work', subject: null, workKind: 'task',
        operation: 'pic', selectionId: editing.id })) });
    expect(selected).toMatchObject({ kind: 'facts', facts: { entity: { id: editing.id }, picName: 'Rina' } });
    const invented = await retrieveCeoAnswer({ db, now, transcript: 'Iya, siapa yang mengerjakan?', context,
      interpret: interpreter(lookup({ target: 'related_work', subject: null, workKind: 'task',
        operation: 'pic', selectionId: otherEditing.id })) });
    expect(invented.kind).toBe('clarify');
  });

  it('opens a verified project from a division overview and clears the overview suggestions', async () => {
    const { db } = database([mobile, web]);
    const context = { request: { intent: 'summary' as const, latest: false, division: divisions[0],
      entity: { kind: 'division' as const, id: divisions[0].id, name: divisions[0].name } },
      relatedProjects: [{ ...mobile, kind: 'project' as const }] };
    const answer = await retrieveCeoAnswer({ db, now, transcript: 'Iya, yang pertama itu.', context,
      history: [{ role: 'assistant', text: `Proyek ${mobile.name} memiliki empat tugas.` }],
      interpret: interpreter(lookup({ target: 'related_work', subject: null, selectionId: mobile.id })) });
    expect(answer).toMatchObject({ kind: 'facts', facts: { entity: { kind: 'project', id: mobile.id } } });
    expect(answer.context.request?.entity?.id).toBe(mobile.id);
    expect(answer.context.relatedProjects).toBeUndefined();
  });

  it('rejects project IDs not returned in the current overview', async () => {
    const { db, calls } = database([mobile, web]);
    const context = { request: { intent: 'summary' as const, latest: false, division: divisions[0] },
      relatedProjects: [{ ...mobile, kind: 'project' as const }] };
    const answer = await retrieveCeoAnswer({ db, now, transcript: 'Iya, yang itu.', context,
      interpret: interpreter(lookup({ target: 'related_work', subject: null, selectionId: web.id })) });
    expect(answer.kind).toBe('clarify');
    expect(calls.some(({ sql }) => sql.includes('work.status') || sql.includes('WITH selected AS MATERIALIZED'))).toBe(false);
  });

  it('canonicalizes a valid team-progress decision into a division task summary', async () => {
    const { db, calls } = database([mobile]);
    const answer = await retrieveCeoAnswer({ db, now, transcript: 'Halo, saya mau lihat perkembangan pekerjaan tim IT.',
      interpret: interpreter(lookup({ operation: 'status', target: 'division_or_company', subject: null,
        workKind: null, divisionId: divisions[0].id, divisionExcerpt: 'tim IT' })) });
    expect(answer).toMatchObject({ kind: 'facts', facts: { intent: 'summary',
      entity: { kind: 'division', id: divisions[0].id }, counts: { total: 0 } } });
    expect(calls.find(({ sql }) => sql.includes('WITH selected AS MATERIALIZED'))?.parameters[0]).toBe(divisions[0].id);
    calls.length = 0;
    const invalid = await retrieveCeoAnswer({ db, now, transcript: 'Halo, saya mau lihat perkembangan pekerjaan tim IT.',
      interpret: interpreter(lookup({ operation: 'status', target: 'division_or_company', subject: null,
        workKind: 'project', divisionId: divisions[0].id, divisionExcerpt: 'tim IT' })) });
    expect(invalid.kind).toBe('clarify');
    expect(calls.some(({ sql }) => sql.includes('WITH selected AS MATERIALIZED'))).toBe(false);
  });

  it('keeps parent metadata in lexical/semantic choices and scopes semantic SQL before limiting', async () => {
    const choices = candidateChoices([{ ...editing, source: 'lexical' as const }], []);
    expect(choices[0]).toMatchObject({ projectId: mobile.id, projectName: mobile.name });
    const { db, calls } = database([editing], [{ ...editing, score: 0.8 }]);
    await searchSemantic(db, { intent: 'status', subject: 'edit', entityKind: 'task', parentProjectId: mobile.id, latest: false },
      async () => ({ model: 'test', vector: Array.from({ length: 1536 }, () => 0.1) }), 100);
    const semantic = calls.find(({ sql }) => sql.includes('work_search_embeddings'))!;
    expect(semantic.parameters[4]).toBe(mobile.id);
    expect(semantic.sql).toContain('task.project_id = $5');
  });
});
