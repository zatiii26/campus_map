import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BUILDINGS, CAMPUS_VIEWBOX, LAWNS, PLAZA, ROADS, TREES } from '../data/campus'
import { CATEGORY_MAP, type Facility } from '../data/types'
import { Icon, ICON_PATHS } from './Icon'
import { Map3DScene, type Cam3D } from './Map3DScene'

interface MapCanvasProps {
  facilities: Facility[]
  activeId: string | null
  onSelect: (id: string) => void
  onOpenDetail: (id: string) => void
  campus: string
  campuses: string[]
  onCampusChange: (value: string) => void
}

const { width: VB_W, height: VB_H } = CAMPUS_VIEWBOX
const MIN_K = 1
const MAX_K = 3

/** 立体视图的默认俯仰角（弧度） */
const TILT_3D = (56 * Math.PI) / 180
const TILT_MIN = (26 * Math.PI) / 180
const TILT_MAX = (76 * Math.PI) / 180
/** 默认带一点偏航，让建筑同时露出两个立面，体块感更强 */
const YAW_3D = (-21 * Math.PI) / 180
const CAM3D_DEFAULT: Cam3D = { yaw: YAW_3D, tilt: 0, zoom: 1.12, panX: 0, panY: 0 }

export function MapCanvas({
  facilities,
  activeId,
  onSelect,
  onOpenDetail,
  campus,
  campuses,
  onCampusChange,
}: MapCanvasProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 900, h: 620 })
  const [viewportW, setViewportW] = useState(() =>
    typeof window === 'undefined' ? 1280 : window.innerWidth,
  )
  const compact = viewportW < 700
  const [view, setView] = useState(() => {
    const narrow = typeof window !== 'undefined' && window.innerWidth < 700
    const k = narrow ? 1.4 : 1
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
  const [mode, setMode] = useState<'2d' | '3d'>('2d')
  const [visible, setVisible] = useState<'2d' | '3d'>('2d')
  const [show3d, setShow3d] = useState(false)
  const [cam, setCam] = useState<Cam3D>(() => ({
    ...CAM3D_DEFAULT,
    zoom: typeof window !== 'undefined' && window.innerWidth < 700 ? 1.22 : CAM3D_DEFAULT.zoom,
  }))
  const tweenRef = useRef<number | null>(null)
  const camRef = useRef(cam)
  camRef.current = cam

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
      if (next === mode) return
      setMode(next)
      if (next === '3d') {
        /* 3D 层以平放姿态淡入，同时抬升俯仰角，形成「立起来」的观感 */
        setShow3d(true)
        setVisible('3d')
        animateTilt(TILT_3D)
      } else {
        /* 先把俯仰角压回 0（此时 3D 画面与平面图几乎重合），再交叉切换图层 */
        animateTilt(0, () => {
          setVisible('2d')
          window.setTimeout(() => setShow3d(false), 440)
        })
      }
    },
    [mode, animateTilt],
  )

  useEffect(() => () => {
    if (tweenRef.current) cancelAnimationFrame(tweenRef.current)
  }, [])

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

  /** 每个 viewBox 单位对应的屏幕像素 */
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

  /**
   * 以内容坐标 (px, py) 为锚点缩放，保证该点停留在屏幕同一位置。
   * 屏幕上一点 s = p * k + t，缩放后要求 s 不变 => t' = p * k + t - p * k'
   */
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

  /* 视口中心对应的内容坐标（供按钮缩放的兜底锚点） */
  const viewCenterRef = useRef({ x: VB_W / 2, y: VB_H / 2 })
  viewCenterRef.current = {
    x: (VB_W / 2 - view.x) / view.k,
    y: (VB_H / 2 - view.y) / view.k,
  }

  const zoomCenter = useCallback(
    (factor: number) => {
      if (mode === '3d') {
        setCam((c) => ({ ...c, zoom: Math.min(3.2, Math.max(0.55, c.zoom * factor)) }))
        return
      }
      zoomAt(factor, viewCenterRef.current.x, viewCenterRef.current.y)
    },
    [mode, zoomAt],
  )

  /* 屏幕坐标 -> 内容坐标（考虑 preserveAspectRatio 居中留白） */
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

  /* 滚轮缩放：需要非 passive 监听才能 preventDefault */
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12
      if (mode === '3d') {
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
  }, [unit, clampView, mode])

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return
    const target = event.target as Element
    if (target.closest('[data-no-drag="true"]')) return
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
    const d = drag.current
    if (!d) return
    const dx = event.clientX - d.px
    const dy = event.clientY - d.py
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) d.moved = true
    if (mode === '3d') {
      if (event.shiftKey) {
        /* Shift + 拖动：平移沙盘 */
        setCam((c) => ({ ...c, panX: d.panX + dx, panY: d.panY + dy }))
        return
      }
      /* 3D：横向旋转、纵向调整俯仰角 */
      const yaw = d.yaw + dx * 0.0075
      const tilt = Math.min(TILT_MAX, Math.max(TILT_MIN, d.tilt - dy * 0.0042))
      setCam((c) => ({ ...c, yaw, tilt }))
      return
    }
    setView((v) => clampView(v.k, d.vx + dx / (unit * v.k), d.vy + dy / (unit * v.k)))
  }

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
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
    if (mode === '3d') {
      setCam({ yaw: YAW_3D, tilt: TILT_3D, zoom: CAM3D_DEFAULT.zoom, panX: 0, panY: 0 })
      return
    }
    const k = compact ? 1.4 : 1
    setView({ k, x: (VB_W * (1 - k)) / 2, y: (VB_H * (1 - k)) / 2 })
  }, [compact, mode])

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = 60
    if (event.key === '+' || event.key === '=') {
      event.preventDefault()
      zoomCenter(1.25)
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault()
      zoomCenter(1 / 1.25)
    } else if (event.key === '0') {
      event.preventDefault()
      resetView()
    } else if (event.key.startsWith('Arrow') && mode === '3d') {
      event.preventDefault()
      setCam((c) => {
        if (event.key === 'ArrowLeft') return { ...c, yaw: c.yaw - 0.14 }
        if (event.key === 'ArrowRight') return { ...c, yaw: c.yaw + 0.14 }
        if (event.key === 'ArrowUp')
          return { ...c, tilt: Math.min(TILT_MAX, c.tilt + 0.08) }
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

  /* 标注内部统一使用“像素”坐标：通过 1/(unit*k) 反向缩放 */
  const markerScale = 1 / Math.max(unit * view.k, 0.0001)

  /* 移动端把标注适当缩小，避免遮挡建筑 */
  const rOuter = compact ? 11 : 14
  const rBody = rOuter - 2.6
  const rRing = rOuter + 4
  const rHalo = rOuter + 8
  const glyph = (rBody * 2) / 24

  const ordered = useMemo(() => {
    const list = [...facilities]
    if (!activeId) return list
    return [...list.filter((f) => f.id !== activeId), ...list.filter((f) => f.id === activeId)]
  }, [facilities, activeId])

  return (
    <div className={`map-shell${mode === '3d' ? ' map-shell--3d' : ''}`}>
      <div
        ref={stageRef}
        className="map-stage"
        role="application"
        aria-label={
          mode === '3d'
            ? '校园无障碍设施立体地图。拖动旋转视角，上下拖动调整俯仰，Shift 加拖动平移，滚轮缩放，Tab 键浏览设施，回车查看详情。'
            : '校园无障碍设施地图。使用 Tab 键依次浏览设施，方向键平移，加减号缩放，回车查看详情。'
        }
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
        onDoubleClick={(event) => {
          if (mode === '3d') {
            zoomCenter(1.4)
            return
          }
          const point = toContent(event.clientX, event.clientY)
          zoomAt(1.4, point.x, point.y)
        }}
      >
        {show3d && size.w > 0 && (
          <div className="map-layer map-layer--3d" data-on={visible === '3d'}>
            <Map3DScene
              facilities={facilities}
              activeId={activeId}
              hovered={hovered}
              cam={cam}
              size={size}
              compact={compact}
              onSelect={onSelect}
              onOpenDetail={handleMarkerClick}
              onHover={setHovered}
            />
          </div>
        )}
        <svg
          className="map-svg map-layer map-layer--2d"
          data-on={visible === '2d'}
          viewBox={`0 0 ${VB_W} ${VB_H}`}
          preserveAspectRatio="xMidYMid meet"
          style={{ pointerEvents: visible === '2d' ? 'auto' : 'none' }}
        >
          <defs>
            <pattern id="map-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M0 0h40v40H0z" fill="none" stroke="rgba(16,26,24,0.045)" strokeWidth="1" />
            </pattern>
            <linearGradient id="plaza-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#f7f8f3" />
              <stop offset="1" stopColor="#eef1e8" />
            </linearGradient>
          </defs>

          <rect className="map-paper" x="0" y="0" width={VB_W} height={VB_H} />
          <rect x="0" y="0" width={VB_W} height={VB_H} fill="url(#map-grid)" />

          <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
            {/* 绿化带 */}
            {LAWNS.map((lawn, i) => (
              <rect
                key={i}
                className={lawn.alt ? 'map-lawn-2' : 'map-lawn'}
                x={lawn.x}
                y={lawn.y}
                width={lawn.w}
                height={lawn.h}
                rx="18"
              />
            ))}

            {/* 道路 */}
            {ROADS.map((seg, i) => (
              <g key={i}>
                <path d={seg.join(' ')} className="map-path-edge" strokeWidth="30" />
                <path d={seg.join(' ')} className="map-path" strokeWidth="26" />
              </g>
            ))}

            {/* 中心广场 */}
            <circle cx={PLAZA.cx} cy={PLAZA.cy} r={PLAZA.r} fill="url(#plaza-fill)" stroke="#dfe4da" />
            <circle
              cx={PLAZA.cx}
              cy={PLAZA.cy}
              r={PLAZA.r - 12}
              fill="none"
              stroke="#cfd6cb"
              strokeDasharray="4 6"
            />

            {/* 树木 */}
            {TREES.map((tree, i) => (
              <g key={i}>
                <circle className="map-tree" cx={tree.x} cy={tree.y} r={tree.r} />
                <circle className="map-tree-core" cx={tree.x} cy={tree.y} r={tree.r * 0.52} />
              </g>
            ))}

            {/* 建筑 */}
            {BUILDINGS.map((b) => (
              <g key={b.id}>
                <rect
                  className={b.major ? 'building' : 'building building--dark'}
                  x={b.x}
                  y={b.y}
                  width={b.w}
                  height={b.h}
                  rx="10"
                />
                <rect
                  className="building-roof"
                  x={b.x + 10}
                  y={b.y + 10}
                  width={b.w - 20}
                  height="10"
                  rx="4"
                />
                <text
                  className={`building-label${b.major ? ' building-label--major' : ''}`}
                  x={b.x + b.w / 2}
                  y={b.y + b.h / 2 + (b.labelDy ?? 4)}
                  textAnchor="middle"
                >
                  {b.name}
                </text>
              </g>
            ))}

            {/* 设施标注 */}
            {ordered.map((f) => {
              const isActive = f.id === activeId
              const isHover = f.id === hovered
              const meta = CATEGORY_MAP[f.category]
              const showLabel = isActive || isHover
              const labelText = f.name
              const labelW = labelText.length * 11.4 + 18
              return (
                <g
                  key={f.id}
                  className="marker"
                  data-cat={f.category}
                  data-status={f.status}
                  data-active={isActive}
                  transform={`translate(${f.x} ${f.y}) scale(${markerScale})`}
                  role="button"
                  tabIndex={0}
                  aria-label={`${f.name}，${meta.label}，${f.building}${f.floor}，点击查看详情`}
                  onClick={() => handleMarkerClick(f.id)}
                  onMouseEnter={() => setHovered(f.id)}
                  onMouseLeave={() => setHovered(null)}
                  onFocus={() => setHovered(f.id)}
                  onBlur={() => setHovered(null)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      handleMarkerClick(f.id)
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
                  {f.status !== 'open' && (
                    <circle
                      className="marker__dot"
                      r={compact ? 3 : 4}
                      cx={rOuter - 4}
                      cy={-rOuter + 4}
                      style={{ fill: f.status === 'closed' ? '#8d9691' : '#b57312' }}
                    />
                  )}
                  {showLabel && (
                    <g transform={`translate(${-labelW / 2} ${rOuter + 6})`}>
                      <rect
                        className="marker__label-bg"
                        width={labelW}
                        height="22"
                        rx="7"
                        y="0"
                      />
                      <text className="marker__label-text" x="9" y="15">
                        {labelText}
                      </text>
                    </g>
                  )}
                </g>
              )
            })}
          </g>
        </svg>
      </div>

      {/* 浮动工具栏 */}
      <div className="map-float map-toolbar">
        <Icon name="locate" size={14} style={{ color: 'var(--brand)' }} />
        <span className="map-toolbar__name">青松大学</span>
        <select
          className="map-toolbar__select"
          value={campus}
          onChange={(event) => onCampusChange(event.target.value)}
          aria-label="选择校区"
        >
          {campuses.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </div>

      <div className="map-float map-controls" data-no-drag="true">
        <div className="map-mode" role="group" aria-label="视图模式">
          <button
            type="button"
            aria-pressed={mode === '2d'}
            onClick={() => switchMode('2d')}
            title="平面视图"
          >
            2D
          </button>
          <button
            type="button"
            aria-pressed={mode === '3d'}
            onClick={() => switchMode('3d')}
            title="立体视图"
          >
            3D
          </button>
        </div>

        <div className="map-zoom">
          <button type="button" aria-label="放大地图" onClick={() => zoomCenter(1.3)}>
            <Icon name="plus" size={16} />
          </button>
          <button type="button" aria-label="缩小地图" onClick={() => zoomCenter(1 / 1.3)}>
            <Icon name="minus" size={16} />
          </button>
          <button type="button" aria-label="重置地图视野" onClick={resetView}>
            <Icon name="refresh" size={15} />
          </button>
        </div>

        {mode === '3d' && (
          <button
            type="button"
            className="map-compass"
            aria-label="指北针，点击恢复正北朝向"
            title="恢复正北朝向"
            onClick={() => setCam((c) => ({ ...c, yaw: 0 }))}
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

      <div className="map-float map-legend" aria-hidden="true">
        {Object.values(CATEGORY_MAP).map((meta) => (
          <span className="map-legend__item" key={meta.key}>
            <span
              className="map-legend__swatch"
              style={{ background: `var(--cat-${meta.key})` }}
            />
            {meta.short}
          </span>
        ))}
        <span className="map-legend__divider" />
        <span className="map-legend__item" style={{ color: 'var(--warn)' }}>
          维护中
        </span>
        <span className="map-legend__item" style={{ color: 'var(--ink-4)' }}>
          暂停使用
        </span>
      </div>

      <div className="map-float map-scale" aria-hidden="true">
        <span className="map-scale__bar" />
        <span>约 100 m</span>
      </div>

      <div className="map-hint" key={mode} aria-hidden="true">
        {mode === '3d'
          ? '拖动旋转视角 · 上下拖动调整俯仰 · Shift+拖动平移'
          : '拖动平移 · 滚轮缩放 · 双击放大'}
      </div>
    </div>
  )
}
