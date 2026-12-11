import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js'
import { BUILDINGS, GATES } from '../data/campus.ts'
import { ICON_PATHS } from '../components/Icon'
import { CATEGORY_MAP, type Facility } from '../data/types.ts'
import type { MapAnalysisMode } from '../map-route/CampusRoadLayer.tsx'
import { edgeGeometry } from '../map-route/roadGeometry.ts'
import { routeNodesById, campusRoadGraph } from '../map-route/campusRoadGraph.ts'
import { slopeBand } from '../map-route/terrainData.ts'
import type { MapRouteDisplay, MapRoutePicking } from '../map-route/RouteOverlay.tsx'
import type { ReachabilityAnalysis, ReachabilityStatus } from '../map-route/reachability.ts'
import {
  groundHeight, setRenderRelief,
  PROTOTYPE_EDGES,
  PROTOTYPE_FACILITIES,
  groundedPlanPoints,
  planToWorld,
  prototypeBuilding,
} from './sceneData.ts'
import { createAnalysisVisual, disposeAnalysisVisual, type AnalysisVisual } from './analysis.ts'
import { facilityInk, getVisualPalette } from './visualPalette'
import { createMaterials, disposeMaterials, type PrototypeMaterials } from './materials.ts'
import { buildStaticScene, type SceneLabels } from './sceneBuilder.ts'
import { createDisplayRoutes, createDisplayFacilities } from './routes.ts'
import { createRibbon } from './geometry.ts'
import './campusWebGL.css'

export interface CampusFocusRequest {
  x: number
  y: number
  zoom?: number
  nonce?: number
}

export interface CampusWebGLHandle {
  zoomBy: (factor: number) => void
  reset: () => void
  focus: (x: number, y: number, zoom?: number) => void
  focusBuilding: (buildingId: string) => void
  rampView: () => void
  terrainView: () => void
  overhead: () => void
  resetNorth: () => void
}

interface CampusWebGLRendererProps {
  relief: import('./relief').Relief
  facilities: Facility[]
  activeId: string | null
  onSelect: (id: string) => void
  onOpenDetail: (id: string) => void
  mode: MapAnalysisMode
  routeDisplay?: MapRouteDisplay
  routePicking?: MapRoutePicking
  reachability?: ReachabilityAnalysis
  focusedEdgeId?: string | null
  focusRequest?: CampusFocusRequest | null
  slopeLimit?: number | null
  labels?: boolean
  markers?: boolean
  debugRoads?: boolean
  active?: boolean
  onFallback?: (reason: string) => void
  onReady?: () => void
}

interface LabelEntry {
  object: CSS2DObject
  element: HTMLElement
  kind: 'building' | 'access' | 'facility' | 'gate'
  id?: string
}

interface EntryLabelEntry {
  object: CSS2DObject
  element: HTMLElement
  status: ReachabilityStatus
}

interface SceneApi {
  renderer: THREE.WebGLRenderer
  labelRenderer: CSS2DRenderer
  scene: THREE.Scene
  camera: THREE.OrthographicCamera
  controls: OrbitControls
  materials: PrototypeMaterials
  staticRoot: THREE.Group
  labels: SceneLabels
  buildingProxies: THREE.Mesh[]
  labelEntries: LabelEntry[]
  facilityLabels: Map<string, LabelEntry>
  entryLabels: EntryLabelEntry[]
  closedLabels: { object: CSS2DObject; element: HTMLElement }[]
  nodeMarkers: THREE.InstancedMesh
  debugGroup?: THREE.Group
  debugLabels: { object: CSS2DObject; element: HTMLElement }[]
  routeGroup?: THREE.Group
  facilityGroup?: THREE.Group
  analysis?: AnalysisVisual
  focusGroup?: THREE.Group
  routePicking?: MapRoutePicking
  routeDisplay?: MapRouteDisplay
  facilities: Facility[]
  activeId: string | null
  labelsOn: boolean
  debugRoads: boolean
  mode: MapAnalysisMode
  focusCamera: (x: number, y: number, zoom?: number, animate?: boolean) => void
  resetCamera: () => void
  rampView: () => void
  terrainView: () => void
  overhead: () => void
  resetNorth: () => void
  zoomBy: (factor: number) => void
  applyLabels: () => void
  resize: () => void
  dispose: () => void
}

const DEFAULT_FRUSTUM = 60
const DEFAULT_DIRECTION = new THREE.Vector3(-0.48, 1.08, 1.04).normalize()
const REDUCED_MOTION = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function statusLabel(status: ReachabilityStatus) {
  if (status === 'reachable') return '可达'
  if (status === 'conditional') return '条件可达'
  if (status === 'unreachable') return '不可达'
  return '未知'
}

const statusClass: Record<ReachabilityStatus, string> = {
  reachable: 'is-reachable',
  conditional: 'is-conditional',
  unreachable: 'is-unreachable',
  unknown: 'is-unknown',
}

