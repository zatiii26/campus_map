import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  BUILDING_MAP,
  BUILDING_TONES,
  BUILDINGS,
  CAMPUS_BOUNDARY,
  CAMPUS_LABELS,
  CAMPUS_VIEWBOX,
  COURTYARDS,
  COURTS,
  ENTRY_PLAZAS,
  GARDEN_BEDS,
  GATES,
  LAWNS,
  PLAZA,
  RETAINING_WALLS,
  SKYBRIDGES,
  TREES,
  type PlanPoint,
} from '../data/campus'
import { CATEGORY_MAP, type Facility } from '../data/types'
import { Icon, ICON_PATHS } from './Icon'
import { Map3DScene } from './Map3DScene'
import { parseRelief, reliefNames, reliefOptions } from '../map-webgl/relief'
import type { CampusWebGLHandle } from '../map-webgl/CampusWebGLRenderer'
import { RouteMapTargets, RouteOverlay, type MapRouteDisplay, type MapRoutePicking } from '../map-route/RouteOverlay'
import { CampusRoadLayer, type MapAnalysisMode } from '../map-route/CampusRoadLayer'
import { TerrainGround2D } from '../map-route/TerrainLayer'
import { ReachabilityOverlay, REACHABILITY_STATUS_META } from '../map-route/ReachabilityOverlay'
import type { ReachabilityAnalysis } from '../map-route/reachability'
import { SLOPE_BANDS, TERRAIN_VISUAL_SCALE, terrainElevation } from '../map-route/terrainData'
import { focusCamera, type Cam3D } from '../map-route/sceneProjection'
import { buildingFootprint, buildingLabelPoint, insetPolygon, closestEdgeOnPolygon, polygonPointsAttribute, polygonCentroid } from '../map-route/campusShapes'
import { routeNodesById } from '../map-route/campusRoadGraph'
import { facilityRouteAccess } from '../map-route/routeAccess'

interface MapCanvasProps {
  facilities: Facility[]
  activeId: string | null
  onSelect: (id: string) => void
  onOpenDetail: (id: string) => void
  campus: string
  campuses: string[]
  onCampusChange: (value: string) => void
  mode: MapAnalysisMode
  routeDisplay?: MapRouteDisplay
  routePicking?: MapRoutePicking
  reachability?: ReachabilityAnalysis
  focusedEdgeId?: string | null
  focusRequest?: MapFocusRequest | null
  slopeLimit?: number | null
}

export interface MapFocusRequest {
  x: number
  y: number
  zoom?: number
  nonce: number
}

const WebGLRenderer = lazy(() =>
  import('../map-webgl/CampusWebGLRenderer').then((module) => ({ default: module.CampusWebGLRenderer })),
)

const { width: VB_W, height: VB_H } = CAMPUS_VIEWBOX
const MIN_K = 0.86
const MAX_K = 3

const TILT_3D = (41 * Math.PI) / 180
const TILT_MIN = (26 * Math.PI) / 180
const TILT_MAX = (76 * Math.PI) / 180
const YAW_3D = (-18 * Math.PI) / 180
const CAM3D_DEFAULT: Cam3D = { yaw: YAW_3D, tilt: TILT_3D, zoom: 1.04, panX: 0, panY: 0 }
const routeStateLabels = {
  browse: '', planning: '请选择起点与终点', guidance: '当前路线',
  rerouted: '路线已更新', unavailable: '当前没有可行路线',
}

function ellipsePoints(cx: number, cy: number, rx: number, ry: number, count = 36): PlanPoint[] {
  return Array.from({ length: count }, (_, index) => {
    const angle = index / count * Math.PI * 2
    return { x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) }
  })
}

function wallPlanPolygon(top: readonly PlanPoint[], bottom: readonly PlanPoint[]) {
  return [...top, ...[...bottom].reverse()]
}

const ENTRANCE_NODES = [...routeNodesById.values()].filter((node) => node.buildingId && BUILDING_MAP[node.buildingId])

const modeHints: Record<MapAnalysisMode, string> = {
  facilities: '拖动旋转视角 · 上下拖动调整俯仰 · Shift+拖动平移',
  route: '拖动旋转视角 · 点击起终点 · 滚轮缩放',
  slope: '颜色表示模拟坡度 · 标注为关键坡段',
  access: '绿色可达 · 黄色条件可达 · 红色不可达',
}

const flatHints: Record<MapAnalysisMode, string> = {
  facilities: '拖动平移 · 滚轮缩放 · 双击放大',
  route: '点击起终点 · 滚轮缩放 · 双击放大',
  slope: '颜色表示模拟坡度 · 标注为关键坡段',
  access: '绿色可达 · 黄色条件可达 · 红色不可达',
}

