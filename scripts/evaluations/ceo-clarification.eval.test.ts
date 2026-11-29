import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { retrieveCeoAnswer, type CeoRetrievalContext } from '../../backend/modules/ai/retrieval/index.js';
import { createOpenAiIntentInterpreter } from '../../backend/modules/ai/retrieval/openai-intent.js';
import { database, mobile, web, itDivision, finance, now } from '../../backend/modules/ai/retrieval/retrieval-test-fixture.js';

const directory = 'test-results/voice-clarification';
const prefix = process.env.CLARIFICATION_COHORT ?? 'evaluation';
if (!/^[a-z0-9-]{1,48}$/.test(prefix)) throw new Error('Invalid evaluation cohort.');
it('evaluates fifty independent clarification conversations with real provider decisions', async () => {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const envelope = JSON.parse(await readFile(`${directory}/provider-envelope.json`, 'utf8').catch(() => '{}'));
  const responses = envelope.results ?? {};
  const requests: unknown[] = []; const results: unknown[] = [];
  let active = ''; let pending = false;
  vi.stubGlobal('fetch', async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    const hash = createHash('sha256').update(JSON.stringify(body)).digest('hex');
    const saved = responses[active];
    if (saved) {
      expect(saved.hash).toBe(hash);
      if (saved.error) throw new Error(`Provider failure: ${saved.error.name}`);
      expect(saved.response.usage?.input_tokens).toBeGreaterThan(0);
      return Response.json(saved.response);
    }
    pending = true; requests.push({ id: active, hash, body }); throw new Error('Awaiting provider evaluation');
  });
  const interpret = createOpenAiIntentInterpreter({ apiKey: 'request-capture-only', model: 'gpt-6-luna',
    timeoutMs: 6000, budget: { reserve: () => () => {} }, inputMicrosPerToken: .125, outputMicrosPerToken: .5 });
  const permutations = [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
  const operation = ['Saya ingin tahu progres sebuah proyek.', 'Boleh cek status terkini proyek?', 'Saya perlu update status proyek.'];
  const scope = ['Dari divisi', 'Untuk divisi', 'Divisi'];
  for (let scenario = 0; scenario < 50; scenario++) {
    const division = scenario % 2 ? finance : itDivision;
    const project = scenario % 2 ? { ...web, divisionId: finance.id, divisionName: finance.name } : mobile;
    const { db } = database([project]);
    const information = [operation[scenario % operation.length], `${scope[scenario % scope.length]} ${division.name}.`, `Proyek ${project.name}.`];
    const turns = [...permutations[scenario % 6].map((slot) => ({ slot, text: information[slot] })),
      { slot: 3, text: 'Terakhir diperbarui kapan?' }];
    let context: CeoRetrievalContext | undefined;
    const history: { role: 'user' | 'assistant'; text: string }[] = [];
    const supplied = new Set<number>(); const trace: unknown[] = [];
    let failed: string | undefined;
    for (const [turn, item] of turns.entries()) {
      active = `${prefix}-${scenario}-${turn}`; pending = false; supplied.add(item.slot);
      if (scenario % 10 === 0 && turn < 2) {
        history.push({ role: 'user', text: item.text }, { role: 'assistant', text: 'Silakan lanjutkan detail permintaannya.' });
        trace.push({ turn, text: item.text, kind: 'native_setup_fixture' });
        continue;
      }
      const decisions: unknown[] = [];
      try {
        const result = await retrieveCeoAnswer({ db, now, transcript: item.text, context,
          history: scenario % 5 === 0 && scenario % 10 !== 0 ? [] : history,
          interpret: async (input) => { const value = await interpret(input); decisions.push(value); return value; } });
        trace.push({ turn, text: item.text, decisions, kind: result.kind, reply: result.text, context: result.context });
        if (result.kind === 'clarify') {
          if (supplied.has(1) && result.text === 'Divisi mana yang ingin Anda lihat?') failed = 'repeated_division';
          if (supplied.has(2) && result.text === 'Proyek atau tugas mana yang ingin Anda lihat?') failed = 'repeated_work';
          if (supplied.has(0) && result.text === 'Informasi timesheet apa yang ingin Anda lihat?') failed = 'repeated_operation';
        }
        if (turn >= 2 && (result.kind !== 'facts' || result.facts.entity?.id !== project.id || result.facts.entity?.divisionName !== division.name)) failed = `unresolved_turn_${turn}`;
        if (turn === 3 && result.kind === 'facts' && !result.facts.focusUpdatedAt) failed = 'wrong_followup_operation';
        context = result.context;
        history.push({ role: 'user', text: item.text }, { role: 'assistant', text: result.text });
        if (failed) break;
      } catch (error) {
        if (!pending) failed = error instanceof Error ? error.message : 'unknown_error';
        break;
      }
    }
    results.push({ scenario, status: failed ? 'failed' : trace.length === 4 ? 'passed' : 'pending', failed, trace });
  }
  await writeFile(`${directory}/requests.json`, JSON.stringify(requests));
  await writeFile(`${directory}/request-envelope.json`, JSON.stringify({ requests, previous: responses }));
  await writeFile(`${directory}/${prefix}.json`, JSON.stringify(results, null, 2));
  const passed = results.filter((row: any) => row.status === 'passed').length;
  const failed = results.filter((row: any) => row.status === 'failed').length;
  console.log(JSON.stringify({ prefix, requests: requests.length, passed, failed }));
  vi.unstubAllGlobals();
  expect(failed).toBe(0);
  expect(requests.length, 'Provider evaluation is incomplete; pending requests are not successful conversations.').toBe(0);
  expect(passed).toBe(50);
});
