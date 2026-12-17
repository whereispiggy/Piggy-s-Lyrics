// Singer assignment store (electron/voices.cjs): priority manual > tag > audio > neutral, validation, persistence, swap.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('fs'), os = require('os'), path = require('path')
const { createVoices, lineKey } = require('../electron/voices.cjs')
const { parseLrc } = require('../electron/lyrics.cjs')
const { load } = require('./_load.cjs')
const timing = load('timing')
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pl-voices-'))

const LRC = '[00:01.00][F] pink line\n[00:03.00][M] blue line\n[00:05.00][D] both\n[00:07.00]untagged one\n[00:09.00]untagged two\n[00:11.00]'

test('lineKey is identical in the main process and the renderer/audio window', () => {
  for (const l of [{ t: 1000, text: 'pink line' }, { t: 7000, text: 'Ünïcode ✓' }, { t: 0, text: '' }]) assert.equal(lineKey(l), timing.lineKey(l))
})
test('tags survive LRC parsing and are routed with src "tag"; untagged lines stay neutral (never guessed)', () => {
  const lines = parseLrc(LRC), v = createVoices({ dir: tmp() }), r = v.resolve('T1', lines).voices
  assert.deepEqual(r.slice(0, 3).map((x) => [x.side, x.src]), [['female', 'tag'], ['male', 'tag'], ['duet', 'tag']])
  assert.deepEqual(r.slice(3, 5).map((x) => [x.side, x.src]), [['unknown', 'none'], ['unknown', 'none']])
  assert.equal(r[5].src, 'none')
})
test('priority: manual beats tag beats audio; auto clears the manual choice', () => {
  const lines = parseLrc(LRC), v = createVoices({ dir: tmp() }), valid = v.keysOf(lines), k = (i) => lineKey(lines[i])
  v.setAudio('T1', k(0), { side: 'male', conf: 0.9 }, valid); v.setAudio('T1', k(3), { side: 'female', conf: 0.8 }, valid)
  let r = v.resolve('T1', lines).voices
  assert.equal(r[0].side, 'female', 'a tag outranks audio'); assert.deepEqual([r[3].side, r[3].src], ['female', 'audio'])
  v.setManual('T1', k(0), 'duet', valid); v.setManual('T1', k(3), 'male', valid)
  r = v.resolve('T1', lines).voices
  assert.deepEqual([r[0].side, r[0].src], ['duet', 'manual']); assert.deepEqual([r[3].side, r[3].src], ['male', 'manual'])
  v.setManual('T1', k(3), 'auto', valid)
  assert.deepEqual([v.resolve('T1', lines).voices[3].side, v.resolve('T1', lines).voices[3].src], ['female', 'audio'])
  v.setManual('T1', k(4), 'unknown', valid)   // force neutral
  assert.equal(v.resolve('T1', lines).voices[4].src, 'manual')
})
test('swap flips only audio-derived girl/boy; reset forgets audio but keeps manual unless asked', () => {
  const lines = parseLrc(LRC), v = createVoices({ dir: tmp() }), valid = v.keysOf(lines), k = (i) => lineKey(lines[i])
  v.setAudio('T1', k(3), { side: 'female', conf: 0.8 }, valid); v.setManual('T1', k(4), 'female', valid)
  v.swap('T1'); let r = v.resolve('T1', lines).voices
  assert.equal(r[3].side, 'male'); assert.equal(r[4].side, 'female'); assert.equal(r[0].side, 'female', 'tags are never swapped')
  v.reset('T1', false); r = v.resolve('T1', lines).voices
  assert.equal(r[3].src, 'none'); assert.equal(r[4].src, 'manual')
  v.reset('T1', true); assert.equal(v.resolve('T1', lines).voices[4].src, 'none')
})
test('invalid input is rejected: unknown line keys, bad sides, other songs\' lines', () => {
  const lines = parseLrc(LRC), v = createVoices({ dir: tmp() }), valid = v.keysOf(lines)
  assert.equal(v.setAudio('T1', 'nope', { side: 'male', conf: 1 }, valid), false)
  assert.equal(v.setAudio('T1', lineKey(lines[3]), { side: 'robot', conf: 1 }, valid), false)
  assert.throws(() => v.setManual('T1', 'nope', 'male', valid)); assert.throws(() => v.setManual('T1', lineKey(lines[3]), 'robot', valid))
  assert.equal(v.resolve('T2', lines).info.audio, 0, 'verdicts are stored per track')
})
test('records persist on disk and reload', async () => {
  const dir = tmp(), lines = parseLrc(LRC), a = createVoices({ dir }), valid = a.keysOf(lines)
  a.setAudio('T1', lineKey(lines[3]), { side: 'female', conf: 0.77 }, valid); a.setManual('T1', lineKey(lines[4]), 'male', valid); a.swap('T1')
  await new Promise((r) => setTimeout(r, 700))
  const b = createVoices({ dir }), r = b.resolve('T1', lines)
  assert.deepEqual([r.voices[3].side, r.voices[3].src, r.voices[4].side, r.info.swapped], ['male', 'audio', 'male', true])
  assert.deepEqual(r.info, { total: 5, tagged: 3, manual: 1, audio: 1, neutral: 0, swapped: true })
})
