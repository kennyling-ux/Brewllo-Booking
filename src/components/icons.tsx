// Small inline icon set (stroke icons, 24px grid). No icon library: keeps pages light.
type P = { size?: number; className?: string }
const base = (size = 22) => ({
  width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
  strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true,
})

export const IconBack = ({ size, className }: P) => (<svg {...base(size)} className={className}><path d="M15 18l-6-6 6-6" /></svg>)
export const IconChevron = ({ size, className }: P) => (<svg {...base(size)} className={className}><path d="M9 18l6-6-6-6" /></svg>)
export const IconClose = ({ size, className }: P) => (<svg {...base(size)} className={className}><path d="M18 6L6 18M6 6l12 12" /></svg>)
export const IconPlus = ({ size, className }: P) => (<svg {...base(size)} className={className}><path d="M12 5v14M5 12h14" /></svg>)
export const IconMinus = ({ size, className }: P) => (<svg {...base(size)} className={className}><path d="M5 12h14" /></svg>)
export const IconCheck = ({ size, className }: P) => (<svg {...base(size)} className={className}><path d="M20 6L9 17l-5-5" /></svg>)
export const IconTable = ({ size, className }: P) => (<svg {...base(size)} className={className}><path d="M4 9h16M6 9v10M18 9v10M8 5h8" /><circle cx="12" cy="5" r="0.5" /></svg>)
export const IconGroup = ({ size, className }: P) => (<svg {...base(size)} className={className}><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2.5" /><path d="M3 19c0-3.3 2.7-6 6-6s6 2.7 6 6M15 14.5c.6-.3 1.3-.5 2-.5 2.8 0 4 2 4 5" /></svg>)
export const IconCatering = ({ size, className }: P) => (<svg {...base(size)} className={className}><path d="M3 17h18M5 17a7 7 0 0114 0M12 7v3M10 7h4M4 20h16" /></svg>)
export const IconCalendar = ({ size, className }: P) => (<svg {...base(size)} className={className}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>)
export const IconShare = ({ size, className }: P) => (<svg {...base(size)} className={className}><path d="M12 3v13M7 8l5-5 5 5" /><path d="M5 13v6a2 2 0 002 2h10a2 2 0 002-2v-6" /></svg>)
export const IconCopy = ({ size, className }: P) => (<svg {...base(size)} className={className}><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15V5a2 2 0 012-2h10" /></svg>)
export const IconCup = ({ size, className }: P) => (<svg {...base(size)} className={className}><path d="M4 9h13v5a6 6 0 01-6 6h-1a6 6 0 01-6-6V9zM17 11h1.5a2.5 2.5 0 010 5H17M8 3c0 1.5 1 1.5 1 3M12 3c0 1.5 1 1.5 1 3" /></svg>)
export const IconClock = ({ size, className }: P) => (<svg {...base(size)} className={className}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>)
export const IconUsers = ({ size, className }: P) => (<svg {...base(size)} className={className}><circle cx="12" cy="8" r="3.5" /><path d="M5 20c0-3.9 3.1-7 7-7s7 3.1 7 7" /></svg>)
export const IconPin = ({ size, className }: P) => (<svg {...base(size)} className={className}><path d="M12 21s-7-6.2-7-11.5A7 7 0 0119 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>)
export const IconWhatsApp = ({ size = 20, className }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
    <path d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm0 18.2c-1.6 0-3.1-.4-4.4-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1-.7-.3-1.4-.7-2.1-1.4-.6-.5-1-1.2-1.2-1.4-.1-.2 0-.4.1-.5l.4-.4.2-.4v-.4l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.6.3-.2.2-.8.8-.8 2s.8 2.3.9 2.5c.1.2 1.6 2.5 4 3.5 1.5.6 2 .7 2.8.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.4-.2z" />
  </svg>
)
export const IconHome = ({ size, className }: P) => (<svg {...base(size)} className={className}><path d="M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z" /></svg>)
export const IconMenu = ({ size, className }: P) => (<svg {...base(size)} className={className}><path d="M4 6h16M4 12h16M4 18h10" /></svg>)
export const IconSettings = ({ size, className }: P) => (<svg {...base(size)} className={className}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" /></svg>)
export const IconCake = ({ size, className }: P) => (<svg {...base(size)} className={className}><path d="M4 21h16v-8a2 2 0 00-2-2H6a2 2 0 00-2 2v8zM4 16c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5M12 11V7M12 4.5c.5-.7.5-1.5 0-2.5-.5 1-.5 1.8 0 2.5z" /></svg>)
