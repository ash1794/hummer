// The single-player build never loads the online modules or reads a saved opt-in.
const noop=()=>{}
export const setupSharing=()=>({allowed:()=>false})
export const sharingOption=()=>''
export const visitors=()=>({
  share:noop,call:noop,play:noop,hold:noop,frame:noop,seed:noop
})
