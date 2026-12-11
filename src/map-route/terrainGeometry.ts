import { CAMPUS_VIEWBOX } from '../data/campus.ts'
import { TERRAIN_VISUAL_SCALE, terrainElevation, terrainGradient } from './terrainData.ts'

export const TERRAIN_GRID = { cols: 44, rows: 30 }

export interface TerrainCell {
  col: number
  row: number
  points: { x: number; y: number; elevation: number }[]
  elevation: number
  gradient: number
  /** 西北光源下的地形明暗系数 */
  shade: number
  fill: string
  line: string
}

export interface TerrainContour {
  level: number
  segments: { x1: number; y1: number; x2: number; y2: number }[]
}

const cellW = CAMPUS_VIEWBOX.width / TERRAIN_GRID.cols
const cellH = CAMPUS_VIEWBOX.height / TERRAIN_GRID.rows

function mix(a: number, b: number, t: number) {
  return a + (b - a) * t
}

function rgb([r, g, b]: [number, number, number]) {
  return `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)})`
}

const LOW = [215, 226, 204] as [number, number, number]
const MID = [194, 211, 179] as [number, number, number]
const HIGH = [170, 192, 156] as [number, number, number]
const WARM = [188, 195, 165] as [number, number, number]

/** 供 2D 和 3D 共用的地形单元、等高线与光照色。 */
export const terrainCells: TerrainCell[] = (() => {
  const cells: TerrainCell[] = []
  for (let row = 0; row < TERRAIN_GRID.rows; row++) {
    for (let col = 0; col < TERRAIN_GRID.cols; col++) {
      const x = col * cellW
      const y = row * cellH
      const points = [
        { x, y, elevation: terrainElevation(x, y) },
        { x: x + cellW, y, elevation: terrainElevation(x + cellW, y) },
        { x: x + cellW, y: y + cellH, elevation: terrainElevation(x + cellW, y + cellH) },
        { x, y: y + cellH, elevation: terrainElevation(x, y + cellH) },
      ]
      const cx = x + cellW / 2
      const cy = y + cellH / 2
      const elevation = terrainElevation(cx, cy)
      const gradient = terrainGradient(cx, cy, 5)
      // 高程梯度以视觉倍率放大后再参与 hillshade，否则真实校园尺度下几乎全平。
      const exaggerate = TERRAIN_VISUAL_SCALE * 2.2
      const dx = (terrainElevation(cx + 4, cy) - terrainElevation(cx - 4, cy)) / 8 * exaggerate
      const dy = (terrainElevation(cx, cy + 4) - terrainElevation(cx, cy - 4)) / 8 * exaggerate
      const nx = -dx
      const ny = -dy
      const normalLength = Math.hypot(nx, ny, 1)
      const light = (nx * -0.55 + ny * -0.7 + 0.78) / (normalLength * Math.hypot(0.55, 0.7, 0.78))
      const shade = Math.min(1.16, Math.max(0.62, 0.8 + light * 0.34))
      const t = Math.min(1, elevation / 11)
      const base = t < 0.55
        ? [mix(LOW[0], MID[0], t / 0.55), mix(LOW[1], MID[1], t / 0.55), mix(LOW[2], MID[2], t / 0.55)]
        : [mix(MID[0], HIGH[0], (t - 0.55) / 0.45), mix(MID[1], HIGH[1], (t - 0.55) / 0.45), mix(MID[2], HIGH[2], (t - 0.55) / 0.45)]
      const warmth = Math.min(0.18, gradient / 90)
      const color = rgb([
        mix(base[0], WARM[0], warmth),
        mix(base[1], WARM[1], warmth),
        mix(base[2], WARM[2], warmth),
      ])
      cells.push({
        col,
        row,
        points,
        elevation,
        gradient,
        shade,
        fill: color,
        line: 'rgba(85, 112, 91, 0.08)',
      })
    }
  }
  return cells
})()

function interpolate(
  x1: number, y1: number, v1: number,
  x2: number, y2: number, v2: number,
  level: number,
) {
  const t = (level - v1) / (v2 - v1 || 1)
  return { x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t }
}

function gridElevation(col: number, row: number) {
  return terrainElevation(col * cellW, row * cellH)
}

/** Marching squares，仅生成细等高线，不做复杂路径合并。 */
export const terrainContours: TerrainContour[] = (() => {
  const levels = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
  return levels.map((level) => {
    const segments: TerrainContour['segments'] = []
    for (let row = 0; row < TERRAIN_GRID.rows; row++) {
      for (let col = 0; col < TERRAIN_GRID.cols; col++) {
        const x = col * cellW
        const y = row * cellH
        const corners = [
          { x, y, v: gridElevation(col, row) },
          { x: x + cellW, y, v: gridElevation(col + 1, row) },
          { x: x + cellW, y: y + cellH, v: gridElevation(col + 1, row + 1) },
          { x, y: y + cellH, v: gridElevation(col, row + 1) },
        ]
        const crossings: { x: number; y: number }[] = []
        for (let index = 0; index < 4; index++) {
          const a = corners[index]
          const b = corners[(index + 1) % 4]
          if ((a.v < level && b.v >= level) || (b.v < level && a.v >= level)) {
            crossings.push(interpolate(a.x, a.y, a.v, b.x, b.y, b.v, level))
          }
        }
        if (crossings.length >= 2) {
          segments.push({
            x1: crossings[0].x, y1: crossings[0].y,
            x2: crossings[1].x, y2: crossings[1].y,
          })
        }
        if (crossings.length === 4) {
          segments.push({
            x1: crossings[2].x, y1: crossings[2].y,
            x2: crossings[3].x, y2: crossings[3].y,
          })
        }
      }
    }
    return { level, segments }
  })
})()

/** 3D 地形单元的光照色，按西北光源对地形法线做简易 hillshade。 */
export function terrainShadeColor(cell: TerrainCell) {
  const t = Math.min(1, cell.elevation / 11)
  const slope = Math.min(1, cell.gradient / 14)
  const base = t < 0.55
    ? [mix(197, 181, t / 0.55), mix(211, 199, t / 0.55), mix(184, 166, t / 0.55)]
    : [mix(181, 158, (t - 0.55) / 0.45), mix(199, 181, (t - 0.55) / 0.45), mix(166, 146, (t - 0.55) / 0.45)]
  const shade = Math.min(1.1, cell.shade + (0.9 - slope) * 0.06)
  return rgb([base[0] * shade, base[1] * shade, base[2] * shade])
}

export function terrainHeightToScene(elevation: number) {
  return elevation * TERRAIN_VISUAL_SCALE
}

export function terrainCellPolygon(cell: TerrainCell) {
  return cell.points
}
