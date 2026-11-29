import { describe, expect, it } from 'vitest';
import { retrieveCeoAnswer } from './index.js';
import { database, interpreter, lookup, mobile, web, noLookup, now } from './retrieval-test-fixture.js';

describe('semantic references across CEO conversation topics', () => {
  it('returns to project A after project B using only a previously grounded entity ID', async () => {
    const { db } = database([mobile, web]);
    const first = await retrieveCeoAnswer({ db, now, transcript: 'Status proyek Aplikasi A Mobile?', interpret: interpreter(lookup()) });
    const second = await retrieveCeoAnswer({ db, now, transcript: 'Sekarang status proyek Aplikasi A Web?', context: first.context,
      interpret: interpreter(lookup({ subject: web.name })) });
    expect(second.context.request?.entity?.id).toBe(web.id);
    expect(second.context.topics?.map(({ entity }) => entity?.id)).toEqual([mobile.id, web.id]);
    const recalled = await retrieveCeoAnswer({ db, now, transcript: 'Kalau proyek pertama yang tadi, siapa PIC-nya?', context: second.context,
      interpret: interpreter(lookup({ target: 'recalled_work', subject: null, selectionId: mobile.id, operation: 'pic' })) });
    expect(recalled).toMatchObject({ kind: 'facts', facts: { intent: 'pic', entity: { id: mobile.id } } });
  });

  it('does not let a model recall an arbitrary, unobserved ID', async () => {
    const { db, calls } = database([mobile, web]);
    const first = await retrieveCeoAnswer({ db, now, transcript: 'Status proyek Aplikasi A Mobile?', interpret: interpreter(lookup()) });
    calls.length = 0;
    const result = await retrieveCeoAnswer({ db, now, transcript: 'Yang kemarin itu siapa PIC-nya?', context: first.context,
      interpret: interpreter(lookup({ target: 'recalled_work', subject: null, selectionId: web.id, operation: 'pic' })) });
    expect(result.kind).toBe('clarify');
    expect(calls.some(({ sql }) => sql.includes('work.status'))).toBe(false);
  });

  it('retains known topics through a clarification without guessing a reference', async () => {
    const { db } = database([mobile, web]);
    const first = await retrieveCeoAnswer({ db, now, transcript: 'Status proyek Aplikasi A Mobile?', interpret: interpreter(lookup()) });
    const second = await retrieveCeoAnswer({ db, now, transcript: 'Status proyek Aplikasi A Web?', context: first.context,
      interpret: interpreter(lookup({ subject: web.name })) });
    const ambiguous = await retrieveCeoAnswer({ db, now, transcript: 'Yang sebelumnya itu bagaimana?', context: second.context,
      interpret: interpreter({ ...noLookup, kind: 'clarify', clarify: 'project_or_task' }) });
    expect(ambiguous.kind).toBe('clarify');
    expect(ambiguous.context.topics).toEqual(second.context.topics);
  });
});

it('only a clean structured end_session decision can request closure', async () => {
  const { db } = database();
  const ended = await retrieveCeoAnswer({ db, now, transcript: 'Sudah cukup, akhiri sesi ini.',
    interpret: interpreter({ ...noLookup, kind: 'end_session' }) });
  expect(ended).toMatchObject({ endSession: true });
  const invalid = await retrieveCeoAnswer({ db, now, transcript: 'Bagaimana proyek itu?',
    interpret: interpreter({ ...noLookup, kind: 'end_session', subject: mobile.name }) });
  expect(invalid).not.toHaveProperty('endSession', true);
});
