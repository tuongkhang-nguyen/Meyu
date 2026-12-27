import React from 'react'

const drawings = {
  fuel: <><path d="M5 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16ZM3 21h16" fill="var(--adventure-icon-fill)" /><path d="M8 6h6v5H8ZM17 11h2a2 2 0 0 1 2 2v3a1 1 0 0 0 2 0v-5l-3-3" /></>,
  condition: <path d="M21 4a6 6 0 0 1-7.1 8L6.2 20a2.2 2.2 0 0 1-3.1-3.1l8-7.7A6 6 0 0 1 19 2l-3.2 3.2.8 2.2 2.2.8Z" fill="var(--adventure-icon-fill)" />,
  race: <><path d="M5 22V3m0 1q3-3 7-1t8 0v11q-4 2-8 0t-7 1" fill="var(--adventure-icon-fill)" /><path d="M10 3v10m5-9v11M5 9q3-3 7-1t8 0" /></>,
  coin: <><circle cx="12" cy="12" r="9.2" fill="var(--adventure-icon-fill)" /><circle cx="12" cy="12" r="5.8" /><path d="M12 9.2v5.6" /></>,
  nitro: <path d="m13 2-8 12h6l-1 8 9-12h-6l1-8Z" fill="var(--adventure-icon-fill)" />,
  station: <><path d="M3 10h18L18 4H6ZM5 10v11h14V10M3 21h18" fill="var(--adventure-icon-fill)" /><path d="M9 21v-7h6v7" /></>,
  left: <path d="m14 5-7 7 7 7M7 12h13" />,
  right: <path d="m10 5 7 7-7 7M17 12H4" />,
  check: <path d="m5 12 4 4L19 6" />,
}

export function AdventureIcon({ name }) {
  return <svg className="adventure-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{drawings[name]}</svg>
}
