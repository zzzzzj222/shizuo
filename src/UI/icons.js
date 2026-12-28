const paths = {
 letters:'M8 3H4Q3 3 3 4V8M16 3h4q1 0 1 1v4M3 16v4q0 1 1 1h4M21 16v4q0 1-1 1h-4M8 8h8m-4 0v9m-2 0h4',
 gallery:'M3 4h7v7H3z M14 4h7v5h-7z M3 15h7v5H3z M14 13h7v7h-7z',
 heart:'M12 21 3.8 13C-1.2 7.7 6 0 11.2 5.3l.8.8.8-.8C18 0 25.2 7.7 20.2 13Z',
 recent:'M3 11a9 9 0 1 1 2 7M3 5v6h5m4-4v5l3 2',
 image:'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z M9.8 8.5a1.6 1.6 0 1 1-3.2 0 1.6 1.6 0 0 1 3.2 0Z M4 18l5-5 3 3 4.5-5 4.5 5',
 video:'M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2Z M10 9l5 3-5 3Z',
 audio:'M9 17V5l11-2v12M9 9l11-2M9 17v1a3 3 0 1 1-3-3h3M20 15v1a3 3 0 1 1-3-3h3',
 web:'M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM2 9h20M6 6.5h.2M9 6.5h.2M13 12l-2 5m-3-5-2.5 2.5L8 17m8-5 2.5 2.5L16 17',
 doc:'M6 2h8l5 5v13q0 2-2 2H6q-2 0-2-2V4q0-2 2-2Z M13 2v6h6 M8 12h7 M8 16h5',
 design:'M12 2 3 7v10l9 5 9-5V7ZM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5',
 archive:'M3 3h18v5H3zM5 8v12h14V8M10 12h4',
 code:'M7 6 1 12l6 6m10-12 6 6-6 6M14 3l-4 18',
 folder:'M2 18V6a2 2 0 0 1 2-2h5l2 3h9q2 0 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2ZM2 10h20',
 tray:'M5 4h14l3 10v4q0 2-2 2H4q-2 0-2-2v-4ZM2 14h6l2 3h4l2-3h6',
 settings:'M10 3 9 5.1 7 6.3 4.5 6 2.4 10l1.8 1.5v2.1l-1.4 1.9L5.2 19l2.1-.4 2.1 1.2.8 2.2h4l.9-2.3 2-1.3 2.4.4 2.1-3.7-1.6-2v-2.2l1.5-1.8-2.3-3.6-2.4.4-1.9-1-1-2.5Z M15.6 12a3.6 3.6 0 1 1-7.2 0 3.6 3.6 0 0 1 7.2 0Z',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM9 9a3 3 0 1 1 4 2.7q-1 .4-1 2M12 17h.01',
 search:'M17.3 10.2a7.1 7.1 0 1 1-14.2 0 7.1 7.1 0 0 1 14.2 0ZM15.4 15.4 21 21',
 refresh:'M21 4v6h-6M3 20v-6h6m12-4a9 9 0 0 0-16.8-2M3 14a9 9 0 0 0 16.8 2',
 grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 list:'M3 6h1m4 0h13M3 12h1m4 0h13M3 18h1m4 0h13',
 sort:'M3 6h11M3 11h8M3 16h5M18 6v13m-3-3 3 3 3-3',
 down:'m6 9 6 6 6-6', up:'m6 15 6-6 6 6', right:'m9 6 6 6-6 6', left:'m15 6-6 6 6 6', plus:'M12 5v14M5 12h14', x:'M6 6l12 12M18 6 6 18',
 layers:'M12 3 2 8l10 5 10-5ZM2 12l10 5 10-5M2 16l10 5 10-5',
 copy:'M10 8h9q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2v-9q0-2 2-2ZM15 5q0-2-2-2H5Q3 3 3 5v8q0 2 2 2',
 check:'m4 13 5 5L20 6', open:'M15 4h5v5m0-5-9 9M9 4H5q-2 0-2 2v13q0 2 2 2h13q2 0 2-2v-4',
 thread:'M5 4h14q2 0 2 2v10q0 2-2 2h-9l-6 4v-4q-2 0-2-2V6q0-2 3-2Zm2 5h9m-9 4h5',
 eye:'M2 12Q12-4 22 12 12 28 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
 compare:'M12 2v20M9 5H4v14h5m6 0h5V5h-5M7 10l-2 2 2 2m10-4 2 2-2 2',
 arrow:'M4 12h16m-7-7 7 7-7 7', edit:'M14 6l4 4M4 20l4-1L21 6l-4-4L4 15Z', more:'M4 12h.4m7.6 0h.4m7.6 0h.4',
 play:'m7 4 12 8-12 8z', minus:'M5 12h14', other:'M5 4h14v16H5zM9 9h6m-6 4h4'
}
function icon(name, size=18, fill=false){
  return '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="'+(fill?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+(paths[name]||paths.other)+'"/></svg>'
}
document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML=icon(el.dataset.icon))
