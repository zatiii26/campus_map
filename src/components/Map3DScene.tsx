import { useMemo } from 'react'
import {
  BUILDING_BY_NAME,
  BUILDINGS,
  CAMPUS_VIEWBOX,
  LAWNS,
  PLAZA,
  ROADS,
  TREES,
} from '../data/campus'
import { CATEGORY_MAP, type Facility } from '../data/types'
import { ICON_PATHS } from './Icon'

export interface Cam3D {
  yaw: number
  tilt: number
  zoom: number
  panX: number
  panY: number
}

interface Props {
  facilities: Facility[]
  activeId: string | null
  hovered: string | null
  cam: Cam3D
  size: { w: number; h: number }
  compact: boolean
  onSelect: (id: string) => void
  onOpenDetail: (id: string) => void
  onHover: (id: string | null) => void
}

const CX = CAMPUS_VIEWBOX.width / 2
const CY = CAMPUS_VIEWBOX.height / 2
/** 透视强度（越大越戏剧化） */
const PERS = 0.00032
/** 沙盘底座厚度 */
const SLAB = 16

interface P {
  x: number
  y: number
  ry: number
  s: number
}

/**
 * 立体（3D）校园视图。
 * 采用「偏航旋转 + 俯仰压缩 + 轻微透视」的轴测投影，
 * 建筑体块按法线剔除背面，按进深排序绘制，形成可旋转的立体沙盘。
 */
