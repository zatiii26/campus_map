/**
 * 云谷校区地形数据（虚构演示数据）。
 *
 * 所有高程单位为米。平面坐标与 2D/3D 地图共用 1120 × 760 的校园坐标系。
 * 地形由「南低北高的校园基面 + 若干台地」叠加而成。台地边缘采用平滑过渡，
 * 用于同时表现缓坡、陡坡、平台和高差，不作为真实测绘或无障碍坡度依据。
 */

export interface TerrainZone {
  id: string
  name: string
  x: number
  y: number
  w: number
  h: number
  /** 叠加在校园基面上的高程增量（米） */
  rise: number
  /** 台地边缘过渡宽度（校园单位） */
  featherX: number
  featherY: number
  /** 地图上的代表性标注位置 */
  label: { x: number; y: number }
  tone: 'highland' | 'terrace' | 'plain' | 'lowland'
}

export const TERRAIN_ZONES: readonly TerrainZone[] = [
  {
    id: 'library-highland',
    name: '图书馆高地',
    x: 60, y: 40, w: 285, h: 245,
    rise: 4.6, featherX: 64, featherY: 58,
    label: { x: 82, y: 255 }, tone: 'highland',
  },
  {
    id: 'teaching-ridge',
    name: '教学区台地',
    x: 345, y: 42, w: 380, h: 200,
    rise: 2.8, featherX: 95, featherY: 86,
    label: { x: 625, y: 255 }, tone: 'terrace',
  },
  {
    id: 'lab-ridge',
    name: '实验中心台地',
    x: 785, y: 42, w: 245, h: 210,
    rise: 2.0, featherX: 86, featherY: 80,
    label: { x: 900, y: 266 }, tone: 'terrace',
  },
  {
    id: 'activity-terrace',
    name: '活动中心台地',
    x: 62, y: 276, w: 225, h: 170,
    rise: 1.6, featherX: 58, featherY: 55,
    label: { x: 116, y: 456 }, tone: 'terrace',
  },
  {
    id: 'canteen-terrace',
    name: '食堂平台',
    x: 330, y: 278, w: 220, h: 145,
    rise: 1.2, featherX: 50, featherY: 48,
    label: { x: 466, y: 438 }, tone: 'terrace',
  },
  {
    id: 'gym-plain',
    name: '体育馆缓坡',
    x: 680, y: 260, w: 245, h: 195,
    rise: 0.7, featherX: 52, featherY: 50,
    label: { x: 794, y: 470 }, tone: 'plain',
  },
  {
    id: 'clinic-terrace',
    name: '校医院台地',
    x: 925, y: 274, w: 138, h: 180,
    rise: 0.95, featherX: 42, featherY: 40,
    label: { x: 1004, y: 468 }, tone: 'terrace',
  },
]

export const TERRAIN_BASE = {
  southElevation: 0.35,
  northGradient: 0.0065,
}

/** 3D 视图中地形高度的显示倍率。仅影响观感，不参与坡度与路线计算。 */
export const TERRAIN_VISUAL_SCALE = 6.2

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))
const smoothstep = (value: number) => {
  const t = clamp01(value)
  return t * t * (3 - 2 * t)
}

function axisWeight(value: number, start: number, end: number, feather: number) {
  if (value >= start && value <= end) return 1
  const distance = value < start ? start - value : value - end
  return 1 - smoothstep(distance / Math.max(feather, 0.001))
}

/** 采样地形高程。返回米，保留两位小数。 */
export function terrainElevation(x: number, y: number) {
  let elevation = TERRAIN_BASE.southElevation + (760 - y) * TERRAIN_BASE.northGradient
  for (const zone of TERRAIN_ZONES) {
    const weight = axisWeight(x, zone.x, zone.x + zone.w, zone.featherX) *
      axisWeight(y, zone.y, zone.y + zone.h, zone.featherY)
    elevation += zone.rise * weight
  }
  return Math.round(elevation * 100) / 100
}

/** 地形在某个平面方向的切面坡度（百分比），用于地形着色和局部坡段提示。 */
export function terrainGradient(x: number, y: number, step = 2) {
  const dx = (terrainElevation(x + step, y) - terrainElevation(x - step, y)) / (step * 2)
  const dy = (terrainElevation(x, y + step) - terrainElevation(x, y - step)) / (step * 2)
  return Math.hypot(dx, dy) * 100
}

export interface SlopeBand {
  id: 'flat' | 'gentle' | 'moderate' | 'steep' | 'severe'
  label: string
  max: number
  color: string
  soft: string
  description: string
}

/**
 * 坡度分级只用于地图可视化，不代表普遍适用的安全标准。
 * 是否适合通行以用户当前设置的坡度上限和路线硬约束为准。
 */
export const SLOPE_BANDS: readonly SlopeBand[] = [
  { id: 'flat', label: '平缓', max: 1, color: '#2f9b84', soft: '#d9f2ea', description: '0–1%' },
  { id: 'gentle', label: '缓坡', max: 2.5, color: '#78a84b', soft: '#e5f0d2', description: '1–2.5%' },
  { id: 'moderate', label: '中坡', max: 4.5, color: '#d2a02c', soft: '#f8edcf', description: '2.5–4.5%' },
  { id: 'steep', label: '陡坡', max: 6.5, color: '#d9772e', soft: '#fae3d4', description: '4.5–6.5%' },
  { id: 'severe', label: '较陡', max: Infinity, color: '#b84a45', soft: '#f8dedc', description: '> 6.5%' },
]

export function slopeBand(percent: number): SlopeBand {
  return SLOPE_BANDS.find((band) => percent <= band.max) ?? SLOPE_BANDS[SLOPE_BANDS.length - 1]
}

export function slopeColor(percent: number) {
  return slopeBand(percent).color
}

export const SLOPE_LIMITS = [2, 3, 4, 5, 6.5, 8.5] as const

export function formatElevation(value: number, digits = 1) {
  return `${value.toFixed(digits)} m`
}

export function formatGrade(value: number) {
  return `${value.toFixed(1)}%`
}

export const TERRAIN_DISCLAIMER = '地形高度按视觉倍率适度夸张；坡度与高程剖面使用模拟高程计算。'
