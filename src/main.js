import './style.css'
import {icon,drawIcons} from './icons.js'
import {actions,cats,randomSeed} from './layout.js'
const $=q=>document.querySelector(q)
drawIcons()
const rng=randomSeed()
for(let i=0;i<24;i++){
 const glint=document.createElement('i')
 glint.style.cssText='--r:'+(1.5+rng()*4)+'px;--duration:'+(6+rng()*11)+'s;--delay:'+(-rng()*9)+'s;--x:'+(rng()*100-8)+'%;--y:'+(rng()*110)+'%'
 $('.pollen').append(glint)
}
