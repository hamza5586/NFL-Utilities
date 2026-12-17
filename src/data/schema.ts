/* Logsheet schema: every area, equipment and field an operator records. Limits are defaults and can be changed in Settings. */
export type FieldType = 'num' | 'bool' | 'select' | 'date'
export interface Field {
  key: string
  label: string
  unit?: string
  type?: FieldType
  min?: number // hard limits: outside = "Out of range"
  max?: number
  target?: [number, number] // normal band: outside = "Warning"
  d?: number // decimals
  mandatory?: boolean
  options?: string[]
  monotonic?: boolean // counters must not go backwards
  op?: boolean // only applies while the equipment is running
  hint?: string
}
export interface LAsset { id: string; name: string; sub?: string; run?: string; fields: Field[] }
export interface Area { id: string; name: string; short: string; assets: LAsset[] }

const n = (key: string, label: string, unit: string, min: number, max: number, d = 1, extra: Partial<Field> = {}): Field => ({ key, label, unit, min, max, d, mandatory: true, ...extra })
const hours = (key = 'runHrs', label = 'Running hours'): Field => ({ key, label, unit: 'h', d: 0, mandatory: true, monotonic: true, min: 0, max: 300000 })
const meter = (key: string, label: string, unit: string, d = 0): Field => ({ key, label, unit, d, monotonic: true, min: 0, max: 1e11, mandatory: false, hint: 'Meter total (counter). Consumption is worked out from the difference.' })
const onoff = (key: string, label: string): Field => ({ key, label, type: 'bool', mandatory: true })
const unitState: Field = { key: 'state', label: 'Unit status', type: 'select', options: ['Running', 'Standby', 'Breakdown'], mandatory: true }
const op = (f: Field): Field => ({ ...f, op: true })

