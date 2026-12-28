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

// The player and the residents use different recordings. Check the
// decoded buffers, allowing for MP3 padding between browser decoders.
// Times are audio-context seconds, independent of screenshot cadence.
export function verifyExchange(events,invited) {
  const calls=events.filter(e=>e.ms>=700 && e.ms<=1550)
  const hearts=events.filter(e=>e.ms===640)
  assert.equal(calls.length,2,'Expected one call and one reply')
  assert(calls[0].ms<1330 && calls[1].ms>=1400,'Wrong speaker or repeated call')
  const delay=calls[1].at-calls[0].at
  assert(delay>.49 && delay<1.53,'Reply did not follow the call')
  assert.equal(hearts.length,invited?1:0,'Invitation sound in wrong mode')
  if(invited)assert(hearts[0].at>=calls[0].at && hearts[0].at<calls[1].at,'Answer played before the invitation')
  return {invited,replyMs:Math.round(1000*delay)}
}
