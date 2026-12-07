// Line icons for the navigation and the editor's tool row: simple strokes on a 24-unit grid, drawn for this app.
const P: Record<string, string> = {
  home: 'M3 11 12 4l9 7M6 9.5V20h12V9.5M10 20v-5h4v5',
  megaphone: 'M4 10v4h3l7 4V6L7 10H4zM17 9a4 4 0 0 1 0 6M8 14l1 5h2',
  scissors: 'M6 7a2.5 2.5 0 1 0 0-.1M6 17a2.5 2.5 0 1 0 0 .1M8 8l12 9M8 16 20 7',
  screen: 'M3 5h18v11H3zM8 20h8M12 16v4',
  cc: 'M3 6h18v12H3zM10.5 10.5a2 2 0 1 0 0 3M17 10.5a2 2 0 1 0 0 3',
  mic: 'M9 4h6v9a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v3',
  clone: 'M7 4h5v8a2.5 2.5 0 0 1-5 0zM4 10a5.5 5.5 0 0 0 11 0M9.5 16v3M16 7c1.5 1 1.5 4 0 5M19 5c3 2.5 3 7.5 0 10',
  music: 'M9 18V6l11-2v12M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3zM20 16a3 3 0 1 1-3-3 3 3 0 0 1 3 3z',
  palette: 'M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2s-1-2 0-3 3 0 4-1 3-2 3-4a8 8 0 0 0-9-8zM7.5 11h.01M10 7h.01M15 7h.01',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1',
  phone: 'M7 2h10v20H7zM11 18h2',
  play: 'M3 5h18v14H3zM10 9v6l5-3z',
  split: 'M12 3v18M7 8 4 12l3 4M17 8l3 4-3 4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  speed: 'M4 18a9 9 0 1 1 16 0M12 14l4-5M12 14h.01',
  zoom: 'M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM20 20l-5.5-5.5M10 7.5v5M7.5 10h5',
  text: 'M5 6V4h14v2M12 4v16M9 20h6',
  sticker: 'M4 4h16v10l-6 6H4zM14 20v-6h6M9 9h.01M15 9h.01M9 13c1 1 2 1.5 3 1.5',
  transition: 'M3 5h8v14H3zM13 5h8v14h-8zM9 12h6M13 10l2 2-2 2',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
  audio: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  filter: 'M8 8a5 5 0 1 0 0 .1M16 8a5 5 0 1 0 0 .1M12 15a5 5 0 1 0 0 .1',
  canvas: 'M7 3v14h14M3 7h14v14',
  background: 'M3 4h18v16H3zM3 15l5-5 4 4 3-3 6 6',
  hook: 'M12 3v10a4 4 0 1 1-8 0v-1M12 3l3 3M12 3 9 6M17 13h4M19 11v4',
  undo: 'M9 5 4 10l5 5M4 10h10a6 6 0 0 1 0 12h-2',
  redo: 'M15 5l5 5-5 5M20 10H10a6 6 0 0 0 0 12h2',
  plus: 'M12 5v14M5 12h14',
  copy: 'M8 8h12v12H8zM4 16V4h12',
  freeze: 'M12 3v18M4 7.5l16 9M4 16.5l16-9',
  volume: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6',
  replace: 'M4 8h13l-3-3M20 16H7l3 3',
  detach: 'M3 8h10v8H3zM16 10v4M19 8v8M22 11v2',
  crop: 'M6 2v16h16M2 6h16v16',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17h.01',
  pen: 'm4 17 12-12 3 3L7 20H4v-3zm10-10 3 3M4 22h16',
  camera: 'M3 6h12v12H3zM15 10l6-3v10l-6-3',
  record: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z',
  fade: 'M3 20 21 4v16z',
  font: 'M4 20 10 4h1l6 16M6.5 14h8',
  check: 'M5 12l5 5L20 7',
  folder: 'M3 6h6l2 2h10v11H3z',
  close: 'M6 6l12 12M18 6 6 18',
  image: 'M3 4h18v16H3zM8.5 9a1.5 1.5 0 1 0 0 .1M21 16l-5-5-9 9'
}

export function Icon({ name, size = 22 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="icon">
      <path d={P[name] ?? P.sparkle} />
    </svg>
  )
}