const chiller = (i: number): LAsset => ({
  id: `CH-0${i}`, name: `Chiller ${i}`, sub: '400 TR', run: 'state',
  fields: [
    unitState,
    n('setT', 'Chilled water setpoint', '°C', 5, 9, 1, { mandatory: false }),
    op(n('cwIn', 'Chilled water inlet (return)', '°C', 10, 15, 1, { target: [11.5, 13] })),
    op(n('cwOut', 'Chilled water outlet (supply)', '°C', 5, 9, 1, { target: [6, 7.5] })),
    op(n('cdIn', 'Condenser water inlet', '°C', 26, 34, 1, { target: [28, 32] })),
    op(n('cdOut', 'Condenser water outlet', '°C', 30, 39, 1, { target: [32, 37] })),
    op(n('evapP', 'Evaporator pressure', 'bar', 2.6, 4.2, 2, { target: [3, 3.8] })),
    op(n('condP', 'Condenser pressure', 'bar', 7.5, 11.5, 2, { target: [8, 10.5] })),
    hours(),
    { key: 'kwh', label: 'Energy meter (total)', unit: 'kWh', d: 0, mandatory: true, monotonic: true, min: 0, max: 1e10 },
  ],
})
const GA_LIST = [
  { id: 'GA90', sub: '90 kW' }, { id: 'GA55-VSD', sub: '55 kW · VSD' }, { id: 'GA45', sub: '45 kW' },
  { id: 'GA37-VSD', sub: '37 kW · VSD' }, { id: 'GA-15P', sub: '15 kW' }, { id: 'GA15VSD', sub: '15 kW · VSD' },
]
const comp = (g: (typeof GA_LIST)[number]): LAsset => ({
  id: g.id, name: g.id.replace('-', ' '), sub: g.sub, run: 'state',
  fields: [
    unitState,
    op(n('loadP', 'Load pressure', 'bar', 6.0, 7.5, 2, { target: [6.6, 7.0] })),
    op(n('unloadP', 'Unload pressure', 'bar', 6.5, 8.0, 2, { target: [7.0, 7.5] })),
    n('setP', 'Setpoint', 'bar', 6.0, 7.8, 1),
    hours(), hours('loadHrs', 'Loaded hours'),
    op(n('elemT', 'Element temperature', '°C', 60, 105, 0, { target: [70, 95] })),
    n('ambT', 'Ambient temperature', '°C', 15, 50, 0, { target: [20, 42] }),
  ],
})
const dryer = (id: string): LAsset => ({ id, name: id, run: 'state', fields: [unitState, op(n('pdp', 'Dew point', '°C', 1, 8, 1, { target: [2, 5] })), hours()] })
const roUnit = (id: string, name: string, sub: string): LAsset => ({
  id, name, sub, run: 'state',
  fields: [unitState, meter('prodTot', 'Product water meter (total)', 'm³'), op(n('ph', 'pH', '', 5.5, 8.0, 2, { target: [6.0, 7.5] })), op(n('ec', 'Conductivity', 'µS/cm', 0, 30, 1, { target: [0, 20] })), op(n('cl', 'Chlorine', 'ppm', 0, 0.1, 2, { target: [0, 0.05] })), op(n('hard', 'Hardness', 'ppm', 0, 5, 1, { target: [0, 2] }))],
})
const chem = (id: string, name: string): LAsset => ({
  id, name,
  fields: [n('lvl', 'Tank level', '%', 15, 100, 0, { target: [30, 100] }), n('dose', 'Dosing rate', 'L/h', 0, 12, 2), n('cons', "Today's consumption", 'L', 0, 200, 1), { key: 'refill', label: 'Last refill date', type: 'date', mandatory: false }],
})
const boiler = (i: number, sub: string): LAsset => ({
  id: `B-0${i}`, name: `Boiler ${i}`, sub, run: 'state',
  fields: [
    unitState,
    op(n('steamP', 'Steam pressure', 'bar', 8.5, 11.5, 2, { target: [9.5, 10.8] })),
    n('setP', 'Steam pressure setpoint', 'bar', 8, 12, 1),
    op(n('steamFlow', 'Steam flow', 't/h', 0, 12, 1, { mandatory: false })),
    op(n('gasP', 'Gas pressure', 'mbar', 150, 400, 0, { target: [180, 300] })),
    op(n('dslP', 'Diesel pressure', 'bar', 0, 25, 1, { mandatory: false })),
    meter('steamTot', 'Steam produced (meter total)', 't', 1),
    meter('gasTot', 'Gas used (meter total)', 'Sm³'),
    meter('dslTot', 'Diesel used (meter total)', 'L'),
    meter('fwTot', 'Feed water (meter total)', 'm³', 1),
  ],
})
const tower = (i: number): LAsset => ({
  id: `CT-0${i}`, name: `Cooling Tower ${i}`, run: 'fan',
  fields: [onoff('fan', 'Fan running'), op(n('inT', 'Water inlet temp', '°C', 28, 40, 1, { target: [31, 37] })), op(n('outT', 'Water outlet temp', '°C', 24, 34, 1, { target: [27, 32] })), n('cond', 'Basin conductivity', 'µS/cm', 500, 3200, 0, { target: [1500, 2800] }), n('blow', 'Blowdown', 'm³', 0, 50, 1, { mandatory: false }), meter('mkTot', 'Make-up water (meter total)', 'm³', 1)],
})
const ahu = (i: number): LAsset => ({
  id: `AHU-0${i}`, name: `AHU ${i}`, run: 'fan',
  fields: [onoff('fan', 'Fan running'), n('setT', 'Supply air setpoint', '°C', 10, 18, 1, { mandatory: false }), op(n('sat', 'Supply air temp', '°C', 10, 18, 1, { target: [12, 15] })), op(n('rat', 'Return air temp', '°C', 18, 28, 1)), n('setRH', 'RH setpoint', '%', 30, 65, 0, { mandatory: false }), op(n('rh', 'Zone RH', '%', 30, 65, 0, { target: [40, 60] })), op(n('filt', 'Filter ΔP', 'Pa', 50, 350, 0, { target: [80, 280] }))],
})
const gen = (i: number): LAsset => ({
  id: `GEN-0${i}`, name: `Generator ${i}`, sub: '2,000 kVA',
  fields: [n('bat', 'Battery voltage', 'V', 24, 28.5, 1, { target: [25.5, 27.8] }), n('fuel', 'Day-tank fuel level', '%', 30, 100, 0, { target: [50, 100] }), n('cool', 'Coolant temp', '°C', 30, 60, 0), hours(), meter('kwhTot', 'Energy meter (total)', 'kWh'), onoff('test', 'Weekly test run done')],
})
const pump = (id: string, name: string): LAsset => ({
  id, name, run: 'run',
  fields: [onoff('run', 'Running'), op(n('disP', 'Discharge pressure', 'bar', 0.5, 6, 2)), op(n('sucP', 'Suction pressure', 'bar', 0, 3, 2)), op(n('amp', 'Motor current', 'A', 1, 90, 0)), op(n('vib', 'Vibration', 'mm/s', 0, 7.1, 1, { target: [0, 4.5], mandatory: false }))],
})

