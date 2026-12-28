// Playwright transports the typed array directly. Encode in Node without
// turning one byte per cell group into function arguments in the browser.
export function encodeGrid({w,h,cells}){
  if(!(cells instanceof Uint8Array)||cells.length!==Math.ceil(w*h/8))throw Error('Truncated navigation grid')
  return Buffer.from(cells.buffer,cells.byteOffset,cells.byteLength).toString('base64')
}
