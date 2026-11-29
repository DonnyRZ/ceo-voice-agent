import assert from 'node:assert/strict';
import test from 'node:test';
import { comparePilotWaveforms } from './ceo-voice-pilot-align.mjs';

const rate = 24_000;
const pad = (seconds) => new Int16Array(Math.round(seconds * rate));

function voiced(pattern) {
  const out = pad(pattern.length * .2);
  for (let i = 0; i < out.length; i += 1) {
    const time = i / rate;
    const segment = Math.floor(time / .2);
    const progress = (time - segment * .2) / .2;
    const volume = (0.4 + .5 * Math.sin(Math.PI * progress)) * (segment % 2 ? 1 : .6);
    const first = 2 * Math.PI * pattern[segment] * time;
    out[i] = Math.round(volume * (3_500 * Math.sin(first) + 1_750 * Math.cos(first * 2.4)));
  }
  return out;
}

function wav(parts) {
  const frames = parts.reduce((sum, part) => sum + part.length, 0);
  const bytes = Buffer.alloc(44 + frames * 2);
  bytes.write('RIFF');
  bytes.write('WAVEfmt ', 8);
  bytes.write('data', 36);
  for (const [offset, value] of [[4, bytes.length - 8], [16, 16], [24, rate], [28, rate * 2], [40, frames * 2]]) {
    bytes.writeUInt32LE(value, offset);
  }
  for (const [offset, value] of [[20, 1], [22, 1], [32, 2], [34, 16]]) bytes.writeUInt16LE(value, offset);
  let offset = 44;
  for (const part of parts) {
    for (const value of part) {
      bytes.writeInt16LE(value, offset);
      offset += 2;
    }
  }
  return bytes;
}

const expected = voiced([155, 400, 240, 600, 330, 780, 360, 200, 500, 275, 410, 220]);
const different = voiced([1200, 1600, 1100, 1350, 1000, 1850, 1600, 1080, 1550, 1100, 1780, 1300]);
const reference = wav([pad(.08), expected, pad(.4)]);

test('aligns a complete reference with a delayed native WAV capture', () => {
  const review = comparePilotWaveforms(reference, wav([pad(1.2), expected, pad(.7)]));
  assert.equal(review.outcome, 'match');
  assert.equal(review.lagMs, 1_120);
  assert.equal(review.missingPrefixMs, 0);
  assert.equal(review.missingSuffixMs, 0);
});

test('rejects another source with the same duration and envelope', () => {
  const review = comparePilotWaveforms(reference, wav([pad(1.2), different, pad(.7)]));
  assert.equal(review.outcome, 'mismatch');
});

test('identifies missing initial and final audio separately', () => {
  const first = comparePilotWaveforms(reference, wav([expected.subarray(rate * .2), pad(.5)]));
  assert.equal(first.outcome, 'incomplete');
  assert.equal(first.reason, 'truncated_playback');
  assert.ok(first.missingPrefixMs >= 195 && first.missingSuffixMs === 0);
  const last = comparePilotWaveforms(reference, wav([pad(1.2), expected.subarray(0, expected.length - rate * .2)]));
  assert.equal(last.outcome, 'incomplete');
  assert.equal(last.reason, 'truncated_playback');
  assert.ok(last.missingPrefixMs === 0 && last.missingSuffixMs >= 195);
});

test('a recognizable reference cannot conceal wrong speech before or after it', () => {
  for (const browser of [
    wav([pad(1), different.subarray(0, rate * .3), pad(.2), expected, pad(.5)]),
    wav([pad(1), expected, pad(.2), different.subarray(0, rate * .3), pad(.5)]),
  ]) {
    const review = comparePilotWaveforms(reference, browser);
    assert.equal(review.outcome, 'mismatch');
    assert.equal(review.reason, 'unexpected_audio_outside_readout');
  }
});

test('a replaced word-sized window is rejected despite matching the surrounding WAV', () => {
  const altered = expected.slice();
  altered.set(different.subarray(0, rate * .2), rate);
  const review = comparePilotWaveforms(reference, wav([pad(1.2), altered, pad(.7)]));
  assert.equal(review.outcome, 'mismatch');
  assert.equal(review.reason, 'local_waveform_changed');
  assert.ok(review.spectralCorrelation > .88);
});
