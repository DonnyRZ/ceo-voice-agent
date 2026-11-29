import { describe, expect, it } from 'vitest';
import { retrieveCeoAnswer } from './index.js';
import { database, interpreter, interpretationRead, lookup, mobile, noLookup, now } from './retrieval-test-fixture.js';

describe('CEO spoken greeting', () => {
  it.each(['Halo, halo', 'Apakah suara saya terdengar?'])('answers %s without reading or inventing timesheet facts', async (transcript) => {
    const { db, calls } = database();
    const interpret = interpreter({ ...noLookup, kind: 'clarify', clarify: 'greeting' });
    const result = await retrieveCeoAnswer({ db, interpret, now, transcript });
    expect(interpret).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ kind: 'clarify', text: expect.stringContaining('suara Anda sudah diterima') });
    expect(result.facts).toBeUndefined();
    expect(calls.every(interpretationRead)).toBe(true);
  });

  it('preserves pending choices across a greeting, then accepts the selected work', async () => {
    const { db } = database([mobile, { ...mobile, id: 'ea0e00b0-301c-4000-8000-000000000002', name: 'Aplikasi A Web' }]);
    const interpret = interpreter(lookup({ subject: 'Aplikasi A' }));
    const pending = await retrieveCeoAnswer({ db, interpret, now, transcript: 'Status Aplikasi A?' });
    expect(pending.context.choices).toHaveLength(2);
    interpret.mockResolvedValue({ ...noLookup, kind: 'clarify', clarify: 'greeting' });
    const greeting = await retrieveCeoAnswer({ db, interpret, now, transcript: 'Halo?', context: pending.context });
    expect(greeting.context).toEqual(pending.context);
    interpret.mockResolvedValue({ ...noLookup, kind: 'select_candidate', selectionId: mobile.id });
    const selected = await retrieveCeoAnswer({ db, interpret, now, transcript: 'Aplikasi A Mobile', context: greeting.context });
    expect(selected).toMatchObject({ kind: 'facts', facts: { entity: { id: mobile.id } } });
  });

  it('still resolves a timesheet request introduced by a greeting', async () => {
    const { db } = database();
    const result = await retrieveCeoAnswer({ db, interpret: interpreter(lookup()), now,
      transcript: `Halo, bagaimana status proyek ${mobile.name}?` });
    expect(result).toMatchObject({ kind: 'facts', facts: { entity: { id: mobile.id } } });
  });
});
