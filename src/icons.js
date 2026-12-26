// Drawn as a family rather than mixing icon fonts and emoji.
const symbols={
 sound:'<path fill="currentColor" d="M3 9h4l5-4v14l-5-4H3z"/><path d="M15 8q4 4 0 8m3-11q7 7 0 14"/>',
 muted:'<path fill="currentColor" d="M3 9h4l5-4v14l-5-4H3z"/><path d="M16 9l5 6m0-6-5 6"/>',
 expand:'<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
 reduce:'<path d="M4 9h5V4m11 5h-5V4M9 20v-5H4m11 5v-5h5"/>',
 play:'<path fill="currentColor" d="M6 4.9Q6 2 9 3.7l11.1 7q2 1.3 0 2.6L9 20.4q-3 1.8-3-1z"/>',
 pause:'<path fill="currentColor" d="M6 5h3v14H6zm9 0h3v14h-3z"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M11 11h1v5m-1.4 0h3M12 7.5h.01"/>',
 help:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4 2.8q-1 .4-1 1.7M12 17h.01"/>',
 controller:'<path d="M6 6q6 1 12 0 3 0 4 11 0 4-6-1H8q-6 5-6 1Q3 6 6 6Z"/><path d="M6 11h4m-2-2v4m7-1h.1m2.3-2h.1"/>',
 pin:'<path d="M20 10q0 5-8 12Q4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.85"/>',
 arrow:'<path d="M5 12h14m-6-6 6 6-6 6"/>',
 back:'<path d="M19 12H5m6-6-6 6 6 6"/>',
 close:'<path d="M5.5 5.5l13 13m0-13-13 13"/>',
 cat:'<path d="M3.5 13Q2.5 8 3 4q0-1 1.5-.5L9 7a12 12 0 0 1 6 0l4.5-3.5Q21 3 21 4q.5 4-.5 9C23 23 1 23 3.5 13Z"/><path d="M8 12v1m8-1v1m-4 2h.01"/>',
 paw:'<g fill="currentColor" stroke="none"><ellipse cx="4" cy="10" rx="2.4" ry="3.3" transform="rotate(-24 4 10)"/><ellipse cx="9" cy="5.6" rx="2.5" ry="3.55" transform="rotate(-10 9 6)"/><ellipse cx="15.3" cy="5.6" rx="2.5" ry="3.55" transform="rotate(10 15 6)"/><ellipse cx="20" cy="10" rx="2.4" ry="3.3" transform="rotate(24 20 10)"/><path d="M5.4 16.7C8 13.8 8.3 10.5 12 10.5s4 3.3 6.7 6.2c3.3 4.9-1.5 6.3-5.1 4.7a4.1 4.1 0 0 0-3.2 0c-3.6 1.6-8.4.2-5-4.7Z"/></g>',
 map:'<path d="M2.5 6 9 3l6 3 6.5-3v15L15 21l-6-3-6.5 3zM9 3v15m6-12v15"/>',
 book:'<path d="M12 6C8 3 4 3.5 2 4v14q5-1 10 2 5-3 10-2V4q-6-1-10 2zM12 6v14"/>',
 check:'<path d="m4 12 5 5L20 6"/>',
 camera:'<path d="M3 7h4l2-3h6l2 3h4q1.2 0 1.2 1.5v10Q22 20 20 20H4q-2 0-2-1.5v-10Q2 7 3 7Z"/><circle cx="12" cy="13" r="4"/>',
 compass:'<circle cx="12" cy="12" r="9.3"/><path fill="currentColor" d="m7.3 16.7 3-6.4 6.4-3-3 6.4z"/>',
 heart:'<path d="M12 21C-8 8 7-1 12 7c5-8 20 1 0 14Z" fill="currentColor"/>',
 butterfly:'<path fill="currentColor" stroke-width=".3" d="M11 12C3-3-3 6 4 13c-5 6 4 11 7 2v3h2v-3c3 9 12 4 7-2 7-7 1-16-7-1Z"/><path stroke-width="1.2" d="m12 12-2-6m2 6 2-6"/>',
 zoom:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6M7 10h6m-3-3v6"/>',
 orbit:'<path d="M18 9q4 1 4 4 0 5-10 5T2 13q0-3 4-4m-1 6 3 3-3 3M12 5v8"/>',
 jump:'<path d="M12 19V5m-7 7 7-7 7 7M5 21h14"/>',
 meow:'<path d="M18 17H9l-6 4 1-5A8 8 0 0 1 3 6q2-3 8-3h3c10 0 11 11 4 14Z"/><path d="M7 10h.01M12 10h.01M17 10h.01"/>',
 download:'<path d="M12 3v13m-6-6 6 6 6-6M3 17v4h18v-4"/>',
 replay:'<path d="M5 6a9 9 0 1 1-1 11m1-15v5h5"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/>',
 wake:'<path d="m3 11 7-1-6 10 8-1m0-14 8-1-7 10 8-1"/>'
}
export const icon=name=>'<svg viewBox="0 0 24 24" class="icon" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(symbols[name]||symbols.paw)+'</svg>'
export function drawIcons(container=document){
  for(const e of container.querySelectorAll('[data-icon]'))e.innerHTML=icon(e.dataset.icon)
}

