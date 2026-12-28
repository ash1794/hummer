// Only the north mark is printed on the blank map. Keep it independent of
// whichever sans-serif font the host happens to have registered with librsvg.
export function journalSvg(source){
  const outline='M-1.48 -5.3V-9.4H-.8L.84 -6.49V-9.4H1.48V-5.3H.81L-.84 -8.21V-5.3Z'
  const north='<path d="'+outline+'" fill="none" stroke="#fff0bf" stroke-width="1.5"/>'+
    '<path d="'+outline+'" fill="#263a34"/>'
  const map=source.replace(/<text\b[^>]*>N<\/text>/,north)
  if(map===source||/<text\b/.test(map))throw Error('Check journal labels before rasterizing')
  return map.replace('<svg ','<svg width="1218" height="1750" ')
}
