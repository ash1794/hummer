// Logical canvas coordinates, using visible targets only. These are the
// expected centres for the zero-safe-inset Web page. Native covers notches.
export function controls(w,h){
  const wide=w-36>=825, floor=h-(wide?0:102)
  const upper=['roll','purr','meow','pounce']
  const lower=['loaf','stretch','groom','sit','nap']
  const action={}
  function row(names,left,right,y){
    names.forEach((name,i)=>{action[name]=[left+(right-left)*(i+.5)/names.length,y]})
  }
  if(wide)row([...lower,...upper],168,w-132,h-44)
  else {
    row(upper,13,w-13,h-92)
    row(lower,13,w-13,h-42)
  }
  return {floor,action,jump:[w-59,floor-60],cue:[w-98,floor-128],stick:[93,floor-88]}
}
