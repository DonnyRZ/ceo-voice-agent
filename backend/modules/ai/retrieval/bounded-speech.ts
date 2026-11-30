// Commentary is a short speech envelope. Keep complete factual rows rather than
// replacing an oversized answer with a generic message or cutting a fact in half.
export function boundedSpeech(header: string, rows: string[], total: number, noun: string) {
  const selected: string[] = [];
  for (const row of rows) {
    if ([header, ...selected, row].join(' ').length > 760) break;
    selected.push(row);
  }
  const coverage = total > selected.length
    ? ` Saya bacakan ${selected.length} ${noun} dari ${total} yang cocok; rincian lainnya belum dibacakan.` : '';
  return `${[header, ...selected].join(' ')}${coverage}`;
}

export function excerpt(value: string, limit = 180) {
  const clean = value.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim();
  return clean.length > limit ? `Cuplikan: “${clean.slice(0, limit)}” (catatan dipersingkat).` : `“${clean}”`;
}
