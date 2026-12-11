import { CAMPUS_VIEWBOX } from '../data/campus.ts'
import { terrainElevation } from './terrainData.ts'
import { terrainHeightToScene } from './terrainGeometry.ts'

export interface Cam3D {
  yaw: number
  tilt: number
  zoom: number
  panX: number
  panY: number
}

export interface SceneSize {
  w: number
  h: number
}

export interface ProjectedPoint {
  x: number
  y: number
  ry: number
  s: number
}

const CX = CAMPUS_VIEWBOX.width / 2
const CY = CAMPUS_VIEWBOX.height / 2
const PERS = 0.00017
const FIT_WIDTH = 1430
const FIT_HEIGHT = 860

export function projectionScale(cam: Cam3D, size: SceneSize) {
  return Math.min(Math.max(size.w, 1) / FIT_WIDTH, Math.max(size.h, 1) / FIT_HEIGHT) * cam.zoom
}

export function projectScene(
  cam: Cam3D,
  size: SceneSize,
  x: number,
  y: number,
  z = 0,
): ProjectedPoint {
  const W = Math.max(size.w, 1)
  const H = Math.max(size.h, 1)
  const scale = projectionScale(cam, size)
  const cosY = Math.cos(cam.yaw)
  const sinY = Math.sin(cam.yaw)
  const cosT = Math.cos(cam.tilt)
  const sinT = Math.sin(cam.tilt)
  const originX = W / 2 + cam.panX
  const originY = H / 2 - H * 0.015 + cam.panY
  const dx = x - CX
  const dy = y - CY
  const rx = dx * cosY - dy * sinY
  const ry = dx * sinY + dy * cosY
  const s = 1 + ry * sinT * PERS
  return {
    x: originX + rx * scale * s,
    y: originY + (ry * cosT - z * sinT) * scale * s,
    ry,
    s: scale * s,
  }
}

export function terrainSceneZ(x: number, y: number, extra = 0) {
  return terrainHeightToScene(terrainElevation(x, y)) + extra
}

/** 将某个校园平面点平移到视口中心，同时可调整缩放。 */
export function focusCamera(cam: Cam3D, size: SceneSize, x: number, y: number, zoom = cam.zoom): Cam3D {
  const zoomed = { ...cam, zoom }
  const point = projectScene(zoomed, size, x, y, terrainSceneZ(x, y))
  return {
    ...zoomed,
    panX: zoomed.panX + (Math.max(size.w, 1) / 2 - point.x),
    panY: zoomed.panY + (Math.max(size.h, 1) / 2 - point.y),
  }
}
