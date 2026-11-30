import { spokenDay } from './calendar.js';
import type { CeoFacts } from './schema.js';
import { boundedSpeech, excerpt } from './bounded-speech.js';

function text(value: string) { return value.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim(); }

export function spokenWorkUpdates(facts: CeoFacts, name: string) {
  if (facts.intent === 'schedule') return `Tanggal target untuk ${name} belum tercatat. Tanggal kegiatan bukan tanggal target penyelesaian.`;
  const updates = facts.workUpdates ?? [];
  const lines = updates.map((update) => `${spokenDay(update.workDate)}${facts.entity?.kind === 'project' ? `, tugas ${text(update.taskTitle).slice(0, 100)}` : ''}: ${excerpt(update.description)} Dicatat oleh ${text(update.authorName).slice(0, 60)}.`);
  const total = facts.coverage?.updatesTotal ?? updates.length;
  const reason = facts.intent === 'reason'
    ? 'Saya belum dapat memastikan alasannya dari status saja. ' : '';
  const empty = `Belum ada update pekerjaan yang tercatat untuk ${name} dalam cakupan ini; ini tidak berarti tidak ada pekerjaan.`;
  const kind = facts.entity?.kind === 'project' ? 'proyek' : 'tugas';
  const status = facts.status ? ` Status ${kind} ${facts.asOf ? 'pada tanggal acuan' : 'terkini'}: ${facts.status === 'done' ? 'selesai' : facts.status === 'pending' ? 'pending' : 'sedang dikerjakan'}.` : '';
  return updates.length ? boundedSpeech(`${reason}Update pekerjaan untuk ${name}.${status}`, lines, total, 'update') : `${reason}${empty}`;
}
