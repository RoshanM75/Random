import type { Shape } from './catalog'
// Original schematic symbols. All service connections terminate at the equipment outline.
export const half = (s: Shape) =>
  s === 'column' ? 24 : s === 'drum' ? 48 : s === 'valve' || s === 'junction' ? 22 : 36
export function SymbolBody({ shape: s }: { shape: Shape }) {
  const vessel = <path d="M-36 -40Q0 -68 36 -40V40Q0 68 -36 40Z" />
  const lines = (d: string) => <path d={d} fill="none" />
  switch (s) {
    case 'tank':
      return (
        <>
          <path d="M-36 38V-30L0 -45L36 -30V38Z" />
          {lines('M-36 -30H36M-36 9H36M-43 40H43')}
        </>
      )
    case 'drum':
      return (
        <>
          <rect x="-48" y="-24" width="96" height="48" rx="24" />
          {lines('M-46 6H46M-23 24V32M23 24V32M-31 32H-15M15 32H31')}
        </>
      )
    case 'column':
      return (
        <>
          <rect x="-24" y="-76" width="48" height="152" rx="22" />
          {[-48, -32, -16, 0, 16, 32, 48].map((y, i) => (
            <path
              key={i}
              d={'M' + (i % 2 ? '24 ' : '-24 ') + y + 'h' + (i % 2 ? '-39' : '39') + 'v6'}
              fill="none"
            />
          ))}
        </>
      )
    case 'flash':
      return (
        <>
          <rect x="-36" y="-56" width="72" height="112" rx="32" />
          {lines('M-36 12H36M-36 -10H-14V-3M-24 52V62H24V52')}
        </>
      )
    case 'reactor':
      return (
        <>
          {vessel}
          {lines('M0 -65V25M-19 25H19M-36 -12H36M-27 -21V16M27 -21V16')}
          <rect x="-10" y="-69" width="20" height="14" />
        </>
      )
    case 'riser':
      return (
        <>
          {vessel}
          <rect x="-32" y="-21" width="64" height="42" strokeDasharray="4 3" />
          {lines('M-29 -11H29M-29 0H29M-29 11H29')}
        </>
      )
    case 'coil':
      return (
        <>
          <rect x="-36" y="-26" width="72" height="52" />
          {lines('M-36 0H-26L-17 -16L-6 16L6 -16L17 16L26 0H36')}
        </>
      )
    case 'heater':
      return (
        <>
          <path d="M-36 38V-25L-8 -40V-57H8V-40L36 -25V38Z" />
          {lines('M-36 0H-23V-18H23V-6H-13V6H23V0H36M0 37Q-18 31 0 12Q-2 20 6 22Q15 31 0 37')}
        </>
      )
    case 'air':
      return (
        <>
          <rect x="-36" y="-13" width="72" height="26" />
          {lines(
            'M-34 0H-25L-18 -9L-9 9L0 -9L9 9L18 -9L25 0H34M-27 -20L27 -32V-20L-27 -32ZM0 -26V-13M0 34V18M-6 24L0 18L6 24',
          )}
        </>
      )
    case 'exchanger':
      return (
        <>
          <circle r="36" />
          {lines('M-36 0H-20L-9 -17L9 17L20 0H36M0 -36V-25M0 25V36')}
        </>
      )
    case 'pump':
      return (
        <>
          <circle r="36" />
          {lines('M-24 27L-36 44H36L24 27M-12 -18L21 0L-12 18ZM0 -36H36V0')}
        </>
      )
    case 'piston':
      return (
        <>
          <rect x="-36" y="-25" width="72" height="50" />
          {lines('M-26 -24V24M-18 -24V24M-18 0H26M9 -10L26 0L9 10')}
        </>
      )
    case 'compressor':
      return <path d="M-36 -36L36 -18V18L-36 36Z" />
    case 'expander':
      return <path d="M-36 -18L36 -36V36L-36 18Z" />
    case 'valve':
      return (
        <>
          <path d="M-22 -14L22 14V-14L-22 14Z" />
          {lines('M0 0V-24')}
          <path d="M-16 -24A16 14 0 0 1 16 -24Z" />
        </>
      )
    case 'junction':
      return (
        <>
          <circle r="22" />
          {lines('M-22 0H22M0 -22V22')}
          <circle r="4" fill="currentColor" />
        </>
      )
  }
}
export function SymbolIcon({ shape }: { shape: Shape }) {
  return (
    <svg
      viewBox="-78 -85 156 170"
      width="36"
      height="36"
      stroke="currentColor"
      strokeWidth={6}
      strokeLinejoin="round"
      fill="#1c252a"
      aria-hidden
    >
      <SymbolBody shape={shape} />
    </svg>
  )
}
