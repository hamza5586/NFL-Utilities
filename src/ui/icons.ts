import { Snowflake, Wind, Droplet, Atom, Thermometer, Waves, FlaskConical, Flame, Fan, AirVent, Zap, Cog, Gauge } from 'lucide-react'
export const AREA_ICON: Record<string, typeof Snowflake> = {
  chillers: Snowflake, compressors: Wind, dryers: Droplet, nitrogen: Atom, hotwater: Thermometer, ro: Waves,
  chemicals: FlaskConical, boiler: Flame, towers: Fan, ahu: AirVent, generators: Zap, pumps: Cog, meters: Gauge,
}