export const CampusWebGLRenderer = forwardRef<CampusWebGLHandle, CampusWebGLRendererProps>(
  function CampusWebGLRenderer({
    relief,
    facilities,
    activeId,
    onSelect,
    onOpenDetail,
    mode,
    routeDisplay,
    routePicking,
    reachability,
    focusedEdgeId,
    focusRequest,
    slopeLimit,
    labels = true,
    markers = true,
    debugRoads = false,
    active = true,
    onFallback,
    onReady,
  }, ref) {
    const hostRef = useRef<HTMLDivElement>(null)
    const apiRef = useRef<SceneApi>()
    const savedView = useRef<{target: THREE.Vector3; offset: THREE.Vector3; zoom: number}>()
    const [ready, setReady] = useState(0)
    const [error, setError] = useState<string>()
    const propsRef = useRef({ facilities, activeId, mode, routeDisplay, routePicking, labels })
    propsRef.current = { facilities, activeId, mode, routeDisplay, routePicking, labels }
    const callbacksRef = useRef({ onSelect, onOpenDetail, onFallback, onReady })
    callbacksRef.current = { onSelect, onOpenDetail, onFallback, onReady }
    const activeRef = useRef(active)
    useEffect(() => { activeRef.current = active }, [active])

    useImperativeHandle(ref, () => ({
      zoomBy: (factor: number) => apiRef.current?.zoomBy(factor),
      reset: () => apiRef.current?.resetCamera(),
      focus: (x: number, y: number, zoom?: number) => apiRef.current?.focusCamera(x, y, zoom, true),
      focusBuilding: (buildingId: string) => {
        const building = BUILDINGS.find((item) => item.id === buildingId)
        if (building) apiRef.current?.focusCamera(
          building.x + building.w / 2,
          building.y + building.h / 2,
          2.2,
          true,
        )
      },
      rampView: () => apiRef.current?.rampView(),
      terrainView: () => apiRef.current?.terrainView(),
      overhead: () => apiRef.current?.overhead(),
      resetNorth: () => apiRef.current?.resetNorth(),
    }), [])

    useEffect(() => {
      const host = hostRef.current
      if (!host) return
      setRenderRelief(relief)
      const startedAt = performance.now()
      let renderer: THREE.WebGLRenderer
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
      } catch (creationError) {
        const reason = creationError instanceof Error ? creationError.message : 'WebGL 初始化失败'
        setError(reason)
        callbacksRef.current.onFallback?.(reason)
        return
      }

      const pixelRatio = Math.min(window.devicePixelRatio || 1, window.innerWidth < 700 ? 1.25 : 1.5)
      renderer.setPixelRatio(pixelRatio)
      renderer.setSize(Math.max(host.clientWidth, 1), Math.max(host.clientHeight, 1))
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = THREE.PCFSoftShadowMap
      renderer.toneMapping = THREE.NoToneMapping
      renderer.outputColorSpace = THREE.SRGBColorSpace
      renderer.domElement.className = 'campus-webgl-canvas'
      renderer.domElement.setAttribute('role', 'img')
      renderer.domElement.setAttribute('aria-label', '青松大学三维校园地图，可拖动旋转、滚轮缩放、右键平移')
      host.appendChild(renderer.domElement)

      const labelRenderer = new CSS2DRenderer()
      labelRenderer.domElement.className = 'campus-webgl-label-layer'
      labelRenderer.domElement.style.position = 'absolute'
      labelRenderer.domElement.style.inset = '0'
      labelRenderer.domElement.style.pointerEvents = 'none'
      host.appendChild(labelRenderer.domElement)

      const scene = new THREE.Scene()
      const background = new THREE.Color('#e7ece7')
      scene.background = background
      // The entire orthographic tabletop is within reading distance.
      const camera = new THREE.OrthographicCamera(-40, 40, 30, -30, 0.1, 320)
      const controls = new OrbitControls(camera, renderer.domElement)
      controls.enableDamping = true
      controls.dampingFactor = 0.075
      controls.screenSpacePanning = true
      controls.minZoom = 0.55
      controls.maxZoom = 5
      controls.minPolarAngle = 0.001
      controls.maxPolarAngle = 1.48
      controls.enablePan = true

      const palette = getVisualPalette(window.location.search)
      const hemi = new THREE.HemisphereLight('#eaf4ff', '#adb7a4', palette.hemisphere)
      scene.add(hemi)
      const ambient = new THREE.AmbientLight('#f8fbff', palette.ambient)
      scene.add(ambient)
      const sun = new THREE.DirectionalLight('#fff6e6', palette.sun)
      sun.position.set(-32, 70, -48)
      sun.castShadow = true
      const shadowSize = window.innerWidth < 700 ? 1024 : 2048
      sun.shadow.mapSize.set(shadowSize, shadowSize)
      sun.shadow.camera.left = -54
      sun.shadow.camera.right = 54
      sun.shadow.camera.top = 54
      sun.shadow.camera.bottom = -54
      sun.shadow.camera.near = 1
      sun.shadow.camera.far = 180
      sun.shadow.bias = -0.0003
      sun.shadow.normalBias = 0.035
      scene.add(sun)
      scene.add(sun.target)
      const fill = new THREE.DirectionalLight('#cfe2ef', palette.fill)
      fill.position.set(-45, 30, 32)
      scene.add(fill)

      const materials = createMaterials(palette)
      const built = buildStaticScene(materials, palette)
      scene.add(built.root)

      const labelEntries: LabelEntry[] = []
      const facilityLabels = new Map<string, LabelEntry>()
      const entryLabels: EntryLabelEntry[] = []
      const closedLabels: { object: CSS2DObject; element: HTMLElement }[] = []
      const debugLabels: { object: CSS2DObject; element: HTMLElement }[] = []

      const addLabel = (
        text: string,
        position: THREE.Vector3,
        kind: LabelEntry['kind'],
        className: string,
        id?: string,
      ) => {
        const element = document.createElement('div')
        element.className = `campus-webgl-label ${className}`
        element.textContent = text
        const object = new CSS2DObject(element)
        object.position.copy(position)
        scene.add(object)
        const entry = { object, element, kind, id }
        labelEntries.push(entry)
        return entry
      }

      built.labels.building.forEach((label) => {
        addLabel(label.name, label.position, 'building', 'campus-webgl-label--building', label.name)
      })
      const overviewBuildings = new Set([
        '图书馆', '第一教学楼', '第二教学楼', '实验中心', '大学生活动中心', '学生食堂', '体育馆', '校医院',
      ])
      GATES.forEach((gate) => {
        const point = planToWorld(gate.x, gate.y, groundHeight(gate.x, gate.y) + 0.8)
        addLabel(gate.name, new THREE.Vector3(point.x, point.y, point.z), 'gate', 'campus-webgl-label--gate')
      })
      if (built.labels.elevator) {
        addLabel(built.labels.elevator.name, built.labels.elevator.position, 'access', 'campus-webgl-label--access')
      }
      if (built.labels.stairs) {
        addLabel(built.labels.stairs.name, built.labels.stairs.position, 'access', 'campus-webgl-label--access')
      }
      PROTOTYPE_FACILITIES.forEach(({ facility, point }) => {
        const entry = addLabel(
          facility.name,
          new THREE.Vector3(point.x, point.y + 1.05, point.z),
          'facility',
          'campus-webgl-label--facility',
          facility.id,
        )
        const badge = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
        badge.setAttribute('viewBox', '0 0 24 24')
        badge.setAttribute('aria-hidden', 'true')
        badge.innerHTML = ICON_PATHS[CATEGORY_MAP[facility.category].icon]
        const caption = document.createElement('span')
        caption.textContent = facility.name
        entry.element.replaceChildren(badge, caption)
        entry.element.style.setProperty('--facility-ink', facilityInk[facility.category])
        facilityLabels.set(facility.id, entry)
      })

      const buildingProxies: THREE.Mesh[] = []
      const proxyMaterial = new THREE.MeshBasicMaterial({ visible: false })
      for (const building of BUILDINGS) {
        const proto = prototypeBuilding(building.id)
        if (!proto) continue
        const geometry = new THREE.BoxGeometry(
          building.w * 0.075 + 0.4,
          Math.max(proto.heightWorld, 0.8),
          building.h * 0.075 + 0.4,
        )
        const proxy = new THREE.Mesh(geometry, proxyMaterial)
        proxy.position.set(
          planToWorld(building.x + building.w / 2, building.y + building.h / 2, proto.baseMeters).x,
          proto.baseY + proto.heightWorld / 2,
          planToWorld(building.x + building.w / 2, building.y + building.h / 2, proto.baseMeters).z,
        )
        proxy.userData.buildingId = building.id
        proxy.name = `building-pick-${building.id}`
        scene.add(proxy)
        buildingProxies.push(proxy)
      }

      const nodePositions: THREE.Vector3[] = []
      const nodeIds: string[] = []
      campusRoadGraph.nodes.forEach((node) => {
        const point = planToWorld(node.x, node.y, groundHeight(node.x, node.y) + 0.28)
        nodePositions.push(new THREE.Vector3(point.x, point.y, point.z))
        nodeIds.push(node.id)
      })
      const nodeMarkers = new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.075, 8, 6),
        new THREE.MeshBasicMaterial({ color: '#247f94', transparent: true, opacity: 0.78, depthWrite: false }),
        nodePositions.length,
      )
      const nodeMatrix = new THREE.Matrix4()
      nodePositions.forEach((point, index) => {
        nodeMatrix.makeTranslation(point.x, point.y, point.z)
        nodeMarkers.setMatrixAt(index, nodeMatrix)
      })
      nodeMarkers.instanceMatrix.needsUpdate = true
      nodeMarkers.visible = false
      nodeMarkers.name = 'route-pick-nodes'
      scene.add(nodeMarkers)

      const getTargetElevation = (x: number, y: number) => planToWorld(x, y, groundHeight(x, y)).y
      const campusCenterX = 560
      const campusCenterY = 368
      const defaultTarget = new THREE.Vector3(
        planToWorld(campusCenterX, campusCenterY, 0).x,
        getTargetElevation(campusCenterX, campusCenterY) + 2.4,
        planToWorld(campusCenterX, campusCenterY, 0).z,
      )
      let frustum = DEFAULT_FRUSTUM
      let tween: {
        fromTarget: THREE.Vector3
        toTarget: THREE.Vector3
        fromPosition: THREE.Vector3
        toPosition: THREE.Vector3
        fromZoom: number
        toZoom: number
        start: number
        duration: number
      } | null = null
      const cameraDistance = 110

      let needsRender = true
      const resize = () => {
        needsRender = true
        const width = Math.max(host.clientWidth, 1)
        const height = Math.max(host.clientHeight, 1)
        const aspect = width / height
        frustum = Math.max(DEFAULT_FRUSTUM, 84 / Math.max(aspect, 0.55))
        camera.left = -frustum * aspect / 2
        camera.right = frustum * aspect / 2
        camera.top = frustum / 2
        camera.bottom = -frustum / 2
        camera.updateProjectionMatrix()
        renderer.setSize(width, height)
        labelRenderer.setSize(width, height)
      }

      const applyDefault = () => {
        tween = null
        controls.target.copy(defaultTarget)
        camera.position.copy(defaultTarget).add(DEFAULT_DIRECTION.clone().multiplyScalar(cameraDistance))
        camera.zoom = 0.88
        camera.updateProjectionMatrix()
        controls.update()
      }

      const focusCamera = (x: number, y: number, zoom = 1.8, animate = true) => {
        const base = planToWorld(x, y, groundHeight(x, y) + 0.6)
        const target = new THREE.Vector3(base.x, base.y, base.z)
        const direction = camera.position.clone().sub(controls.target).normalize()
        const position = target.clone().add(direction.multiplyScalar(cameraDistance))
        const nextZoom = Math.min(4.2, Math.max(1.05, zoom))
        if (!animate || REDUCED_MOTION()) {
          tween = null
          controls.target.copy(target)
          camera.position.copy(position)
          camera.zoom = nextZoom
          camera.updateProjectionMatrix()
          controls.update()
          return
        }
        tween = {
          fromTarget: controls.target.clone(),
          toTarget: target,
          fromPosition: camera.position.clone(),
          toPosition: position,
          fromZoom: camera.zoom,
          toZoom: nextZoom,
          start: performance.now(),
          duration: 420,
        }
      }

      const resetNorth = () => {
        const target = controls.target.clone()
        const direction = new THREE.Vector3(0, 1.12, 1).normalize()
        camera.position.copy(target).add(direction.multiplyScalar(cameraDistance))
        tween = null
        controls.update()
      }

      const zoomBy = (factor: number) => {
        camera.zoom = Math.min(5, Math.max(0.55, camera.zoom * factor))
        camera.updateProjectionMatrix()
        controls.update()
      }

      const applyLabels = () => {
        needsRender = true
        const api = apiRef.current
        if (!api) return
        if (api.debugRoads) {
          api.labelEntries.forEach(({ object, element }) => { object.visible = false; element.style.display = 'none' })
          api.entryLabels.forEach(({ object, element }) => { object.visible = false; element.style.display = 'none' })
          api.closedLabels.forEach(({ object, element }) => { object.visible = false; element.style.display = 'none' })
          return
        }
        const labelsOn = api.labelsOn
        const zoom = api.camera.zoom
        const relevant = new Set(api.routeDisplay?.relevantFacilities ?? [])
        api.labelEntries.forEach((entry) => {
          let visible = labelsOn
          if (entry.kind === 'building') {
            entry.element.dataset.selected = String(Boolean(api.activeId) && api.facilities.some(
              facility => facility.id === api.activeId && facility.building === entry.id,
            ))
          }
          if (entry.kind === 'building' && !overviewBuildings.has(entry.id ?? '') && zoom < 0.83) {
            visible = false
          }
          if (entry.kind === 'facility') {
            const selected = entry.id === api.activeId
            const onRoute = relevant.has(entry.id ?? '')
            entry.element.dataset.compact = String(zoom < 1.65 && !selected)
            entry.element.dataset.muted = String(api.mode === 'route' && !selected && !onRoute)
            visible = visible && Boolean(api.facilityGroup?.visible) && (zoom >= 0.83 || selected || onRoute)
          } else if (entry.kind === 'access') {
            visible = visible && zoom > 1.28
          }
          entry.object.visible = visible
          entry.element.style.display = visible ? '' : 'none'
        })
        api.entryLabels.forEach((entry) => {
          const visible = labelsOn && api.mode === 'access' && entry.status !== 'reachable'
          entry.object.visible = visible
          entry.element.style.display = visible ? '' : 'none'
        })
        api.closedLabels.forEach(({ object, element }) => {
          const visible = labelsOn && (!element.dataset.detail || zoom >= 1.65)
          object.visible = visible
          element.style.display = visible ? '' : 'none'
        })
        api.labelEntries.forEach((entry) => { entry.element.style.visibility = '' })
        api.entryLabels.forEach((entry) => { entry.element.style.visibility = '' })
        api.closedLabels.forEach(({ element }) => { element.style.visibility = '' })
      }

      const badgeOffsets = new WeakMap<HTMLElement, number>()
      const resolveLabels = () => {
        const api = apiRef.current
        if (!api) return
        const hostRect = host.getBoundingClientRect()
        const controlRect = document.querySelector('.map-controls')?.getBoundingClientRect()
        const items = [
          ...api.labelEntries.map((entry) => {
            const facility = entry.kind === 'facility' ? PROTOTYPE_FACILITIES.find((item) => item.facility.id === entry.id)?.facility : undefined
            const relevant = api.routeDisplay?.relevantFacilities.includes(entry.id ?? '')
            const priority = entry.id === api.activeId ? 100
              : relevant ? 92
                : entry.kind === 'building' ? (overviewBuildings.has(entry.id ?? '') ? 82 : 68)
                  : entry.kind === 'gate' ? 44
                    : entry.kind === 'access' ? 56 : facility ? 40 : 20
            return { entry, priority }
          }),
          ...api.entryLabels.map((entry) => ({
            entry: { object: entry.object, element: entry.element },
            priority: 24,
          })),
          ...api.closedLabels.map((entry) => ({
            entry: { object: entry.object, element: entry.element },
            priority: entry.element.dataset.detail ? 103 : entry.element.dataset.endpoint ? 110 : 96,
          })),
        ].filter(({ entry }) => {
          const display = entry.element.style.display
          return display !== 'none'
        }).sort((a, b) => b.priority - a.priority)
        const placed: DOMRect[] = []
        // Read all bounds before writing any visibility or badge offsets.
        const bounds = items.map(({ entry }) => entry.element.getBoundingClientRect())
        for (const [i, { entry }] of items.entries()) {
          const measured = bounds[i]
          const oldOffset = badgeOffsets.get(entry.element) ?? 0
          const rect = new DOMRect(measured.x - oldOffset, measured.y, measured.width, measured.height)
          if (!rect.width || !rect.height) {
            entry.element.style.visibility = 'hidden'
            continue
          }
          const outside = rect.right < hostRect.left + 4 || rect.left > hostRect.right - 4 ||
            rect.bottom < hostRect.top + 4 || rect.top > hostRect.bottom - 4
          const hitsControl = controlRect && !(rect.right < controlRect.left || rect.left > controlRect.right || rect.bottom < controlRect.top || rect.top > controlRect.bottom)
          const canMove = entry.element.dataset.compact === 'true' && entry.element.dataset.muted === 'false'
          const offsets = canMove ? [0, rect.width + 3, -rect.width - 3] : [0]
          const offset = offsets.find(dx => {
            const left = rect.left + dx, right = rect.right + dx
            if (dx && (left < hostRect.left || right > hostRect.right || (controlRect &&
              right >= controlRect.left && left <= controlRect.right && rect.bottom >= controlRect.top && rect.top <= controlRect.bottom))) return false
            return placed.every(other => right < other.left - 2 || left > other.right + 2 ||
              rect.bottom < other.top - 2 || rect.top > other.bottom + 2)
          })
          if (outside || offset === undefined || hitsControl) {
            entry.element.style.visibility = 'hidden'
          } else {
            if (oldOffset !== offset) {
              entry.element.style.translate = offset ? `${offset}px 0` : ''
              badgeOffsets.set(entry.element, offset)
            }
            rect.x += offset
            placed.push(rect)
          }
        }
      }

      const api: SceneApi = {
        renderer,
        labelRenderer,
        scene,
        camera,
        controls,
        materials,
        staticRoot: built.root,
        labels: built.labels,
        buildingProxies,
        labelEntries,
        facilityLabels,
        entryLabels,
        closedLabels,
        nodeMarkers,
        debugLabels,
        facilities,
        activeId,
        labelsOn: labels,
        debugRoads,
        mode,
        focusCamera,
        resetCamera: applyDefault,
        rampView: () => {
          focusCamera(316, 290, 3, false)
          camera.position.copy(controls.target).add(new THREE.Vector3(80, 52, 48))
          controls.update()
        },
        terrainView: () => {
          applyDefault()
          camera.position.copy(defaultTarget).add(new THREE.Vector3(-80, 66, 48))
          controls.update()
        },
        overhead: () => {
          tween = null
          camera.position.copy(controls.target).add(new THREE.Vector3(0, cameraDistance, 0.01))
          controls.update()
        },
        resetNorth,
        zoomBy,
        applyLabels,
        resize,
        dispose: () => {},
      }
      apiRef.current = api
      ;(window as Window & { __V6_DEBUG__?: SceneApi }).__V6_DEBUG__ = api
      resize()
      applyDefault()
      const saved = savedView.current
      if (saved) {
        controls.target.copy(saved.target)
        camera.position.copy(controls.target).add(saved.offset)
        camera.zoom = saved.zoom
        camera.updateProjectionMatrix()
        controls.update()
      }
      const resizeObserver = new ResizeObserver(() => resize())
      resizeObserver.observe(host)
      const cancelTween = () => { tween = null }
      controls.addEventListener('start', cancelTween)
      let lastLabelZoom = camera.zoom
      const cameraChanged = () => {
        needsRender = true
        // Rotation moves the CSS2D anchors, but doesn't change which label tier applies.
        if (camera.zoom !== lastLabelZoom) {
          lastLabelZoom = camera.zoom
          applyLabels()
        }
      }
      controls.addEventListener('change', cameraChanged)

      const initMs = Math.round(performance.now() - startedAt)
      let lastStats = performance.now()
      let fpsFrames = 0
      let lastDraw = 0
      let lastLabelResolve = 0
      let shadowsFrozen = false
      let stopped = false
      let raf = 0
      let pointerStart: { x: number; y: number } | null = null
      let pointerMoved = false

      const pickAt = (event: PointerEvent) => {
        if (!pointerStart || pointerMoved) return
        const rect = renderer.domElement.getBoundingClientRect()
        const x = ((event.clientX - rect.left) / rect.width) * 2 - 1
        const y = -((event.clientY - rect.top) / rect.height) * 2 + 1
        const picking = api.routePicking
        if (picking) {
          let best: { id: string; distance: number } | undefined
          nodePositions.forEach((point, index) => {
            const projected = point.clone().project(camera)
            if (projected.z < -1 || projected.z > 1) return
            const px = (projected.x * 0.5 + 0.5) * rect.width
            const py = (-projected.y * 0.5 + 0.5) * rect.height
            const distance = Math.hypot(px - (event.clientX - rect.left), py - (event.clientY - rect.top))
            if (distance < 34 && (!best || distance < best.distance)) {
              best = { id: nodeIds[index], distance }
            }
          })
          if (best) picking.onPick(best.id)
          return
        }

        const raycaster = new THREE.Raycaster()
        raycaster.setFromCamera(new THREE.Vector2(x, y), camera)
        const facility = api.facilityGroup
          ? raycaster.intersectObjects(api.facilityGroup.children, true)
            .map((hit) => {
              let current: THREE.Object3D | null = hit.object
              while (current && !current.userData.facilityId) current = current.parent
              return current?.userData.facilityId as string | undefined
            })
            .find(Boolean)
          : undefined
        if (facility) {
          const data = PROTOTYPE_FACILITIES.find((item) => item.facility.id === facility)?.facility
          if (data) api.focusCamera(data.x, data.y, 2.1, true)
          callbacksRef.current.onSelect(facility)
          callbacksRef.current.onOpenDetail(facility)
          return
        }
        const building = raycaster.intersectObjects(buildingProxies)
          .map((hit) => hit.object.userData.buildingId as string | undefined)
          .find(Boolean)
        if (building) {
          const buildingName = BUILDINGS.find((item) => item.id === building)?.name
          const target = propsRef.current.facilities.find((item) => item.building === buildingName)
          if (target) {
            const data = target
            const buildingShape = BUILDINGS.find((item) => item.id === building)
            if (buildingShape) api.focusCamera(buildingShape.x + buildingShape.w / 2, buildingShape.y + buildingShape.h / 2, 2.05, true)
            callbacksRef.current.onSelect(data.id)
          }
        }
      }

      const onPointerDown = (event: PointerEvent) => {
        pointerStart = { x: event.clientX, y: event.clientY }
        pointerMoved = false
        cancelTween()
      }
      const onPointerMove = (event: PointerEvent) => {
        if (!pointerStart) return
        if (Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 5) pointerMoved = true
      }
      const onPointerUp = (event: PointerEvent) => {
        pickAt(event)
        pointerStart = null
        pointerMoved = false
      }
      renderer.domElement.addEventListener('pointerdown', onPointerDown)
      renderer.domElement.addEventListener('pointermove', onPointerMove)
      renderer.domElement.addEventListener('pointerup', onPointerUp)
      renderer.domElement.addEventListener('pointercancel', onPointerUp)

      const onContextLost = (event?: Event) => {
        event?.preventDefault()
        if (stopped) return
        stopped = true
        cancelAnimationFrame(raf)
        const reason = 'WebGL 上下文丢失，已切换到 V5 SVG 兼容地图。'
        setError(reason)
        callbacksRef.current.onFallback?.(reason)
      }
      renderer.domElement.addEventListener('webglcontextlost', onContextLost)

      const animate = (now: number) => {
        if (stopped) return
        raf = requestAnimationFrame(animate)
        if (!activeRef.current || document.hidden) {
          lastStats = now
          return
        }
        if (tween) {
          needsRender = true
          const progress = Math.min(1, (now - tween.start) / tween.duration)
          const eased = 1 - (1 - progress) ** 3
          controls.target.lerpVectors(tween.fromTarget, tween.toTarget, eased)
          camera.position.lerpVectors(tween.fromPosition, tween.toPosition, eased)
          camera.zoom = tween.fromZoom + (tween.toZoom - tween.fromZoom) * eased
          camera.updateProjectionMatrix()
          if (progress >= 1) tween = null
        }
        controls.update()
        if (needsRender) {
          // loseContext() 立即生效，webglcontextlost 事件可能晚于当前动画帧。
          const gl = renderer.getContext()
          if (gl.isContextLost()) return onContextLost()
          try {
            renderer.render(scene, camera)
          } catch (error) {
            if (!gl.isContextLost()) throw error
            return onContextLost()
          }
          labelRenderer.render(scene, camera)
          lastDraw = now
          needsRender = false
          fpsFrames++
        }
        if (!shadowsFrozen) {
          renderer.shadowMap.autoUpdate = false
          shadowsFrozen = true
        }
        if (now - lastLabelResolve > 260 && lastLabelResolve < lastDraw) {
          resolveLabels()
          lastLabelResolve = now
        }
        if (now - lastStats > 900) {
          const stats = {
            fps: Math.round(fpsFrames * 1000 / (now - lastStats)),
            calls: renderer.info.render.calls,
            triangles: renderer.info.render.triangles,
            geometries: renderer.info.memory.geometries,
            objects: (() => { let count = 0; scene.traverse(() => { count++ }); return count })(),
            initMs,
            labels: api.labelsOn,
            mode: api.mode,
            activeId: api.activeId,
            analysisChildren: api.analysis?.group.children.length ?? 0,
            analysisEntryLabels: api.entryLabels.length,
            analysisVisible: api.analysis?.group.visible ?? false,
          }
          ;(window as Window & { __V6_FULL_STATS__?: typeof stats }).__V6_FULL_STATS__ = stats
          fpsFrames = 0
          lastStats = now
        }
      }
      raf = requestAnimationFrame(animate)
      api.applyLabels()
      setReady((value) => value + 1)
      callbacksRef.current.onReady?.()

      const dispose = () => {
        savedView.current = {
          target: controls.target.clone(), zoom: camera.zoom,
          offset: camera.position.clone().sub(controls.target),
        }
        stopped = true
        cancelAnimationFrame(raf)
        resizeObserver.disconnect()
        controls.removeEventListener?.('start', cancelTween)
        controls.removeEventListener?.('change', cameraChanged)
        renderer.domElement.removeEventListener('pointerdown', onPointerDown)
        renderer.domElement.removeEventListener('pointermove', onPointerMove)
        renderer.domElement.removeEventListener('pointerup', onPointerUp)
        renderer.domElement.removeEventListener('pointercancel', onPointerUp)
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost)
        controls.dispose()
        sun.shadow.dispose()
        if (api.analysis) disposeAnalysisVisual(api.analysis)
        api.entryLabels.forEach(({ object, element }) => { object.removeFromParent(); element.remove() })
        api.closedLabels.forEach(({ object, element }) => { object.removeFromParent(); element.remove() })
        api.buildingProxies.forEach((proxy) => { proxy.geometry.dispose(); (proxy.material as THREE.Material).dispose() });
        const nodeMarkerMaterial = api.nodeMarkers.material
        if (Array.isArray(nodeMarkerMaterial)) nodeMarkerMaterial.forEach((material) => material.dispose())
        else nodeMarkerMaterial.dispose();
        delete (window as Window & { __V6_DEBUG__?: SceneApi }).__V6_DEBUG__
        scene.traverse((object) => {
          if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.LineSegments) {
            object.geometry.dispose()
          }
        })
        disposeMaterials(materials)
        labelEntries.forEach(({ object, element }) => {
          object.removeFromParent()
          element.remove()
        })
        renderer.dispose()
        renderer.forceContextLoss()
        renderer.domElement.remove()
        labelRenderer.domElement.remove()
        apiRef.current = undefined
      }
      api.dispose = dispose
      return dispose
    }, [relief])

    useEffect(() => {
      const api = apiRef.current
      if (!api || !ready) return
      api.facilities = facilities
      api.routeDisplay = routeDisplay
      api.activeId = activeId
      api.labelsOn = labels
      api.mode = mode
      api.routePicking = routePicking
      const routeGroup = api.routeGroup
      if (routeGroup) {
        api.scene.remove(routeGroup)
        routeGroup.traverse((object) => {
          if (object instanceof THREE.Mesh) object.geometry.dispose()
        })
      }
      api.routeGroup = createDisplayRoutes(routeDisplay, api.materials)
      api.routeGroup.visible = Boolean(routeDisplay)
      api.scene.add(api.routeGroup)
      api.closedLabels.forEach(({ object, element }) => { object.removeFromParent(); element.remove() })
      api.closedLabels.length = 0
      for (const endpoint of routeDisplay?.endpoints ?? []) {
        const p = planToWorld(endpoint.point.x, endpoint.point.y, groundHeight(endpoint.point.x, endpoint.point.y))
        const element = document.createElement('div')
        element.className = 'campus-webgl-label campus-webgl-label--endpoint'
        element.dataset.endpoint = endpoint.kind
        element.textContent = endpoint.kind === 'origin' ? '起' : '终'
        element.setAttribute('aria-label', endpoint.kind === 'origin' ? '起点' : '终点')
        const object = new CSS2DObject(element)
        object.position.set(p.x, p.y + 0.58, p.z)
        api.scene.add(object)
        api.closedLabels.push({ object, element })
      }
      for (const limit of routeDisplay?.restricted ?? []) {
        const mid = limit.points[Math.floor(limit.points.length / 2)]
        if (!mid) continue
        const [p] = groundedPlanPoints([mid], 2)
        const element = document.createElement('div')
        element.className = 'campus-webgl-label campus-webgl-label--limit'
        element.dataset.detail = 'true'
        element.textContent = limit.label
        const object = new CSS2DObject(element)
        object.position.set(p.x, p.y + 0.2, p.z)
        api.scene.add(object)
        api.closedLabels.push({ object, element })
      }
      for (const restriction of routeDisplay?.closed ?? []) {
        if (!restriction.points.length) continue
        const middle = restriction.points[Math.floor(restriction.points.length / 2)]
        const [point] = groundedPlanPoints([middle], 3.8)
        const element = document.createElement('div')
        element.className = 'campus-webgl-label campus-webgl-label--closure'
        element.textContent = restriction.facility ? '必要设施停用' : restriction.status === 'maintenance' ? '道路维护' : '道路关闭'
        const object = new CSS2DObject(element)
        object.position.set(point.x, point.y, point.z)
        api.scene.add(object)
        api.closedLabels.push({ object, element })
      }
      api.applyLabels()
    }, [ready, routeDisplay])
    useEffect(() => {
      const api = apiRef.current
      if (!api || !ready) return
      api.facilities = facilities
      api.activeId = activeId
      api.facilityGroup?.traverse((object) => {
        if (object instanceof THREE.Mesh) object.geometry.dispose()
      })
      api.facilityGroup?.removeFromParent()
      api.facilityGroup = createDisplayFacilities(facilities, activeId, api.materials)
      api.facilityGroup.visible = markers
      api.scene.add(api.facilityGroup)
      api.labelEntries.forEach((entry) => {
        if (entry.kind === 'facility' && entry.id) {
          const facility = facilities.find((item) => item.id === entry.id)
          const caption = entry.element.querySelector('span')
          if (facility && caption) {
            caption.textContent = facility.status === 'maintenance' ? `${facility.name} · 维护中` : facility.name
            entry.element.dataset.status = facility.status
            entry.element.dataset.selected = String(entry.id === activeId)
          }
        }
      })
      api.applyLabels()
    }, [ready, facilities, activeId])
    useEffect(() => {
      const api = apiRef.current
      if (!api) return
      api.routePicking = routePicking
      api.labelsOn = labels
      api.mode = mode
      if (api.facilityGroup) api.facilityGroup.visible = markers
      api.applyLabels()
    }, [ready, routePicking, labels, mode, markers])

    useEffect(() => {
      const api = apiRef.current
      if (!api || !ready) return
      if (api.analysis) {
        disposeAnalysisVisual(api.analysis)
        api.scene.remove(api.analysis.group)
        api.entryLabels.forEach(({ object, element }) => { object.removeFromParent(); element.remove() })
        api.entryLabels.length = 0
        api.analysis = undefined
      }
      api.mode = mode
      if (mode !== 'slope' && mode !== 'access') {
        api.applyLabels()
        return
      }
      const visual = createAnalysisVisual(mode, reachability, slopeLimit, api.materials)
      api.analysis = visual
      api.scene.add(visual.group)
      visual.entryLabels.forEach((label) => {
        const element = document.createElement('div')
        element.className = `campus-webgl-label campus-webgl-label--access-status ${statusClass[label.status]}`
        element.textContent = `${label.name} · ${statusLabel(label.status)}`
        const object = new CSS2DObject(element)
        object.position.copy(label.position)
        api.scene.add(object)
        api.entryLabels.push({ object, element, status: label.status })
      })
      api.applyLabels()
    }, [ready, mode, reachability, slopeLimit])

    useEffect(() => {
      const api = apiRef.current
      if (!api || !ready) return
      api.debugRoads = debugRoads
      if (!debugRoads) {
        api.debugLabels.forEach(({ object, element }) => { object.removeFromParent(); element.remove() })
        api.debugLabels.length = 0
        if (api.debugGroup) {
          api.scene.remove(api.debugGroup)
          api.debugGroup.traverse((object) => {
            if (object instanceof THREE.Line) object.geometry.dispose()
            if (object instanceof THREE.Mesh) object.geometry.dispose()
          })
          api.debugGroup = undefined
        }
        Object.values(api.materials.building).forEach((tone) => {
          Object.values(tone).forEach((material) => { material.visible = true })
        })
        if (api.facilityGroup) api.facilityGroup.visible = markers
        if (api.routeGroup) api.routeGroup.visible = Boolean(api.routeDisplay)
        api.labelsOn = labels
        api.applyLabels()
        return
      }

      api.debugLabels.forEach(({ object, element }) => { object.removeFromParent(); element.remove() })
      api.debugLabels.length = 0
      if (api.debugGroup) {
        api.scene.remove(api.debugGroup)
        api.debugGroup.traverse((object) => {
          if (object instanceof THREE.Line) object.geometry.dispose()
          if (object instanceof THREE.Mesh) object.geometry.dispose()
        })
        api.debugGroup = undefined
      }
      Object.values(api.materials.building).forEach((tone) => {
        Object.values(tone).forEach((material) => { material.visible = false })
      })
      if (api.facilityGroup) api.facilityGroup.visible = false
      if (api.routeGroup) api.routeGroup.visible = false
      api.labelsOn = false
      api.debugRoads = true
      api.applyLabels()
      api.labelEntries.forEach(({ object, element }) => { object.visible = false; element.style.display = 'none' })
      api.entryLabels.forEach(({ object, element }) => { object.visible = false; element.style.display = 'none' })
      api.closedLabels.forEach(({ object, element }) => { object.visible = false; element.style.display = 'none' })

      const group = new THREE.Group()
      group.name = 'road-debug'
      const colors = { main: '#1c7b8d', secondary: '#4c8f73', stairs: '#8d5bb3', elevator: '#d47b2c' }
      for (const edge of PROTOTYPE_EDGES) {
        const points = groundedPlanPoints(edgeGeometry(edge), 0.55)
        const color = edge.kind === 'stairs' ? colors.stairs : edge.kind === 'elevator' ? colors.elevator : edge.main ? colors.main : colors.secondary
        const geometry = new THREE.BufferGeometry().setFromPoints(points.map((point) => new THREE.Vector3(point.x, point.y, point.z)))
        const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.95 }))
        line.renderOrder = 20
        group.add(line)
        const middle = points[Math.floor(points.length / 2)]
        const element = document.createElement('div')
        element.className = 'campus-webgl-label campus-webgl-label--debug'
        element.textContent = edge.id
        element.style.color = color
        const object = new CSS2DObject(element)
        object.position.set(middle.x, middle.y + 0.35, middle.z)
        api.scene.add(object)
        api.debugLabels.push({ object, element })
      }
      api.scene.add(group)
      api.debugGroup = group
    }, [ready, debugRoads, markers, labels])

    useEffect(() => {
      const api = apiRef.current
      if (!api || !ready) return
      api.applyLabels()
      if (api.focusGroup) {
        api.scene.remove(api.focusGroup)
        api.focusGroup.traverse((object) => { if (object instanceof THREE.Mesh) object.geometry.dispose() })
        api.focusGroup = undefined
      }
      if (!focusedEdgeId) return
      const edge = campusRoadGraph.edges.find((item) => item.id === focusedEdgeId)
      if (!edge) return
      const points = groundedPlanPoints(edgeGeometry(edge), 1.8)
      const group = new THREE.Group()
      const ribbon = createRibbon(points, Math.max(0.25, (edge.width ?? 2.2) * 0.075 * 1.1), api.materials.routeSelected, 0.04)
      ribbon.renderOrder = 6
      group.add(ribbon)
      api.focusGroup = group
      api.scene.add(group)
    }, [ready, focusedEdgeId])

    useEffect(() => {
      const api = apiRef.current
      if (!api || !ready || !focusRequest?.nonce) return
      api.focusCamera(focusRequest.x, focusRequest.y, (focusRequest.zoom ?? 1.6) * 1.25, true)
    }, [ready, focusRequest])

    useEffect(() => {
      const api = apiRef.current
      if (!api || !ready) return
      api.labelsOn = labels
      api.activeId = activeId
      api.applyLabels()
    }, [ready, labels, activeId])

    useEffect(() => {
      const api = apiRef.current
      if (!api || !ready) return
      api.nodeMarkers.visible = Boolean(routePicking)
      api.routePicking = routePicking
      api.applyLabels()
    }, [ready, routePicking])



    const focusedRoad = focusedEdgeId ? campusRoadGraph.edges.find(edge => edge.id === focusedEdgeId) : undefined
    return (
      <div className="campus-webgl-host" ref={hostRef}>
        {focusedRoad && <div className="campus-road-readout">
          {focusedRoad.name} · {focusedRoad.kind === 'walkway'
            ? `模型坡度 ${focusedRoad.slopePercent.toFixed(1)}% · ${slopeBand(focusedRoad.slopePercent).label}`
            : focusedRoad.kind === 'stairs' ? '台阶' : '升降梯'}
        </div>}
        {!ready && !error ? (
          <div className="campus-webgl-loading" role="status">正在构建校园三维场景…</div>
        ) : null}
        {error ? (
          <div className="campus-webgl-fallback" role="alert">
            <strong>三维地图未能启动</strong>
            <span>{error}</span>
          </div>
        ) : null}
      </div>
    )
  },
)
