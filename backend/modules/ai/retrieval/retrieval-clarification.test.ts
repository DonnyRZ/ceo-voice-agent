import { describe, expect, it } from 'vitest';
import { retrieveCeoAnswer } from './index.js';
import { bindCeoInterpretation } from './bind-interpretation.js';
import { database, interpreter, itDivision, lookup, mobile, web, noLookup, now, interpretationRead } from './retrieval-test-fixture.js';

describe('details supplied across clarification turns', () => {
  it('retains a supplied division and operation before the project is known', async () => {
    const { db } = database();
    const first = await retrieveCeoAnswer({ db, now, transcript: 'Progres pekerjaan di IT bagaimana?',
      interpret: interpreter({ ...noLookup, kind: 'clarify', operation: 'status', divisionId: itDivision.id, clarify: 'project_or_task' }) });
    expect(first.context).toMatchObject({ clarification: { intent: 'status', division: itDivision } });
    const next = await retrieveCeoAnswer({ db, now, context: first.context, transcript: `Proyek ${mobile.name}.`,
      interpret: interpreter(lookup({ divisionId: itDivision.id })) });
    expect(next).toMatchObject({ kind: 'facts', facts: { entity: { id: mobile.id } } });
  });

  it('retains project, division and operation supplied in three separate answers', async () => {
    const { db } = database();
    const project = await retrieveCeoAnswer({ db, now, transcript: `Proyek ${mobile.name}.`,
      interpret: interpreter({ ...noLookup, kind: 'clarify', subject: mobile.name, workKind: 'project', clarify: 'division' }) });
    const division = await retrieveCeoAnswer({ db, now, context: project.context, transcript: 'Divisi IT.',
      interpret: interpreter({ ...noLookup, kind: 'clarify', subject: mobile.name, workKind: 'project', divisionId: itDivision.id, clarify: 'operation' }) });
    const answer = await retrieveCeoAnswer({ db, now, context: division.context, transcript: 'Update status terbaru.',
      interpret: interpreter(lookup({ target: 'previous_work', subject: null, divisionId: itDivision.id })) });
    expect(answer).toMatchObject({ kind: 'facts', facts: { entity: { id: mobile.id }, status: 'on_progress' } });
    expect(answer.context).not.toHaveProperty('clarification');
  });

  it('does not remember fabricated titles or an unspoken division ID from the model', async () => {
    const { db, calls } = database();
    const result = await retrieveCeoAnswer({ db, now, transcript: 'Saya ingin melihat progres.',
      interpret: interpreter({ ...noLookup, kind: 'clarify', operation: 'status', subject: mobile.name,
        divisionId: itDivision.id, clarify: 'project_or_task' }) });
    expect(result.context.clarification?.subject).toBeUndefined();
    expect(result.context.clarification?.division).toBeUndefined();
    expect(calls.every(interpretationRead)).toBe(true);
  });

  it('does not re-ask a known operation when the model emits a contradictory missing-field code', async () => {
    const result = await retrieveCeoAnswer({ db: database().db, now, transcript: 'Saya ingin cek status sebuah proyek.',
      interpret: interpreter({ ...noLookup, kind: 'clarify', operation: 'status', workKind: 'project', clarify: 'operation' }) });
    expect(result.text).toBe('Proyek atau tugas mana yang ingin Anda lihat?');
  });

  it('uses user-provided details collected by the voice model before its first delegation', async () => {
    const result = await retrieveCeoAnswer({ db: database().db, now, transcript: 'Update status terbaru.',
      history: [
        { role: 'user', text: `Saya ingin melihat proyek ${mobile.name}.` },
        { role: 'assistant', text: 'Divisi mana?' }, { role: 'user', text: 'IT.' },
        { role: 'assistant', text: 'Informasi apa yang ingin diperiksa?' },
      ], interpret: interpreter(lookup({ target: 'previous_work', divisionId: itDivision.id })) });
    expect(result).toMatchObject({ kind: 'facts', facts: { entity: { id: mobile.id } } });
  });

  it('does not treat an assistant suggestion as user-confirmed scope or work', async () => {
    const { db, calls } = database();
    const result = await retrieveCeoAnswer({ db, now, transcript: 'Status terbaru.',
      history: [{ role: 'assistant', text: `Apakah proyek ${mobile.name} di IT?` }],
      interpret: interpreter(lookup({ target: 'previous_work', divisionId: itDivision.id })) });
    expect(result.kind).toBe('clarify');
    expect(result.context.clarification?.subject).toBeUndefined();
    expect(result.context.clarification?.division).toBeUndefined();
    expect(calls.every(interpretationRead)).toBe(true);
  });

  it('grounds a historical name even when the model labels it named_work during first delegation', async () => {
    const result = await retrieveCeoAnswer({ db: database().db, now, transcript: 'Divisi IT.',
      history: [{ role: 'user', text: `Status proyek ${mobile.name}?` }],
      interpret: interpreter(lookup({ divisionId: itDivision.id })) });
    expect(result).toMatchObject({ kind: 'facts', facts: { entity: { id: mobile.id } } });
  });

  it('keeps original title evidence so a shorter historical name cannot hide a longer exact title', async () => {
    const short = { ...mobile, id: web.id, name: 'Aplikasi A' };
    const { db, calls } = database([short, mobile]);
    const result = await retrieveCeoAnswer({ db, now, transcript: 'Divisi IT.',
      history: [{ role: 'user', text: `Status proyek ${mobile.name}?` }],
      interpret: interpreter(lookup({ subject: short.name, target: 'previous_work', divisionId: itDivision.id })) });
    expect(result.kind).toBe('clarify');
    expect(calls.some(({ sql }) => sql.includes('work.status'))).toBe(false);
  });

  it('retains a latest-work request while asking for its missing division', async () => {
    const first = await retrieveCeoAnswer({ db: database().db, now, transcript: 'Bagaimana status proyek yang terakhir diperbarui?',
      interpret: interpreter({ ...noLookup, kind: 'clarify', operation: 'status', target: 'latest_work', workKind: 'project', clarify: 'division' }) });
    const bound = bindCeoInterpretation(lookup({ target: 'previous_work', subject: null, divisionId: itDivision.id }), {
      context: first.context, transcript: 'IT.', divisions: [itDivision], today: '2026-11-26',
    });
    expect(bound).toMatchObject({ kind: 'request', request: { latest: true, entityKind: 'project', division: itDivision } });
  });

  it('keeps known scope when a missing catalogue title is replaced during clarification', async () => {
    const prior = { pendingRequest: { intent: 'status' as const, division: itDivision, subject: 'portal lowongan', latest: false } };
    const result = await retrieveCeoAnswer({ db: database().db, now, context: prior, transcript: `Proyek ${mobile.name}.`,
      interpret: interpreter({ ...noLookup, kind: 'clarify', operation: 'status', subject: mobile.name, workKind: 'project',
        divisionId: itDivision.id, clarify: 'division' }) });
    expect(result).toMatchObject({ kind: 'facts', facts: { entity: { id: mobile.id } } });
  });

  it('uses the stored title utterance when a model asks a redundant question after all fields are supplied', async () => {
    const first = await retrieveCeoAnswer({ db: database().db, now, transcript: `Status proyek ${mobile.name}?`,
      interpret: interpreter({ ...noLookup, kind: 'clarify', operation: 'status', subject: `Proyek ${mobile.name}`, workKind: 'project', clarify: 'division' }) });
    const result = await retrieveCeoAnswer({ db: database().db, now, context: first.context, transcript: 'IT.',
      interpret: interpreter({ ...noLookup, kind: 'clarify', operation: 'status', target: 'named_work', subject: `Proyek ${mobile.name}`,
        workKind: 'project', divisionId: itDivision.id, clarify: 'operation' }) });
    expect(result).toMatchObject({ kind: 'facts', facts: { entity: { id: mobile.id } } });
  });

  it('does not invent a period requirement for current progress', async () => {
    const result = await retrieveCeoAnswer({ db: database().db, now, transcript: 'Saya ingin melihat progres sebuah proyek.',
      interpret: interpreter({ ...noLookup, kind: 'clarify', operation: 'status', clarify: 'period', periodExcerpt: null }) });
    expect(result.text).toBe('Proyek atau tugas mana yang ingin Anda lihat?');
  });

  it('accepts a punctuated echo of the original utterance without changing the stored title', async () => {
    const first = await retrieveCeoAnswer({ db: database().db, now, transcript: `Proyek ${mobile.name}.`,
      interpret: interpreter({ ...noLookup, kind: 'clarify', operation: 'status', subject: `Proyek ${mobile.name}`,
        workKind: 'project', clarify: 'division' }) });
    const next = await retrieveCeoAnswer({ db: database().db, now, context: first.context, transcript: 'Divisi IT.',
      interpret: interpreter({ ...noLookup, kind: 'clarify', operation: 'status', target: 'named_work',
        subject: `Proyek ${mobile.name}.`, workKind: 'project', divisionId: itDivision.id, clarify: 'division' }) });
    expect(next).toMatchObject({ kind: 'facts', facts: { entity: { id: mobile.id } } });
  });

  it('retains a genuine unresolved temporal reference while the user supplies the division', async () => {
    const first = await retrieveCeoAnswer({ db: database().db, now, transcript: `Status proyek ${mobile.name} pada periode itu?`,
      interpret: interpreter({ ...noLookup, kind: 'clarify', operation: 'status', subject: mobile.name,
        workKind: 'project', clarify: 'period', periodExcerpt: 'periode itu' }) });
    const next = await retrieveCeoAnswer({ db: database().db, now, context: first.context, transcript: 'IT.',
      interpret: interpreter({ ...noLookup, kind: 'clarify', operation: 'status', divisionId: itDivision.id,
        clarify: 'period', periodExcerpt: 'periode itu' }) });
    expect(next.text).toBe('Tanggal atau periode mana yang ingin Anda lihat?');
    expect(next.context.clarification).toMatchObject({ subject: 'aplikasi a mobile', division: itDivision });
  });
});