export function Map3DScene({
  facilities,
  activeId,
  hovered,
  cam,
  size,
  compact,
  onSelect,
  onOpenDetail,
  onHover,
}: Props) {
  const W = Math.max(size.w, 1)
  const H = Math.max(size.h, 1)

  const scene = useMemo(() => {
    /* 旋转 + 俯仰后的沙盘外接尺寸，用来保证默认视角完整可见 */
    const fitScale = Math.min(W / 1360, H / 610)
    const scale = fitScale * cam.zoom
    const cosY = Math.cos(cam.yaw)
    const sinY = Math.sin(cam.yaw)
    const cosT = Math.cos(cam.tilt)
    const sinT = Math.sin(cam.tilt)
    const originX = W / 2 + cam.panX
    const originY = H / 2 - H * 0.015 + cam.panY

    const project = (x: number, y: number, z = 0): P => {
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

    const poly = (pts: P[]) => pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')

    const rectPts = (x: number, y: number, w: number, h: number, z = 0): P[] => [
      project(x, y, z),
      project(x + w, y, z),
      project(x + w, y + h, z),
      project(x, y + h, z),
    ]

    /* ---------- 地面：底座 + 底板 ---------- */
    const plate = rectPts(0, 0, CAMPUS_VIEWBOX.width, CAMPUS_VIEWBOX.height)
    const plateBottom = rectPts(0, 0, CAMPUS_VIEWBOX.width, CAMPUS_VIEWBOX.height, -SLAB)

    /* ---------- 绿化 / 道路 / 广场 ---------- */
    const lawns = LAWNS.map((l) => ({
      key: `${l.x}-${l.y}`,
      points: poly(rectPts(l.x, l.y, l.w, l.h)),
      alt: Boolean(l.alt),
    }))

    /* ---------- 道路：把 M/H/V/L 指令解析成折线后投影 ---------- */
    const parseRoad = (seg: string[]): [number, number][][] => {
      const lines: [number, number][][] = []
      let cur: [number, number][] = []
      let cx = 0
      let cy = 0
      seg.forEach((d) => {
        const tokens = d.match(/[MLHV]|-?\d+(?:\.\d+)?/g) ?? []
        let i = 0
        while (i < tokens.length) {
          const cmd = tokens[i]
          if (cmd === 'M' || cmd === 'L') {
            cx = Number(tokens[i + 1])
            cy = Number(tokens[i + 2])
            i += 3
            if (cmd === 'M') {
              if (cur.length) lines.push(cur)
              cur = [[cx, cy]]
            } else {
              cur.push([cx, cy])
            }
          } else if (cmd === 'H') {
            cx = Number(tokens[i + 1])
            i += 2
            cur.push([cx, cy])
          } else if (cmd === 'V') {
            cy = Number(tokens[i + 1])
            i += 2
            cur.push([cx, cy])
          } else {
            i += 1
          }
        }
      })
      if (cur.length) lines.push(cur)
      return lines
    }

    const roads = ROADS.flatMap((seg, i) =>
      parseRoad(seg).map((line, j) => {
        const pts = line.map(([x, y]) => project(x, y, 0))
        return {
          key: `${i}-${j}`,
          d: pts
            .map((p, k) => `${k === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
            .join(' '),
        }
      }),
    )

    /* ---------- 树 ---------- */
    const trees = TREES.map((t) => {
      const base = project(t.x, t.y, 0)
      const crown = project(t.x, t.y, t.r * 1.25)
      return {
        key: `${t.x}-${t.y}`,
        ry: base.ry,
        shadow: {
          cx: base.x + 2,
          cy: base.y + 2,
          rx: t.r * scale * 1.25,
          ry: t.r * scale * 0.55,
        },
        crown: { cx: crown.x, cy: crown.y, r: t.r * scale * 1.02 },
        trunk: { x1: base.x, y1: base.y, x2: crown.x, y2: crown.y + t.r * scale * 0.6 },
      }
    })

    /* ---------- 建筑体块 ---------- */
    const buildings = BUILDINGS.map((b) => {
      const corners: [number, number][] = [
        [b.x, b.y],
        [b.x + b.w, b.y],
        [b.x + b.w, b.y + b.h],
        [b.x, b.y + b.h],
      ]
      const normals: [number, number][] = [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ]
      const base = corners.map(([x, y]) => project(x, y, 0))
      const top = corners.map(([x, y]) => project(x, y, b.height))

      const walls: { key: string; points: string; shade: 'front' | 'side' | 'back' }[] = []
      normals.forEach(([nx, ny], i) => {
        const ry = nx * sinY + ny * cosY
        if (ry <= 0.02) return
        const j = (i + 1) % 4
        walls.push({
          key: `${b.id}-${i}`,
          points: poly([base[i], base[j], top[j], top[i]]),
          shade: ry > 0.86 ? 'front' : 'side',
        })
      })

      const inset = 12
      const roofInset = rectPts(b.x + inset, b.y + inset, b.w - inset * 2, b.h - inset * 2, b.height)
      const centroid = project(b.x + b.w / 2, b.y + b.h / 2, b.height)
      const shadow = poly(rectPts(b.x + 26, b.y + 20, b.w, b.h))

      return {
        key: b.id,
        name: b.name,
        major: Boolean(b.major),
        ry: centroid.ry,
        walls,
        roof: poly(top),
        roofInset: poly(roofInset),
        label: { x: centroid.x, y: centroid.y + 4 },
        shadowPts: shadow,
        shadowRy: project(b.x + b.w / 2, b.y + b.h / 2, 0).ry,
      }
    })

    /* ---------- 设施标注 ---------- */
    const markers = facilities.map((f) => {
      const b = BUILDING_BY_NAME[f.building]
      const inside =
        b && f.x >= b.x - 2 && f.x <= b.x + b.w + 2 && f.y >= b.y - 2 && f.y <= b.y + b.h + 2
      const lift = inside ? b.height + 7 : 10
      const ground = project(f.x, f.y, 0)
      const head = project(f.x, f.y, lift)
      const meta = CATEGORY_MAP[f.category]
      return {
        f,
        meta,
        pole: { x1: ground.x, y1: ground.y, x2: head.x, y2: head.y },
        ground,
        head,
        ry: ground.ry,
      }
    })

    return { project, plate, plateBottom, lawns, roads, trees, buildings, markers, poly, scale, sinT, cosT }
  }, [cam, W, H, facilities])

  const rOuter = compact ? 9 : 13
  const rBody = rOuter - 2.4
  const glyph = (rBody * 2) / 24

  /* 建筑与树一起按进深排序（远处先画） */
  const layered = useMemo(() => {
    const items: { key: string; ry: number; node: React.ReactNode }[] = []
    scene.buildings.forEach((b) => {
      items.push({
        key: b.key,
        ry: b.ry,
        node: (
          <g key={b.key}>
            {b.walls.map((w) => (
              <polygon
                key={w.key}
                points={w.points}
                fill={w.shade === 'front' ? 'url(#m3-wall-front)' : 'url(#m3-wall-side)'}
                stroke="var(--b3-edge)"
                strokeWidth="0.8"
                strokeLinejoin="round"
              />
            ))}
            <polygon
              points={b.roof}
              fill="url(#m3-roof)"
              stroke="var(--b3-edge)"
              strokeWidth="1"
              strokeLinejoin="round"
            />
            <polygon
              points={b.roofInset}
              fill="var(--b3-roof-inset)"
              stroke="var(--b3-roof-line)"
              strokeWidth="0.8"
              strokeDasharray="3 4"
            />
            {(b.major || !compact) && (
              <text
                className={`m3-label${b.major ? ' m3-label--major' : ''}${
                  compact ? ' m3-label--sm' : ''
                }`}
                x={b.label.x}
                y={b.label.y}
                textAnchor="middle"
              >
                {b.name}
              </text>
            )}
          </g>
        ),
      })
    })
    scene.trees.forEach((t) => {
      items.push({
        key: t.key,
        ry: t.ry,
        node: (
          <g key={t.key}>
            <ellipse
              cx={t.shadow.cx}
              cy={t.shadow.cy}
              rx={t.shadow.rx}
              ry={t.shadow.ry}
              fill="rgba(16,26,24,0.13)"
            />
            <line
              x1={t.trunk.x1}
              y1={t.trunk.y1}
              x2={t.trunk.x2}
              y2={t.trunk.y2}
              stroke="#a9b7a1"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <circle cx={t.crown.cx} cy={t.crown.cy} r={t.crown.r} fill="url(#m3-tree)" />
          </g>
        ),
      })
    })
    return items.sort((a, b) => a.ry - b.ry)
  }, [scene])

  return (
    <div className="m3-wrap">
      <svg className="m3-svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="m3-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#dde8ef" />
            <stop offset="0.55" stopColor="#eef2ef" />
            <stop offset="1" stopColor="#f6f8f3" />
          </linearGradient>
          <radialGradient id="m3-glow" cx="0.5" cy="0.42" r="0.55">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.9" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="m3-tree" cx="0.38" cy="0.32" r="0.72">
            <stop offset="0" stopColor="#cfe0bf" />
            <stop offset="0.65" stopColor="#aecb9d" />
            <stop offset="1" stopColor="#93b482" />
          </radialGradient>
          <filter id="m3-blur" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="9" />
          </filter>
          <linearGradient id="m3-wall-front" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#eaf0e3" />
            <stop offset="0.55" stopColor="#dbe3d1" />
            <stop offset="1" stopColor="#c3ceb8" />
          </linearGradient>
          <linearGradient id="m3-wall-side" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#cfd9c5" />
            <stop offset="1" stopColor="#a8b59e" />
          </linearGradient>
          <linearGradient id="m3-roof" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fefefd" />
            <stop offset="1" stopColor="#f4f6ee" />
          </linearGradient>
        </defs>

        <rect width={W} height={H} fill="url(#m3-sky)" />
        <ellipse
          cx={W / 2}
          cy={H / 2 + H * 0.1}
          rx={W * 0.44}
          ry={H * 0.26}
          fill="rgba(20,35,32,0.28)"
          filter="url(#m3-blur)"
          opacity="0.5"
        />
        <rect width={W} height={H} fill="url(#m3-glow)" />

        {/* 沙盘底座 */}
        <polygon points={scene.poly(scene.plateBottom)} fill="var(--b3-slab)" />
        <polygon
          points={scene.poly(scene.plate)}
          fill="var(--b3-ground)"
          stroke="var(--b3-edge)"
          strokeWidth="1.2"
        />

        {/* 绿化 */}
        {scene.lawns.map((l) => (
          <polygon key={l.key} points={l.points} fill={l.alt ? '#dbe7cf' : '#e2ebd7'} />
        ))}

        {/* 道路 */}
        {scene.roads.map((r) => (
          <path
            key={r.key}
            d={r.d}
            fill="none"
            stroke="#f8f9f5"
            strokeWidth={26 * scene.scale}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}

        {/* 中心广场 */}
        <ellipse
          cx={scene.project(PLAZA.cx, PLAZA.cy, 0).x}
          cy={scene.project(PLAZA.cx, PLAZA.cy, 0).y}
          rx={PLAZA.r * scene.scale}
          ry={PLAZA.r * scene.scale * Math.abs(Math.cos(cam.tilt))}
          fill="#f2f4ec"
          stroke="#d5dbd0"
          strokeWidth="1"
        />

        {/* 建筑投影 */}
        {scene.buildings.map((b) => (
          <polygon
            key={`sh-${b.key}`}
            points={b.shadowPts}
            fill="rgba(16,26,24,0.14)"
            stroke="none"
          />
        ))}

        {/* 建筑与树（按进深排序） */}
        {layered.map((item) => item.node)}

        {/* 设施标注 */}
        {scene.markers.map((m) => {
          const isActive = m.f.id === activeId
          const isHover = m.f.id === hovered
          const showLabel = isActive || isHover
          const labelText = m.f.name
          const labelW = labelText.length * 11.4 + 18
          return (
            <g
              key={m.f.id}
              className="marker m3-marker"
              data-cat={m.f.category}
              data-status={m.f.status}
              data-active={isActive}
              role="button"
              tabIndex={0}
              aria-label={`${m.f.name}，${m.meta.label}，${m.f.building}${m.f.floor}，点击查看详情`}
              onClick={() => {
                onSelect(m.f.id)
                onOpenDetail(m.f.id)
              }}
              onMouseEnter={() => onHover(m.f.id)}
              onMouseLeave={() => onHover(null)}
              onFocus={() => onHover(m.f.id)}
              onBlur={() => onHover(null)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onSelect(m.f.id)
                  onOpenDetail(m.f.id)
                }
              }}
            >
              {/* 地面锚点 + 立杆 */}
              <line
                x1={m.pole.x1}
                y1={m.pole.y1}
                x2={m.pole.x2}
                y2={m.pole.y2}
                stroke="var(--cat)"
                strokeWidth="1.6"
                strokeOpacity="0.5"
                strokeLinecap="round"
              />
              <ellipse
                cx={m.pole.x1}
                cy={m.pole.y1}
                rx={rBody * 0.5}
                ry={rBody * 0.24}
                fill="var(--cat)"
                fillOpacity="0.35"
              />
              <g transform={`translate(${m.head.x.toFixed(1)} ${m.head.y.toFixed(1)})`}>
                <circle className="marker__halo" r={rOuter + 8} cx="0" cy="0" />
                <circle className="marker__ring" r={rOuter + 4} cx="0" cy="0" />
                <circle className="marker__outer" r={rOuter} cx="0" cy="0" />
                <circle className="marker__body" r={rBody} cx="0" cy="0" />
                <g
                  transform={`translate(${-rBody} ${-rBody}) scale(${glyph})`}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  dangerouslySetInnerHTML={{ __html: ICON_PATHS[m.meta.icon] ?? '' }}
                />
                {m.f.status !== 'open' && (
                  <circle
                    r={compact ? 3 : 4}
                    cx={rOuter - 4}
                    cy={-rOuter + 4}
                    fill={m.f.status === 'closed' ? '#8d9691' : '#b57312'}
                    stroke="#fff"
                    strokeWidth="1.4"
                  />
                )}
                {showLabel && (
                  <g transform={`translate(${-labelW / 2} ${-rOuter - 28})`}>
                    <rect className="marker__label-bg" width={labelW} height="22" rx="7" />
                    <text className="marker__label-text" x="9" y="15">
                      {labelText}
                    </text>
                  </g>
                )}
              </g>
            </g>
          )
        })}
      </svg>
    </div>
  )
}