export function MapCanvas({
  facilities,
  activeId,
  onSelect,
  onOpenDetail,
  campus,
  campuses,
  onCampusChange,
  mode,
  routeDisplay,
  routePicking,
  reachability,
  focusedEdgeId,
  focusRequest,
  slopeLimit = null,
}: MapCanvasProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const campusToolbarRef = useRef<HTMLDetailsElement>(null)
  const [size, setSize] = useState({ w: 900, h: 620 })
  const [viewportW, setViewportW] = useState(() =>
    typeof window === 'undefined' ? 1280 : window.innerWidth,
  )
  const compact = viewportW < 700
  const [view, setView] = useState(() => {
    const narrow = typeof window !== 'undefined' && window.innerWidth < 700
    const k = narrow ? 1.24 : 0.94
    return { k, x: (VB_W * (1 - k)) / 2, y: (VB_H * (1 - k)) / 2 }
  })
  const [hovered, setHovered] = useState<string | null>(null)
  const drag = useRef<{
    px: number
    py: number
    vx: number
    vy: number
    yaw: number
    tilt: number
    panX: number
    panY: number
    moved: boolean
  } | null>(null)

  /* ---------- 2D / 3D 视图切换 ---------- */
  const [mode2d, setMode2d] = useState<'2d' | '3d'>(() => {
    const requested = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('view')
    return requested === '3d' ? '3d' : '2d'
  })
  const [visible, setVisible] = useState<'2d' | '3d'>(() => {
    const requested = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('view')
    return requested === '3d' ? '3d' : '2d'
  })
  const webglSupported = useMemo(() => {
    if (typeof document === 'undefined') return false
    try {
      const canvas = document.createElement('canvas')
      const context = canvas.getContext('webgl2')
      context?.getExtension('WEBGL_lose_context')?.loseContext()
      return Boolean(context)
    } catch { return false }
  }, [])
  const [rendererMode, setRendererMode] = useState<'webgl' | 'svg'>(() => {
    const requested = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('renderer')
    if (requested === 'svg') return 'svg'
    return webglSupported ? 'webgl' : 'svg'
  })
  const [relief, setRelief] = useState(() => parseRelief(new URLSearchParams(window.location.search).get('relief')))
  const [webglLabels, setWebglLabels] = useState(() =>
    typeof window === 'undefined' ? true : new URLSearchParams(window.location.search).get('labels') !== '0',
  )
  const [webglMarkers] = useState(() =>
    typeof window === 'undefined' ? true : new URLSearchParams(window.location.search).get('markers') !== '0',
  )
  const [debugRoads] = useState(() =>
    typeof window === 'undefined' ? false : new URLSearchParams(window.location.search).get('debug') === 'roads',
  )
  const [webglFallback, setWebglFallback] = useState<string | null>(null)
  const webglRef = useRef<CampusWebGLHandle>(null)
  const needsRouteOverview = compact && Boolean(routeDisplay?.selected || routePicking)
  const [cam, setCam] = useState<Cam3D>(CAM3D_DEFAULT)
  const tweenRef = useRef<number | null>(null)
  const focusTweenRef = useRef<number | null>(null)
  const camRef = useRef(cam)
  camRef.current = cam
  const viewRef = useRef(view)
  viewRef.current = view
  const focusNonce = useRef(0)

  const animateTilt = useCallback((to: number, done?: () => void) => {
    if (tweenRef.current) cancelAnimationFrame(tweenRef.current)
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) {
      setCam((c) => ({ ...c, tilt: to }))
      done?.()
      return
    }
    const start = performance.now()
    const from = camRef.current.tilt
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 460)
      const eased = 1 - Math.pow(1 - t, 3)
      setCam((c) => ({ ...c, tilt: from + (to - from) * eased }))
      if (t < 1) {
        tweenRef.current = requestAnimationFrame(step)
      } else {
        tweenRef.current = null
        done?.()
      }
    }
    tweenRef.current = requestAnimationFrame(step)
  }, [])

  const switchMode = useCallback(
    (next: '2d' | '3d') => {
      if (next === mode2d) return
      setMode2d(next)
      if (next === '3d') {
        setVisible('3d')
        animateTilt(TILT_3D)
      } else {
        animateTilt(0, () => {
          setVisible('2d')
          const k = compact ? 1.18 : 0.94
          setView({ k, x: (VB_W * (1 - k)) / 2, y: (VB_H * (1 - k)) / 2 })
        })
      }
    },
    [mode2d, animateTilt],
  )

  useEffect(() => () => {
    if (tweenRef.current) cancelAnimationFrame(tweenRef.current)
    if (focusTweenRef.current) cancelAnimationFrame(focusTweenRef.current)
  }, [])

  useEffect(() => {
    if (needsRouteOverview) setView({ k: 1, x: 0, y: 0 })
  }, [needsRouteOverview])

  useEffect(() => {
    const onResize = () => setViewportW(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      setSize({ w: el.clientWidth, h: el.clientHeight })
    })
    ro.observe(el)
    setSize({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])

  const unit = useMemo(() => {
    if (!size.w || !size.h) return 1
    return Math.min(size.w / VB_W, size.h / VB_H)
  }, [size])

  const clampView = useCallback((k: number, x: number, y: number) => {
    const kk = Math.min(MAX_K, Math.max(MIN_K, k))
    const minX = VB_W * (1 - kk)
    const minY = VB_H * (1 - kk)
    return {
      k: kk,
      x: Math.min(0, Math.max(minX, x)),
      y: Math.min(0, Math.max(minY, y)),
    }
  }, [])

  const zoomAt = useCallback(
    (factor: number, px: number, py: number) => {
      setView((v) => {
        const k2 = Math.min(MAX_K, Math.max(MIN_K, v.k * factor))
        if (k2 === v.k) return v
        return clampView(k2, px * v.k + v.x - px * k2, py * v.k + v.y - py * k2)
      })
    },
    [clampView],
  )

  const viewCenterRef = useRef({ x: VB_W / 2, y: VB_H / 2 })
  viewCenterRef.current = {
    x: (VB_W / 2 - view.x) / view.k,
    y: (VB_H / 2 - view.y) / view.k,
  }
  /* 从路线步骤或通达性列表定位地图，带克制的镜头过渡 */
  useEffect(() => {
    if (!focusRequest || !focusRequest.nonce || focusRequest.nonce === focusNonce.current) return
    focusNonce.current = focusRequest.nonce
    if (focusTweenRef.current) cancelAnimationFrame(focusTweenRef.current)
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (mode2d === '3d' && rendererMode === 'webgl') {
      // WebGLRenderer 通过 focusRequest prop 自行处理，避免双重动画。
      return
    }
    if (mode2d === '3d') {
      const from = { ...camRef.current }
      const to = focusCamera(from, size, focusRequest.x, focusRequest.y, focusRequest.zoom ?? 1.4)
      if (reduce) {
        setCam(to)
        return
      }
      const start = performance.now()
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / 520)
        const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
        setCam({
          yaw: from.yaw + (to.yaw - from.yaw) * eased,
          tilt: from.tilt + (to.tilt - from.tilt) * eased,
          zoom: from.zoom + (to.zoom - from.zoom) * eased,
          panX: from.panX + (to.panX - from.panX) * eased,
          panY: from.panY + (to.panY - from.panY) * eased,
        })
        focusTweenRef.current = t < 1 ? requestAnimationFrame(step) : null
      }
      focusTweenRef.current = requestAnimationFrame(step)
      return
    }

    const from = { ...viewRef.current }
    const k = focusRequest.zoom ?? 1.7
    const to = clampView(k, VB_W / 2 - focusRequest.x * k, VB_H / 2 - focusRequest.y * k)
    if (reduce) {
      setView(to)
      return
    }
    const start = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 480)
      const eased = 1 - Math.pow(1 - t, 3)
      setView({
        k: from.k + (to.k - from.k) * eased,
        x: from.x + (to.x - from.x) * eased,
        y: from.y + (to.y - from.y) * eased,
      })
      focusTweenRef.current = t < 1 ? requestAnimationFrame(step) : null
    }
    focusTweenRef.current = requestAnimationFrame(step)
  }, [focusRequest, mode2d, size, clampView])


  const zoomCenter = useCallback(
    (factor: number) => {
      if (mode2d === '3d') {
        if (rendererMode === 'webgl') {
          webglRef.current?.zoomBy(factor)
          return
        }
        setCam((c) => ({ ...c, zoom: Math.min(3.2, Math.max(0.55, c.zoom * factor)) }))
        return
      }
      zoomAt(factor, viewCenterRef.current.x, viewCenterRef.current.y)
    },
    [mode2d, zoomAt],
  )

  const toContent = useCallback(
    (clientX: number, clientY: number) => {
      const el = stageRef.current
      if (!el) return { x: VB_W / 2, y: VB_H / 2 }
      const rect = el.getBoundingClientRect()
      const offsetX = (rect.width - VB_W * unit) / 2
      const offsetY = (rect.height - VB_H * unit) / 2
      const sx = (clientX - rect.left - offsetX) / unit
      const sy = (clientY - rect.top - offsetY) / unit
      return { x: (sx - view.x) / view.k, y: (sy - view.y) / view.k }
    },
    [unit, view.x, view.y, view.k],
  )

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (event: WheelEvent) => {
      if (mode2d === '3d' && rendererMode === 'webgl') return
      event.preventDefault()
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12
      if (mode2d === '3d') {
        if (rendererMode === 'webgl') {
          webglRef.current?.zoomBy(factor)
          return
        }
        setCam((c) => ({ ...c, zoom: Math.min(3.2, Math.max(0.55, c.zoom * factor)) }))
        return
      }
      const rect = el.getBoundingClientRect()
      const offsetX = (rect.width - VB_W * unit) / 2
      const offsetY = (rect.height - VB_H * unit) / 2
      const sx = (event.clientX - rect.left - offsetX) / unit
      const sy = (event.clientY - rect.top - offsetY) / unit
      setView((v) => {
        const k2 = Math.min(MAX_K, Math.max(MIN_K, v.k * factor))
        if (k2 === v.k) return v
        const px = (sx - v.x) / v.k
        const py = (sy - v.y) / v.k
        return clampView(k2, px * v.k + v.x - px * k2, py * v.k + v.y - py * k2)
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [unit, clampView, mode2d, rendererMode])

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (mode2d === '3d' && rendererMode === 'webgl') return
    if (event.button !== 0 && event.pointerType === 'mouse') return
    const target = event.target as Element
    if (target.closest('[data-no-drag="true"]')) return
    if (focusTweenRef.current) {
      cancelAnimationFrame(focusTweenRef.current)
      focusTweenRef.current = null
    }
    drag.current = {
      px: event.clientX,
      py: event.clientY,
      vx: view.x,
      vy: view.y,
      yaw: cam.yaw,
      tilt: cam.tilt,
      panX: cam.panX,
      panY: cam.panY,
      moved: false,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (mode2d === '3d' && rendererMode === 'webgl') return
    const d = drag.current
    if (!d) return
    const dx = event.clientX - d.px
    const dy = event.clientY - d.py
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) d.moved = true
    if (mode2d === '3d') {
      if (event.shiftKey) {
        setCam((c) => ({ ...c, panX: d.panX + dx, panY: d.panY + dy }))
        return
      }
      const yaw = d.yaw + dx * 0.0075
      const tilt = Math.min(TILT_MAX, Math.max(TILT_MIN, d.tilt - dy * 0.0042))
      setCam((c) => ({ ...c, yaw, tilt }))
      return
    }
    setView((v) => clampView(v.k, d.vx + dx / (unit * v.k), d.vy + dy / (unit * v.k)))
  }

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (mode2d === '3d' && rendererMode === 'webgl') return
    if (drag.current) {
      const wasMoved = drag.current.moved
      drag.current = null
      if (wasMoved) document.body.dataset.justDragged = '1'
      window.setTimeout(() => delete document.body.dataset.justDragged, 0)
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  const resetView = useCallback(() => {
    if (mode2d === '3d') {
      if (rendererMode === 'webgl') {
        webglRef.current?.reset()
        return
      }
      setCam({ yaw: YAW_3D, tilt: TILT_3D, zoom: CAM3D_DEFAULT.zoom, panX: 0, panY: 0 })
      return
    }
    const k = compact && !needsRouteOverview ? 1.18 : 0.94
    setView({ k, x: (VB_W * (1 - k)) / 2, y: (VB_H * (1 - k)) / 2 })
  }, [compact, mode2d, needsRouteOverview, rendererMode])

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = 60
    if (mode2d === '3d' && rendererMode === 'webgl') {
      if (event.key === 'Escape' && routePicking) { event.preventDefault(); routePicking.onCancel(); return }
      if (event.key === '+' || event.key === '=') { event.preventDefault(); webglRef.current?.zoomBy(1.25); return }
      if (event.key === '-' || event.key === '_') { event.preventDefault(); webglRef.current?.zoomBy(1 / 1.25); return }
      if (event.key === '0') { event.preventDefault(); webglRef.current?.reset(); return }
    }
    if (event.key === 'Escape' && routePicking) {
      event.preventDefault()
      routePicking.onCancel()
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault()
      zoomCenter(1.25)
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault()
      zoomCenter(1 / 1.25)
    } else if (event.key === '0') {
      event.preventDefault()
      resetView()
    } else if (event.key.startsWith('Arrow') && mode2d === '3d') {
      event.preventDefault()
      setCam((c) => {
        if (event.key === 'ArrowLeft') return { ...c, yaw: c.yaw - 0.14 }
        if (event.key === 'ArrowRight') return { ...c, yaw: c.yaw + 0.14 }
        if (event.key === 'ArrowUp') return { ...c, tilt: Math.min(TILT_MAX, c.tilt + 0.08) }
        return { ...c, tilt: Math.max(TILT_MIN, c.tilt - 0.08) }
      })
    } else if (event.key.startsWith('Arrow')) {
      event.preventDefault()
      const dx = event.key === 'ArrowLeft' ? step : event.key === 'ArrowRight' ? -step : 0
      const dy = event.key === 'ArrowUp' ? step : event.key === 'ArrowDown' ? -step : 0
      setView((v) => clampView(v.k, v.x + dx * v.k, v.y + dy * v.k))
    }
  }

  const handleMarkerClick = (id: string) => {
    if (document.body.dataset.justDragged === '1') return
    onSelect(id)
    onOpenDetail(id)
  }

  const markerScale = 1 / Math.max(unit * view.k, 0.0001)
  const rOuter = compact ? 8.5 : size.h < 520 ? 8 : size.h < 620 ? 9.5 : 10.8
  const rBody = rOuter - 2.5
  const rRing = rOuter + 3
  const rHalo = rOuter + 5
  const glyph = (rBody * 2) / 24
  const showAuxLabels = mode === 'slope' || mode === 'access'

  const markerPositions = useMemo(() => {
    const step = Math.round((rOuter + 3) * 2)
    const offsets = [
      [0, 0], [step, 0], [-step, 0], [0, -step], [0, step],
      [step * 0.8, step * 0.8], [-step * 0.8, step * 0.8], [step * 0.8, -step * 0.8],
    ]
    const used = new Map<string, number>()
    const positions = new Map<string, { x: number; y: number; indoor: boolean }>()
    for (const facility of facilities) {
      const building = Object.values(BUILDING_MAP).find((candidate) => candidate.name === facility.building)
      const inside = Boolean(building &&
        facility.x >= building.x - 2 && facility.x <= building.x + building.w + 2 &&
        facility.y >= building.y - 2 && facility.y <= building.y + building.h + 2)
      const access = facilityRouteAccess[facility.id]
      const entrance = inside && access ? routeNodesById.get(access.nodeId) : undefined
      const anchor = entrance ?? facility
      const key = `${anchor.x}-${anchor.y}`
      const count = used.get(key) ?? 0
      used.set(key, count + 1)
      const offset = offsets[count % offsets.length]
      positions.set(facility.id, {
        x: anchor.x + offset[0],
        y: anchor.y + offset[1],
        indoor: Boolean(entrance),
      })
    }
    return positions
  }, [facilities, rOuter])

  const ordered = useMemo(() => {
    const list = [...facilities]
    if (!activeId) return list
    return [...list.filter((f) => f.id !== activeId), ...list.filter((f) => f.id === activeId)]
  }, [facilities, activeId])

  return (
    <div className={`map-shell${mode2d === '3d' ? ' map-shell--3d' : ''}`} data-route-state={routeDisplay?.state ?? 'browse'} data-map-mode={mode} data-view={mode2d} data-renderer={mode2d === '3d' ? rendererMode : 'svg2d'}>
      <div
        ref={stageRef}
        id="campus-map-stage"
        className="map-stage"
        role="application"
        aria-label={
          mode2d === '3d'
            ? '校园无障碍数字孪生立体地图。拖动旋转视角，上下拖动调整俯仰，Shift 加拖动平移，滚轮缩放，Tab 键浏览设施，回车查看详情。'
            : '校园无障碍设施平面地图。使用 Tab 键依次浏览设施，方向键平移，加减号缩放，回车查看详情。'
        }
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
        onDoubleClick={(event) => {
          if (mode2d === '3d') {
            zoomCenter(1.4)
            return
          }
          const point = toContent(event.clientX, event.clientY)
          zoomAt(1.4, point.x, point.y)
        }}
      >
        {size.w > 0 && visible === '3d' && (
          <div className="map-layer map-layer--3d" data-on={visible === '3d'} aria-hidden={visible !== '3d'}>
            {rendererMode === 'webgl' ? (
              <Suspense fallback={<div style={{ position: 'absolute', inset: 0, display: 'grid', placeContent: 'center', color: '#5b6f68', fontSize: 12, background: '#eef3f2' }}>正在加载三维地图…</div>}>
              <WebGLRenderer
                ref={webglRef}
                relief={relief}
                facilities={facilities}
                activeId={activeId}
                onSelect={onSelect}
                onOpenDetail={handleMarkerClick}
                mode={mode}
                routeDisplay={routeDisplay}
                routePicking={routePicking}
                reachability={reachability}
                focusedEdgeId={focusedEdgeId}
                focusRequest={focusRequest}
                slopeLimit={slopeLimit}
                labels={webglLabels}
                markers={webglMarkers}
                debugRoads={debugRoads}
                active={visible === '3d'}
                onFallback={(reason) => {
                  setWebglFallback(reason)
                  setRendererMode('svg')
                }}
              />
              </Suspense>
            ) : (
              <Map3DScene
                facilities={facilities}
                activeId={activeId}
                hovered={hovered}
                cam={cam}
                size={size}
                compact={compact}
                mode={mode}
                onSelect={onSelect}
                onOpenDetail={handleMarkerClick}
                onHover={setHovered}
                routeDisplay={routeDisplay}
                routePicking={routePicking}
                routeTargetsActive={visible === '3d'}
                reachability={reachability}
                focusedEdgeId={focusedEdgeId}
                slopeLimit={slopeLimit}
              />
            )}
          </div>
        )}
        <svg
          className="map-svg map-layer map-layer--2d"
          data-on={visible === '2d'}
          aria-hidden={visible !== '2d'}
          viewBox={`0 0 ${VB_W} ${VB_H}`}
          preserveAspectRatio="xMidYMid meet"
          style={{ pointerEvents: visible === '2d' ? 'auto' : 'none' }}
        >
          <defs>
            <pattern id="map-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M0 0h40v40H0z" fill="none" stroke="rgba(16,26,24,0.04)" strokeWidth="1" />
            </pattern>
            <linearGradient id="plaza-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#f6f7f1" />
              <stop offset="1" stopColor="#e9ede4" />
            </linearGradient>
            <filter id="building-shadow-2d" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#1d332c" floodOpacity="0.14" />
            </filter>
            <pattern id="roof-hatch-2d" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="9" stroke="rgba(37,58,46,0.12)" strokeWidth="0.7" />
            </pattern>
            <pattern id="wall-hatch-2d" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="7" stroke="rgba(82,70,50,0.34)" strokeWidth="0.8" />
            </pattern>
          </defs>

          <rect className="map-paper" x="0" y="0" width={VB_W} height={VB_H} />
          <rect x="0" y="0" width={VB_W} height={VB_H} fill="url(#map-grid)" />

          <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
            <rect
              x={CAMPUS_BOUNDARY.x} y={CAMPUS_BOUNDARY.y}
              width={CAMPUS_BOUNDARY.w} height={CAMPUS_BOUNDARY.h}
              rx={CAMPUS_BOUNDARY.rx}
              fill="#e6ebdc" stroke="#c9d5c4" strokeWidth="1.4"
            />
            <TerrainGround2D showLabels={showAuxLabels} />

            {LAWNS.map((lawn, index) => (
              <rect
                key={index}
                className={lawn.alt ? 'map-lawn-2' : 'map-lawn'}
                x={lawn.x} y={lawn.y} width={lawn.w} height={lawn.h} rx={lawn.rx ?? 18}
                opacity="0.28"
              />
            ))}

            {COURTYARDS.map((courtyard) => {
              const center = polygonCentroid(courtyard.points)
              return (
                <g key={courtyard.id} className="campus-courtyard" data-paving={courtyard.paving}>
                  <polygon points={polygonPointsAttribute(courtyard.points)} />
                  <circle cx={center.x - 10} cy={center.y} r="4.5" />
                  <circle cx={center.x + 8} cy={center.y + 5} r="3.8" />
                </g>
              )
            })}

            {ENTRY_PLAZAS.map((plaza) => (
              <g key={plaza.id} className="entry-plaza">
                <ellipse cx={plaza.cx} cy={plaza.cy} rx={plaza.rx} ry={plaza.ry} />
                <ellipse cx={plaza.cx} cy={plaza.cy} rx={plaza.rx - 5} ry={plaza.ry - 5} />
              </g>
            ))}

            {COURTS.map((court) => (
              <g key={`${court.type}-${court.x}`} data-kind={court.type}>
                {court.type === 'track' ? (
                  <>
                    <rect x={court.x} y={court.y} width={court.w} height={court.h} rx={court.h / 2} fill="#c9b79b" stroke="#ab9678" strokeWidth="1.4" />
                    <rect x={court.x + 8} y={court.y + 8} width={court.w - 16} height={court.h - 16} rx={(court.h - 16) / 2} fill="#9eb58f" />
                    <ellipse cx={court.x + court.w / 2} cy={court.y + court.h / 2} rx={court.w * 0.24} ry={court.h * 0.2} fill="none" stroke="#e7e0d2" strokeWidth="1.2" />
                  </>
                ) : (
                  <>
                    <rect
                      x={court.x} y={court.y} width={court.w} height={court.h} rx={court.type === 'water' ? 24 : 8}
                      fill={court.type === 'water' ? '#b7d6da' : '#d7e2ce'}
                      stroke={court.type === 'water' ? '#99bcc2' : '#c5d2bc'}
                      strokeWidth="1.2"
                    />
                    {court.type === 'court' && (
                      <line x1={court.x + court.w / 2} y1={court.y + 6} x2={court.x + court.w / 2} y2={court.y + court.h - 6} stroke="#bccbb3" />
                    )}
                    {court.type === 'water' && (
                      <path d={`M${court.x + 14} ${court.y + 20}q14 -7 28 0t28 0t28 0`} fill="none" stroke="#97b9bf" strokeWidth="1.2" />
                    )}
                  </>
                )}
              </g>
            ))}

            {GARDEN_BEDS.map((bed, index) => (
              <g key={`garden-${index}`} className="garden-bed" data-tone={bed.tone}>
                <ellipse cx={bed.cx} cy={bed.cy} rx={bed.rx} ry={bed.ry} />
                <circle cx={bed.cx - bed.rx * 0.35} cy={bed.cy - bed.ry * 0.18} r={bed.rx * 0.17} />
                <circle cx={bed.cx + bed.rx * 0.28} cy={bed.cy + bed.ry * 0.2} r={bed.rx * 0.14} />
              </g>
            ))}

            {RETAINING_WALLS.map((wall) => (
              <g key={wall.id} className="retaining-wall">
                <polygon className="retaining-wall__base" points={polygonPointsAttribute(wallPlanPolygon(wall.top, wall.bottom))} />
                <polygon className="retaining-wall__hatch" points={polygonPointsAttribute(wallPlanPolygon(wall.top, wall.bottom))} fill="url(#wall-hatch-2d)" />
                <polyline points={polygonPointsAttribute(wall.top)} />
              </g>
            ))}

            <circle cx={PLAZA.cx} cy={PLAZA.cy} r={PLAZA.outer} fill="#e8ede2" stroke="#d4dccd" />
            <circle cx={PLAZA.cx} cy={PLAZA.cy} r={PLAZA.r} fill="url(#plaza-fill)" stroke="#ced8c9" />
            <circle cx={PLAZA.cx} cy={PLAZA.cy} r={PLAZA.r - 12} fill="none" stroke="#c9d3c4" strokeDasharray="4 6" />
            <text className="plaza-label" x={PLAZA.cx} y={PLAZA.cy + 4} textAnchor="middle">{PLAZA.name}</text>

            <CampusRoadLayer mode={mode} reachability={reachability} focusedEdgeId={focusedEdgeId} slopeLimit={slopeLimit} />

            {TREES.map((tree, index) => (
              <g key={index}>
                <circle className="map-tree-shadow" cx={tree.x + 2} cy={tree.y + 2} r={tree.r * 1.08} />
                <circle className="map-tree" cx={tree.x} cy={tree.y} r={tree.r} />
                <circle className="map-tree-core" cx={tree.x - tree.r * 0.18} cy={tree.y - tree.r * 0.2} r={tree.r * 0.54} />
              </g>
            ))}

            {BUILDINGS.map((building) => {
              const tone = BUILDING_TONES[building.kind]
              const footprint = buildingFootprint(building)
              const roof = insetPolygon(footprint, Math.min(10, building.w * 0.06))
              return (
                <g key={building.id} className="map-building" data-kind={building.kind}>
                  <polygon
                    className="building-shadow-2d"
                    points={polygonPointsAttribute(footprint)}
                    transform="translate(8 10)"
                    fill="rgba(27,49,40,0.17)"
                  />
                  <polygon
                    className="building-body-2d"
                    points={polygonPointsAttribute(footprint)}
                    fill={tone.wall} stroke={tone.line} strokeWidth="1.35"
                    strokeLinejoin="round"
                    filter="url(#building-shadow-2d)"
                  />
                  <polygon
                    className="building-roof-2d"
                    points={polygonPointsAttribute(roof)}
                    fill={tone.roof} stroke="rgba(30,50,41,0.18)" strokeWidth="0.85"
                    strokeLinejoin="round"
                  />
                  {(building.major || building.kind === 'canteen' || building.kind === 'admin') && (
                    <polygon points={polygonPointsAttribute(roof)} fill="url(#roof-hatch-2d)" opacity="0.55" />
                  )}
                  {building.kind === 'library' && (
                    <rect
                      x={building.x + 44} y={building.y + 34}
                      width={building.w - 88} height={building.h - 72} rx="15"
                      fill="#a8be99" opacity="0.62"
                    />
                  )}
                  {building.kind === 'gym' && (
                    <>
                      <ellipse
                        cx={building.x + building.w / 2} cy={building.y + building.h / 2}
                        rx={building.w * 0.33} ry={building.h * 0.3}
                        fill="none" stroke={tone.line} strokeWidth="1" opacity="0.6"
                      />
                      <line x1={building.x + 42} y1={building.y + 56} x2={building.x + 42} y2={building.y + building.h - 56} stroke={tone.line} opacity="0.55" />
                    </>
                  )}
                  {building.kind === 'lab' && (
                    <>
                      <polygon points={polygonPointsAttribute([
                        { x: building.x + 32, y: building.y + 30 },
                        { x: building.x + 82, y: building.y + 30 },
                        { x: building.x + 82, y: building.y + 55 },
                        { x: building.x + 32, y: building.y + 55 },
                      ])} fill="#91a9b0" opacity="0.68" />
                      <polygon points={polygonPointsAttribute([
                        { x: building.x + 110, y: building.y + 72 },
                        { x: building.x + 160, y: building.y + 72 },
                        { x: building.x + 160, y: building.y + 95 },
                        { x: building.x + 110, y: building.y + 95 },
                      ])} fill="#91a9b0" opacity="0.4" />
                    </>
                  )}
                  {building.kind === 'canteen' && (
                    <>
                      <rect x={building.x + 38} y={building.y + 30} width="38" height="22" rx="4" fill="#c5d5cb" opacity="0.9" />
                      <rect x={building.x + 94} y={building.y + 30} width="38" height="22" rx="4" fill="#c5d5cb" opacity="0.9" />
                    </>
                  )}
                  {building.kind === 'dorm' && (
                    <rect x={building.x + 36} y={building.y + 18} width={building.w - 72} height="14" rx="3" fill="#93a4b3" opacity="0.55" />
                  )}
                  {building.kind === 'admin' && (
                    <rect x={building.x + 30} y={building.y + 22} width={building.w - 60} height={building.h * 0.2} rx="4" fill="#a6bba5" opacity="0.5" />
                  )}
                </g>
              )
            })}

            {SKYBRIDGES.map((bridge) => (
              <g key={bridge.id} className="skybridge-2d">
                <line x1={bridge.from.x} y1={bridge.from.y} x2={bridge.to.x} y2={bridge.to.y} />
                <line x1={bridge.from.x} y1={bridge.from.y} x2={bridge.to.x} y2={bridge.to.y} className="skybridge-2d__dash" />
              </g>
            ))}

            {ENTRANCE_NODES.map((entrance) => {
              const building = BUILDING_MAP[entrance.buildingId!]
              if (!building) return null
              const footprint = buildingFootprint(building)
              const edge = closestEdgeOnPolygon({ x: entrance.x, y: entrance.y }, footprint)
              const tangent = { x: -edge.normal.y, y: edge.normal.x }
              const door = 6
              const canopy = 8
              const canopyPoints = [
                { x: edge.point.x - tangent.x * door, y: edge.point.y - tangent.y * door },
                { x: edge.point.x + tangent.x * door, y: edge.point.y + tangent.y * door },
                { x: edge.point.x + tangent.x * door + edge.normal.x * canopy, y: edge.point.y + tangent.y * door + edge.normal.y * canopy },
                { x: edge.point.x - tangent.x * door + edge.normal.x * canopy, y: edge.point.y - tangent.y * door + edge.normal.y * canopy },
              ]
              return (
                <g key={`entrance-${entrance.id}`} className="entrance-link">
                  <line x1={entrance.x} y1={entrance.y} x2={edge.point.x} y2={edge.point.y} />
                  <polygon points={polygonPointsAttribute(canopyPoints)} />
                  <line
                    className="entrance-link__door"
                    x1={edge.point.x - tangent.x * door}
                    y1={edge.point.y - tangent.y * door}
                    x2={edge.point.x + tangent.x * door}
                    y2={edge.point.y + tangent.y * door}
                  />
                </g>
              )
            })}

            {GATES.map((gate) => (
              <g key={gate.name} className="map-gate">
                {gate.axis === 'x' ? (
                  <>
                    <rect x={gate.x - gate.width / 2 - 5} y={gate.y - 5} width="10" height="10" rx="2" />
                    <rect x={gate.x + gate.width / 2 - 5} y={gate.y - 5} width="10" height="10" rx="2" />
                    <line x1={gate.x - gate.width / 2} y1={gate.y} x2={gate.x + gate.width / 2} y2={gate.y} />
                  </>
                ) : (
                  <>
                    <rect x={gate.x - 5} y={gate.y - gate.width / 2 - 5} width="10" height="10" rx="2" />
                    <rect x={gate.x - 5} y={gate.y + gate.width / 2 - 5} width="10" height="10" rx="2" />
                    <line x1={gate.x} y1={gate.y - gate.width / 2} x2={gate.x} y2={gate.y + gate.width / 2} />
                  </>
                )}
                <text x={gate.x + (gate.axis === 'x' ? 0 : 14)} y={gate.y + (gate.axis === 'x' ? 18 : 4)} textAnchor="middle">{gate.name}</text>
              </g>
            ))}

            {routeDisplay && <RouteOverlay display={routeDisplay} markerScale={markerScale} layer="surface" flat />}
            {BUILDINGS.map((building) => {
              const labelPoint = buildingLabelPoint(building)
              return <text key={building.id}
                className={`building-label${building.major ? ' building-label--major' : ''}`}
                x={labelPoint.x} y={labelPoint.y + (building.labelDy ?? 4)} textAnchor="middle" pointerEvents="none">
                {building.name}
              </text>
            })}

            {ordered.map((facility) => {
              const isActive = facility.id === activeId
              const isHover = facility.id === hovered
              const meta = CATEGORY_MAP[facility.category]
              const showLabel = isActive || isHover
              const labelText = facility.name
              const labelW = labelText.length * 11.4 + 18
              const position = markerPositions.get(facility.id) ?? { x: facility.x, y: facility.y, indoor: false }
              return (
                <g
                  key={facility.id}
                  className="marker"
                  data-no-drag="true"
                  data-indoor={position.indoor || undefined}
                  data-cat={facility.category}
                  data-status={facility.status}
                  data-active={isActive}
                  data-muted={(mode === 'slope' || mode === 'access') || undefined}
                  data-route-muted={Boolean(routeDisplay?.selected && facility.status === 'open' && !routeDisplay.relevantFacilities.includes(facility.id))}
                  transform={`translate(${position.x} ${position.y}) scale(${markerScale})`}
                  role="button"
                  tabIndex={visible === '2d' ? 0 : -1}
                  aria-label={`${facility.name}，${meta.label}，${facility.building}${facility.floor}，点击查看详情`}
                  onClick={() => handleMarkerClick(facility.id)}
                  onMouseEnter={() => setHovered(facility.id)}
                  onMouseLeave={() => setHovered(null)}
                  onFocus={() => setHovered(facility.id)}
                  onBlur={() => setHovered(null)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      handleMarkerClick(facility.id)
                    }
                  }}
                >
                  <circle className="marker__halo" r={rHalo} cx="0" cy="0" />
                  <circle className="marker__ring" r={rRing} cx="0" cy="0" />
                  <circle className="marker__outer" r={rOuter} cx="0" cy="0" />
                  <circle className="marker__body" r={rBody} cx="0" cy="0" />
                  <g
                    transform={`translate(${-rBody} ${-rBody}) scale(${glyph})`}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    dangerouslySetInnerHTML={{ __html: ICON_PATHS[meta.icon] ?? '' }}
                  />
                  {facility.status !== 'open' && (
                    <circle
                      className="marker__dot"
                      r={compact ? 3 : 4}
                      cx={rOuter - 4}
                      cy={-rOuter + 4}
                      style={{ fill: facility.status === 'closed' ? '#8d9691' : '#b57312' }}
                    />
                  )}
                  {showLabel && (
                    <g transform={`translate(${-labelW / 2} ${rOuter + 6})`}>
                      <rect className="marker__label-bg" width={labelW} height="22" rx="7" y="0" />
                      <text className="marker__label-text" x="9" y="15">{labelText}</text>
                    </g>
                  )}
                </g>
              )
            })}
            {routeDisplay && <RouteOverlay display={routeDisplay} markerScale={markerScale} layer="signs" flat />}
            {routePicking && <RouteMapTargets picking={routePicking} markerScale={markerScale} active={visible === '2d'} />}
            <g className="map-north-2d" transform={`translate(${VB_W - 52} ${VB_H - 48})`} aria-hidden="true">
              <circle r="17" />
              <path d="M0 -11L4.2 5 0 2.4 -4.2 5Z" />
              <text textAnchor="middle" y="-22">N</text>
            </g>

            {mode === 'facilities' && CAMPUS_LABELS.map((label) => (
              <g key={label.id} className="campus-zone-label" data-tone={label.tone} transform={`translate(${label.x} ${label.y})`}>
                <text textAnchor="middle">
                  {label.text}
                  {label.elevationAnchor ? ` · ${terrainElevation(label.elevationAnchor.x, label.elevationAnchor.y).toFixed(1)}m` : ''}
                </text>
              </g>
            ))}

            {mode === 'access' && (
              <ReachabilityOverlay
                analysis={reachability}
                markerScale={markerScale}
                compact={compact}
                showReachableLabels
              />
            )}
          </g>
        </svg>
      </div>

      {routePicking && (
        <div className="map-float map-route-pick" data-no-drag="true">
          <span role="status">选择地图上的通行点作为{routePicking.endpoint === 'origin' ? '起点' : '终点'}</span>
          <button type="button" className="btn btn--sm" onClick={routePicking.onCancel}>取消</button>
        </div>
      )}

      <details
        ref={campusToolbarRef}
        className="map-float map-toolbar"
        onKeyDown={(event) => {
          if (event.key === 'Escape') campusToolbarRef.current?.removeAttribute('open')
        }}
      >
        <summary className="map-toolbar__summary" aria-label={`选择校区，当前${campus}`}>
          <Icon name="locate" size={14} style={{ color: 'var(--brand)' }} />
          <span className="map-toolbar__current">{campus}</span>
          <span className="map-toolbar__chevron" aria-hidden="true">
            <Icon name="chevronDown" size={12} />
          </span>
        </summary>
        <div className="map-toolbar__panel">
          <span className="map-toolbar__heading">青松大学 · 校园</span>
          <label className="map-toolbar__field">
            <span>当前校区</span>
            <select
              className="map-toolbar__select"
              value={campus}
              onChange={(event) => {
                onCampusChange(event.target.value)
                if (campusToolbarRef.current) campusToolbarRef.current.open = false
              }}
              aria-label="选择校区"
            >
              {campuses.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
          </label>
          <span className="map-toolbar__terrain">{visible === '3d' && rendererMode === 'webgl' ? `地形 ×${relief}` : `地形 ×${TERRAIN_VISUAL_SCALE.toFixed(1)} 示意`} · 模拟高程</span>
        </div>
      </details>

      <div className="map-float map-controls" data-no-drag="true">
        <div className="map-mode" role="group" aria-label="视图模式">
          <button type="button" aria-pressed={mode2d === '2d'} onClick={() => switchMode('2d')} title="平面视图">2D</button>
          <button type="button" aria-pressed={mode2d === '3d'} onClick={() => switchMode('3d')} title="立体视图">3D</button>
        </div>

        <div className="map-zoom">
          <button type="button" aria-label="放大地图" onClick={() => zoomCenter(1.3)}><Icon name="plus" size={16} /></button>
          <button type="button" aria-label="缩小地图" onClick={() => zoomCenter(1 / 1.3)}><Icon name="minus" size={16} /></button>
          <button type="button" aria-label="重置地图视野" onClick={resetView}><Icon name="refresh" size={15} /></button>
        </div>

        {mode2d === '3d' && rendererMode === 'webgl' && (
          <select
            className="map-view-select"
            aria-label="三维视角预设"
            defaultValue=""
            onChange={(event) => {
              const value = event.target.value
              if (value === 'campus') webglRef.current?.reset()
              else if (value === 'terrain') webglRef.current?.terrainView()
              else if (value === 'overhead') webglRef.current?.overhead()
              else if (value === 'plaza') webglRef.current?.focus(558, 445, 1.7)
              else if (value === 'lib-entrance') webglRef.current?.focus(305, 257, 2.2)
              else if (value === 'ramp') webglRef.current?.rampView()
              else if (value) webglRef.current?.focusBuilding(value)
              event.target.value = ''
            }}
          >
            <option value="">选择视角</option>
            <option value="campus">校园等轴测</option>
            <option value="terrain">地形观察</option>
            <option value="overhead">导航俯视</option>
            <option value="lib">图书馆</option>
            <option value="lib-entrance">图书馆入口</option>
            <option value="ramp">坡道/升降</option>
            <option value="t1">教学区</option>
            <option value="d2">宿舍区</option>
            <option value="gym">体育区</option>
            <option value="plaza">中心广场</option>
          </select>
        )}

        {mode2d === '3d' && rendererMode === 'webgl' && (
          <select className="map-view-select" aria-label="地形垂直倍率" value={relief}
            onChange={event => setRelief(parseRelief(event.target.value))}>
            {reliefOptions.map(value => <option key={value} value={value}>{reliefNames[value]} {value.toFixed(1)}×</option>)}
          </select>
        )}
        {mode2d === '3d' && (
          <div className="map-version-note" role="status">
            {rendererMode === 'webgl' ? `地形视觉增强 ×${relief} · 坡度按原始模型标注` : '兼容视图 · 模拟高程'}
          </div>
        )}

        {mode2d === '3d' && (
          <>
            {rendererMode === 'webgl' && <button
              type="button"
              className="map-webgl-label-toggle"
              aria-pressed={webglLabels}
              onClick={() => setWebglLabels((value) => !value)}
              title={webglLabels ? '隐藏三维标签' : '显示三维标签'}
            >
              标签
            </button>}
            <button
              type="button"
              className="map-renderer-toggle"
              onClick={() => {
                setWebglFallback(null)
                setRendererMode((value) => value === 'webgl' ? 'svg' : 'webgl')
              }}
              title={rendererMode === 'webgl' ? '切换轻量 SVG 3D 兼容视图' : '尝试恢复 WebGL 3D'}
            >
              {rendererMode === 'webgl' ? '兼容' : 'WebGL'}
            </button>
          </>
        )}

        {mode2d === '3d' && (
          <button
            type="button"
            className="map-compass"
            aria-label="指北针，点击恢复正北朝向"
            title="恢复正北朝向"
            onClick={() => {
              if (rendererMode === 'webgl') webglRef.current?.resetNorth()
              else setCam((c) => ({ ...c, yaw: 0 }))
            }}
          >
            <svg viewBox="0 0 40 40" aria-hidden="true">
              <g transform={`rotate(${(cam.yaw * 180) / Math.PI} 20 20)`}>
                <polygon points="20,8 24.6,20 20,17.6 15.4,20" fill="#bb3f3d" />
                <polygon points="20,32 15.4,20 20,22.4 24.6,20" fill="#9aa6a0" />
              </g>
            </svg>
          </button>
        )}
      </div>

      {mode === 'facilities' && (
        <div className="map-float map-legend" aria-label="设施图例">
          {Object.values(CATEGORY_MAP).map((meta) => (
            <span className="map-legend__item" key={meta.key}>
              <span className="map-legend__swatch" style={{ background: `var(--cat-${meta.key})` }} />
              {meta.short}
            </span>
          ))}
          <span className="map-legend__divider" />
          <span className="map-legend__item" style={{ color: 'var(--warn)' }}>维护中</span>
          <span className="map-legend__item" style={{ color: 'var(--ink-4)' }}>已关闭</span>
        </div>
      )}

      {mode === 'route' && routeDisplay && routeDisplay.state !== 'browse' && !routePicking && (
        <div className="map-float map-navigation-key" aria-label="路线图例">
          <span data-line={routeDisplay.selected ? 'selected' : undefined}>{routeStateLabels[routeDisplay.state]}</span>
          {visible === '2d' && Boolean(routeDisplay.restricted?.length) && <span data-line="restricted">条件限制</span>}
          {visible === '2d' && routeDisplay.closed.some(({ facility }) => facility) && <span data-line="facility">设施停用</span>}
          {routeDisplay.previous && <span data-line="previous">原路线</span>}
          {routeDisplay.alternatives.length > 0 && <span data-line="alternate">备选路线</span>}
          {routeDisplay.closed.some(({ status, facility }) => status === 'closed' && (visible !== '2d' || !facility)) && <span data-line="closed">关闭</span>}
          {routeDisplay.closed.some(({ status, facility }) => status === 'maintenance' && (visible !== '2d' || !facility)) && <span data-line="maintenance">维护</span>}
        </div>
      )}

      {mode === 'slope' && (
        <div className="map-float map-legend map-legend--slope" aria-label="坡度图例">
          {SLOPE_BANDS.map((band) => (
            <span className="map-legend__item" key={band.id}>
              <span className="map-legend__swatch" style={{ background: band.color }} />
              {band.label} <small>{band.description}</small>
            </span>
          ))}
          <span className="map-legend__note">阈值仅用于本次模拟分析{slopeLimit !== null ? ` · 超过 ${slopeLimit}% 的路段已弱化` : ''}</span>
        </div>
      )}

      {mode === 'access' && (
        <div className="map-float map-legend map-legend--access" aria-label="通达性图例">
          {(['reachable', 'conditional', 'unreachable', 'unknown'] as const).map((status) => (
            <span className="map-legend__item" key={status}>
              <span className="map-legend__swatch" style={{ background: REACHABILITY_STATUS_META[status].color }} />
              {REACHABILITY_STATUS_META[status].label}
            </span>
          ))}
          <span className="map-legend__note">室外入口可达 · 非室内无障碍结论</span>
        </div>
      )}

      <div className="map-float map-scale" aria-hidden="true">
        <span className="map-scale__bar" />
        <span>约 100 m</span>
      </div>

      <div className="map-hint" key={`${mode2d}-${mode}`} aria-hidden="true">
        {(mode2d === '2d' ? flatHints[mode] : modeHints[mode])}
      </div>
    </div>
  )
}
