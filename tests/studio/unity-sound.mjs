// Observe the Web Audio calls the exported player actually makes. Unity
// creates new nodes when it binds a source. Calls using the same PCM
// buffer during one update are one cue, including on a two-person photo.
import assert from 'node:assert/strict'

export function verifyPhotoSounds(events, pictures) {
  const kinds=new Map([[235,'phone'],[245,'shutter'],[290,'tuck']])
  const trace=events.map(e=>kinds.get(e.ms)).filter(Boolean)
  const opening=['phone','shutter']
  const want=pictures==='waiting'?[...opening,'phone']:
    pictures===2?[...opening,'phone','tuck','shutter']:opening
  assert.deepEqual(trace,want,'Unexpected phone, paw or shutter sequence')
  return trace
}
