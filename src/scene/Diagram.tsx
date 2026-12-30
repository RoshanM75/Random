import { convert, unit } from '../run'
import type { Result } from '../model/plant'
import { equipment, type Tag } from '../units'
const nodes: [Tag, number, number][] = [
  ['TK-101', 97, 262],
  ['P-101', 265, 262],
  ['H-101', 435, 262],
  ['C-101', 615, 262],
  ['E-101', 793, 120],
  ['V-101', 793, 262],
]
export function Diagram({
  select,
  selected,
  data,
  us = false,
}: {
  us?: boolean
  select: (a: Tag) => void
  selected: Tag
  data: Result
}) {
  return (
    <svg className="diagram" viewBox="0 0 950 500" role="group" aria-label="Material flowsheet">
      <defs>
        <marker
          id="arrow"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto-start-reverse"
        >
          <path d="M0 0L10 5L0 10Z" fill="#aee970" />
        </marker>
      </defs>
      <g fill="none" stroke="#aee970" strokeWidth="2" markerEnd="url(#arrow)">
        <path d="M161 262H201" />
        <path d="M329 262H371" />
        <path d="M499 262H551" />
        <path d="M615 224V120H729" />
        <path d="M793 158V224" />
        <path d="M729 262H679" />
        <path d="M615 300V380" />
        <path d="M793 300V380" />
      </g>
      <g textAnchor="middle" fill="#aab3bf" fontSize="14">
        <text x="644" y="107">
          Overhead
        </text>
        <text x="706" y="207">
          Reflux
        </text>
        <text x="615" y="406">
          Side cuts &amp; residue
        </text>
        <text x="793" y="406">
          Naphtha
        </text>
        {nodes.map(([id, x, y]) => (
          <g
            key={id}
            transform={'translate(' + x + ' ' + y + ')'}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter') select(id)
            }}
            onClick={() => select(id)}
            style={{ cursor: 'pointer' }}
          >
            <rect
              x="-64"
              y="-38"
              width="128"
              height="76"
              rx="9"
              fill="#1c2228"
              stroke={selected === id ? '#b9fd63' : '#56606c'}
            />
            <text fill={selected === id ? '#b9fd63' : 'white'} y="-8" fontWeight="600">
              {id}
            </text>
            <text y="16">
              {convert('inlet_c', data.streams[equipment[id].stream].temp_k - 273.15, us).toFixed(1)}{' '}
              {unit('inlet_c', us)}
            </text>
            <text y={id === 'E-101' ? -50 : 62} x={id === 'C-101' ? -77 : id === 'V-101' ? 54 : 0}>
              {equipment[id].name}
            </text>
          </g>
        ))}
      </g>
    </svg>
  )
}
