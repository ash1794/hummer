// Existing save files store the four earned colourways by index. Do not reorder.
export const scarves=Object.freeze([
  {name:'Brick',cost:30,color:0xc3332b},
  {name:'Jamun',cost:140,color:0x634678},
  {name:'Peacock',cost:360,color:0x17747a},
  {name:'Marigold',cost:720,color:0xd68b2e}
].map(Object.freeze))
export const starter=Object.freeze({id:'sky',name:'Sky',color:0x3574aa})

export function restoreCloth(data,coins){
  const worn=Number.isInteger(data?.worn)&&scarves[data.worn]?.cost<=coins?data.worn:-1
  return worn<0&&data?.style===starter.id?{worn,style:starter.id}:{worn}
}
export function outfit(purse){
  return scarves[purse.worn]??(purse.style===starter.id?starter:null)
}
export function dress(cat,purse){
  const item=outfit(purse)
  cat.scarf(!!item,item?.color,item?.id)
  return item
}
// Equip by identity, so a missing or locked choice never falls back to a free item.
export function selectCloth(purse,item){
  const worn=scarves.indexOf(item)
  if(item!==null&&item!==starter&&(worn<0||purse.coins<item.cost))return false
  purse.worn=worn
  if(item===starter)purse.style=item.id
  else delete purse.style
  return true
}
