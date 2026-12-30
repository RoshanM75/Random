import type { Key, Result } from './model/plant.ts'
export const equipment = {
  'C-101': {
    name: 'Distillation column',
    stream: 2,
    keys: ['feed_th', 'furnace_c', 'pressure_bar', 'reflux'],
    info: 'Four ideal flash stages split the hot feed into five products. Raising the furnace temperature usually sends more material overhead.',
  },
  'TK-101': {
    name: 'Crude feed tank',
    stream: 0,
    keys: ['feed_th', 'inlet_c'],
    info: 'The feed tank supplies a constant synthetic assay. A warmer inlet reduces the energy needed at the furnace.',
  },
  'P-101': {
    name: 'Feed pump',
    stream: 1,
    keys: ['feed_th', 'pressure_bar'],
    info: 'The pump raises liquid feed to the column pressure. The model uses a fixed density of 830 kg/m³ and 78% efficiency.',
  },
  'H-101': {
    name: 'Fired heater',
    stream: 3,
    keys: ['furnace_c', 'feed_th', 'inlet_c'],
    info: 'Heat duty includes sensible heating and vaporization. The inlet splits into liquid and vapor at the furnace outlet temperature.',
  },
  'E-101': {
    name: 'Overhead condenser',
    stream: 10,
    keys: ['condenser_c', 'reflux'],
    info: 'The air cooler condenses all overhead vapor. Lower outlet temperatures require more cooling.',
  },
  'V-101': {
    name: 'Reflux drum',
    stream: 11,
    keys: ['reflux', 'condenser_c'],
    info: 'The drum divides liquid into reflux and net naphtha. A ratio of 2 returns two units to the column for every unit of naphtha.',
  },
} satisfies Record<string, { name: string; stream: number; info: string; keys: Key[] }>
export type Tag = keyof typeof equipment
export const tags = Object.keys(equipment) as Tag[]
export const duty = (r: Result, t: Tag) => (t === 'TK-101' ? 0 : r.duties_kw[t])
export const streamNames = [
  'Crude feed',
  'Pump outlet',
  'Hot feed · liquid',
  'Hot feed · vapor',
  'Naphtha',
  'Kerosene',
  'Diesel',
  'Gas oil',
  'Residue',
  'Overhead vapor',
  'Condensate',
  'Reflux',
]