export const AREAS: Area[] = [
  { id: 'chillers', name: 'Chillers', short: 'CH', assets: [1, 2, 3].map(chiller) },
  { id: 'compressors', name: 'Air Compressors', short: 'AIR', assets: [...GA_LIST.map(comp), { id: 'HDR', name: 'Plant air header', sub: 'Compressed air main', fields: [n('hdrP', 'Header pressure', 'bar', 6.2, 7.6, 2, { target: [6.5, 7.2] })] }] },
  { id: 'dryers', name: 'Air Dryers', short: 'DRY', assets: ['FX-17', 'FD-260', 'FX-14', 'FD-180VSD', 'FD95', 'FX-70'].map(dryer) },
  { id: 'nitrogen', name: 'Nitrogen', short: 'N₂', assets: [{ id: 'NPG50', name: 'NPG 50+', sub: 'Nitrogen generator', run: 'state', fields: [unitState, op(n('pur', 'Purity', '%', 99.5, 100, 2, { target: [99.9, 100] })), op(n('dew', 'Dew point', '°C', -70, -35, 0, { target: [-65, -40] })), op(n('o2', 'Oxygen level', '%', 0, 0.5, 2, { target: [0, 0.1] })), op(n('press', 'Pressure', 'bar', 5.5, 8.5, 1)), n('setP', 'Pressure setpoint', 'bar', 5.5, 8.5, 1, { mandatory: false }), op(n('flow', 'Flow rate', 'Nm³/h', 0, 60, 1)), meter('flowTot', 'Nitrogen meter (total)', 'Nm³')] }] },
  { id: 'hotwater', name: 'Hot Water', short: 'HW', assets: [{ id: 'HW-01', name: 'Hot water system', sub: 'Steam → hot water', fields: [n('steamP', 'Steam pressure', 'bar', 2, 8, 1), n('inT', 'Inlet temperature', '°C', 50, 75, 1), n('setT', 'Outlet temperature setpoint', '°C', 70, 90, 1, { mandatory: false }), n('outT', 'Outlet temperature', '°C', 70, 90, 1, { target: [76, 84] }), onoff('p1', 'Pump 1 running (5.5 kW)'), onoff('p2', 'Pump 2 running (5.5 kW)'), n('vlv', 'Motorised valve position', '%', 0, 100, 0), { key: 'mode', label: 'Mode', type: 'select', options: ['Auto', 'Manual'], mandatory: true }] }] },
  {
    id: 'ro', name: 'RO Plant & Raw Water', short: 'RO',
    assets: [
      roUnit('RO1', 'RO 1', '33.6 m³'), roUnit('RO2', 'RO 2', '8 Ton'), roUnit('RO3', 'RO 3', '10 Ton'),
      { id: 'RAW', name: 'Raw water', sub: 'Tank 5,000 m³', fields: [meter('rawTot', 'Raw water meter (total)', 'm³', 1), n('cl', 'Chlorine', 'ppm', 0.2, 1.5, 2, { target: [0.3, 1.0] }), n('sdi', 'SDI test value', '', 0, 5, 2, { target: [0, 3.5], mandatory: false, hint: 'Monthly test' }), { key: 'sdiDate', label: 'SDI test date', type: 'date', mandatory: false, hint: 'Monthly test' }, n('tank', 'Raw water tank level', '%', 25, 100, 0, { target: [40, 95], hint: '5,000 m³ tank' })] },
    ],
  },
  { id: 'chemicals', name: 'Chemical Dosing', short: 'CHEM', assets: [chem('NAOCL-RAW', 'Sodium hypochlorite · Raw water'), chem('NAOCL-RO1', 'Sodium hypochlorite · RO1'), chem('SMBS-RO1', 'SMBS · RO1 (fungus)'), chem('AS-RO1', 'Antiscalant · RO1'), chem('CAUS-RO23', 'Caustic + Antiscalant · RO2 & RO3')] },
  { id: 'boiler', name: 'Boilers', short: 'BLR', assets: [boiler(1, '10 Ton'), boiler(2, '8 Ton')] },
  { id: 'towers', name: 'Cooling Towers', short: 'CT', assets: [1, 2, 3].map(tower) },
  { id: 'ahu', name: 'AHUs', short: 'AHU', assets: [1, 2, 3, 4, 5, 6].map(ahu) },
  { id: 'generators', name: 'Generators', short: 'GEN', assets: [1, 2].map(gen) },
  { id: 'meters', name: 'Plant Meters', short: 'MTR', assets: [{ id: 'MAIN', name: 'Plant incoming meters', sub: 'Grid · gas · diesel', fields: [meter('gridKwh', 'Grid electricity (meter total)', 'kWh'), meter('gasMain', 'Main gas meter (total)', 'Sm³'), n('dslStock', 'Diesel stock in storage tank', 'L', 0, 100000, 0, { mandatory: false })] }] },
  { id: 'pumps', name: 'Pumps', short: 'PMP', assets: [pump('CHWP-01', 'CHW Pump 1'), pump('CHWP-02', 'CHW Pump 2'), pump('CHWP-03', 'CHW Pump 3'), pump('CWP-01', 'CW Pump 1'), pump('CWP-02', 'CW Pump 2'), pump('CWP-03', 'CW Pump 3')] },
]

