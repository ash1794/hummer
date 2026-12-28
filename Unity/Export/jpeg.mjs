// Segment lengths include their own two bytes. Ignore embedded thumbnails,
// marker-like bytes inside metadata and everything past the start of scan.
export function jpegFrame(data){
  if(data.length<2||data.readUInt16BE(0)!==0xffd8)throw Error('Missing JPEG signature')
  let at=2
  while(at<data.length){
    if(data[at++]!==0xff)throw Error('Invalid JPEG marker')
    while(data[at]===0xff)at++
    const code=data[at++]
    if(code===0xda||code===0xd9)break
    if(!code||code>=0xd0&&code<=0xd8||at+2>data.length)throw Error('Invalid JPEG segment')
    const length=data.readUInt16BE(at)
    if(length<2||at+length>data.length)throw Error('Invalid JPEG segment length')
    if(code===0xc0||code===0xc1||code===0xc2){
      if(length<11||length!==8+3*data[at+7])throw Error('Invalid JPEG frame length')
      const width=data.readUInt16BE(at+5),height=data.readUInt16BE(at+3)
      if(!width||!height||data[at+2]!==8)throw Error('Invalid JPEG frame dimensions or precision')
      return {marker:0xff00|code,width,height}
    }
    at+=length
  }
  throw Error('Missing JPEG SOF marker')
}
