import { describe, expect, it } from 'vitest';
import type { VoiceFacts } from './voice-protocol';
import { readVoiceEvent } from './voice-protocol';
import { voicePeriodLabel, voiceSourcePath } from './voice-source';

const facts: VoiceFacts = { intent: 'summary', tasks: [], history: [] };

describe('voice source presentation scope', () => {
  it('preserves historical cutoff in Jakarta and maps only complete calendar months', () => {
    const path = voiceSourcePath('project', 'source-id', {
      ...facts, asOf: '2026-11-26T20:00:00Z', period: { from: '2024-02-01', to: '2024-02-29' },
    });
    const url = new URL(path, 'http://localhost');
    expect(url.pathname).toBe('/ceo/projects/source-id');
    expect(Object.fromEntries(url.searchParams)).toEqual({ voiceAsOf: '2026-11-27', voiceFrom: '2024-02-01', voiceTo: '2024-02-29', month: '2024-02' });
    expect(voiceSourcePath('task', 'source-id', { ...facts, period: { from: '2024-02-02', to: '2024-02-29' } })).not.toContain('month=');
    expect(voiceSourcePath('division', 'source-id', facts)).toBe('/ceo/divisions/source-id');
  });

  it('distinguishes one-sided date ranges without missing endpoints', () => {
    expect(voicePeriodLabel({ from: '2026-11-01' })).toBe('Sejak 2026-11-01');
    expect(voicePeriodLabel({ to: '2026-11-30' })).toBe('Sampai 2026-11-30');
    expect(voicePeriodLabel(undefined)).toBeNull();
  });

  it('keeps backend status filters when validating a fact event', () => {
    const event = readVoiceEvent({ type: 'result', turnId: 'filtered', generation: 1,
      result: { kind: 'facts', text: 'Ada tujuh tugas selesai.', facts: { ...facts, statusFilter: ['done'], counts: { pending: 0, on_progress: 0, done: 7, total: 7 } } } });
    expect(event?.type === 'result' && event.result.kind === 'facts' && event.result.facts.statusFilter).toEqual(['done']);
  });

  it('retains per-project totals in a division overview independently of sampled tasks', () => {
    const projects = [{ id: 'podcast', name: 'Podcast', divisionId: 'content', divisionName: 'Konten',
      counts: { pending: 1, on_progress: 1, done: 2, total: 4 } }];
    const event = readVoiceEvent({ type: 'result', turnId: 'overview', generation: 1,
      result: { kind: 'facts', text: 'Ringkasan proyek.', facts: { ...facts, projects,
        coverage: { tasksTotal: 104, tasksReturned: 8, projectsTotal: 2, projectsReturned: 1,
          complete: false, countsComplete: true } } } });
    expect(event?.type === 'result' && event.result.kind === 'facts' && event.result.facts.projects).toEqual(projects);
  });

  it.each(['updates', 'reason', 'schedule'] as const)('accepts %s facts without losing hierarchy and update provenance', (intent) => {
    const evidence = [{ kind: 'work_update', id: 'update', projectId: 'podcast', taskId: 'editing', workDate: '2026-11-28' }];
    const workUpdates = [{ id: 'update', taskId: 'editing', taskTitle: 'Editing', projectId: 'podcast', projectName: 'Podcast',
      divisionId: 'content', divisionName: 'Konten', workDate: '2026-11-28', description: 'Revisi subtitle',
      authorName: 'Andi', recordedAt: '2026-11-29T10:00:00Z', kind: 'work', statusAtUpdate: 'done' }];
    const raw = { ...facts, intent, entity: { kind: 'task', id: 'editing', name: 'Editing', projectId: 'podcast', projectName: 'Podcast' },
      status: 'on_progress', picName: 'Rina', workUpdates, missingFields: ['target_date'], evidence,
      coverage: { tasksTotal: 100, tasksReturned: 8, updatesTotal: 200, updatesReturned: 12, complete: false, countsComplete: true },
      observedAt: '2026-11-30T10:00:00Z' };
    const event = readVoiceEvent({ type: 'result', turnId: intent, generation: 1, result: { kind: 'facts', text: 'Catatan terakhir.', facts: raw } });
    expect(event?.type === 'result' && event.result.kind === 'facts' && event.result.facts).toEqual(raw);
  });
});