export const ALL_ASSETS = AREAS.flatMap(a => a.assets.map(x => ({ ...x, area: a.id })))
export type AssetX = (typeof ALL_ASSETS)[number]
export const ASSET: Record<string, AssetX> = Object.fromEntries(ALL_ASSETS.map(a => [a.id, a]))
export const AREA_OF: Record<string, Area> = Object.fromEntries(AREAS.map(a => [a.id, a]))
export const fieldOf = (assetId: string, key: string) => ASSET[assetId]?.fields.find(f => f.key === key)

/** the one reading shown next to each equipment on dashboard cards */
const PRIMARY_AREA: Record<string, [string, string]> = {
  chillers: ['cwOut', 'Supply'], compressors: ['loadP', 'Load P'], dryers: ['pdp', 'Dew pt'], nitrogen: ['pur', 'Purity'], hotwater: ['outT', 'Out temp'],
  ro: ['ec', 'EC'], chemicals: ['lvl', 'Level'], boiler: ['steamP', 'Steam'], towers: ['outT', 'Out temp'], ahu: ['sat', 'Supply'], generators: ['fuel', 'Fuel'], pumps: ['disP', 'Disch. P'],
}
const PRIMARY_ASSET: Record<string, [string, string]> = { HDR: ['hdrP', 'Pressure'], RAW: ['tank', 'Tank'], 'HW-01': ['outT', 'Out temp'] }
export function primaryField(assetId: string): { f: Field; label: string } | null {
  const a = ASSET[assetId]; if (!a) return null
  const [key, label] = PRIMARY_ASSET[assetId] ?? PRIMARY_AREA[a.area] ?? ['', '']
  const f = a.fields.find(x => x.key === key) ?? a.fields.find(x => (x.type ?? 'num') === 'num' && !x.monotonic)
  return f ? { f, label: f.key === key ? label : f.label } : null
}
