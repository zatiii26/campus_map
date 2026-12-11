import { campusPalette, facilityInk, type VisualPalette } from './visualPalette.ts'
import { ELEVATION_SCALE, WORLD_SCALE, worldX, worldZ } from './sceneData.ts'
import * as THREE from 'three'
import { BUILDING_MAP, BUILDING_TONES, type BuildingKind } from '../data/campus.ts'

export interface BuildingMaterials {
  wall: THREE.MeshStandardMaterial
  wallSide: THREE.MeshStandardMaterial
  roof: THREE.MeshStandardMaterial
  trim: THREE.MeshStandardMaterial
  glass: THREE.MeshStandardMaterial
  foundation: THREE.MeshStandardMaterial
  canopy: THREE.MeshStandardMaterial
}

export interface PrototypeMaterials {
  terrain: THREE.MeshStandardMaterial
  base: THREE.MeshStandardMaterial
  baseSide: THREE.MeshStandardMaterial
  roadMain: THREE.MeshStandardMaterial
  roadSecondary: THREE.MeshStandardMaterial
  ramp: THREE.MeshStandardMaterial
  curb: THREE.MeshStandardMaterial
  stone: THREE.MeshStandardMaterial
  plazaPaving: THREE.MeshStandardMaterial
  plazaLawn: THREE.MeshStandardMaterial
  stoneLight: THREE.MeshStandardMaterial
  glass: THREE.MeshStandardMaterial
  elevatorGlass: THREE.MeshStandardMaterial
  ghost: THREE.MeshBasicMaterial
  metal: THREE.MeshStandardMaterial
  soil: THREE.MeshStandardMaterial
  grass: THREE.MeshStandardMaterial
  wood: THREE.MeshStandardMaterial
  water: THREE.MeshStandardMaterial
  track: THREE.MeshStandardMaterial
  treeTrunk: THREE.MeshStandardMaterial
  treeCanopy: THREE.MeshStandardMaterial
  treeCanopyLight: THREE.MeshStandardMaterial
  routeSelected: THREE.MeshStandardMaterial
  routeInk: THREE.MeshBasicMaterial
  routeAlternative: THREE.MeshStandardMaterial
  routeClosed: THREE.MeshStandardMaterial
  routeMaintenance: THREE.MeshStandardMaterial
  routeLimited: THREE.MeshStandardMaterial
  routeFacility: THREE.MeshStandardMaterial
  routeEnd: THREE.MeshStandardMaterial
  facility: Record<string, THREE.MeshStandardMaterial>
  building: Record<BuildingKind, BuildingMaterials>
}

const std = (color: string, options: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0, ...options })

// A single screen-space blue stroke and paper casing on the existing draped ribbon.
function createRouteInk() {
  const ink = new THREE.MeshBasicMaterial({ color: '#1555af', toneMapped: false })
  const viewport = new THREE.Vector2()
  ink.onBeforeRender = renderer => { renderer.getSize(viewport) }
  ink.onBeforeCompile = shader => {
    shader.uniforms.campusViewport = { value: viewport }
    shader.vertexShader = 'uniform vec2 campusViewport; attribute vec3 laneOffset; attribute float laneSide; varying float acrossLane;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      vec4 mid = projectionMatrix * modelViewMatrix * vec4(position - laneOffset, 1.0);
      vec2 offsetPx = (gl_Position.xy / gl_Position.w - mid.xy / mid.w) * campusViewport * 0.5;
      float radius = max(length(offsetPx), 0.001);
      gl_Position.xy += offsetPx / radius * max(0.0, 3.4 - radius) * 2.0 / campusViewport * gl_Position.w;
      acrossLane = laneSide;
    `)
    shader.fragmentShader = 'varying float acrossLane;\n' + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float aa = min(fwidth(acrossLane) * 0.5, 0.20);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), smoothstep(0.68-aa, 0.68+aa, abs(acrossLane)));
    `)
  }
  return ink
}

// The road finish is painted inside each existing ribbon. Feather its edge near
// junctions so the two approaching shoulders do not draw a line through a crossing.
function roadFinish(color: string, roughness: number, depthPriority: number) {
  const mat = std(color, { roughness, polygonOffset: true, polygonOffsetUnits: -depthPriority })
  mat.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec2 pavingEdge; varying vec2 roadEdge;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n roadEdge = pavingEdge;')
    shader.fragmentShader = 'varying vec2 roadEdge;\n' + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float side = abs(roadEdge.x);
      float aa = clamp(fwidth(side) * 0.45, 0.012, 0.16);
      float rim = smoothstep(0.82 - aa, 0.82 + aa, side);
      diffuseColor.rgb *= 1.0 - 0.32 * rim * smoothstep(0.0, 1.0, roadEdge.y);
    `)
  }
  return mat
}

export function createMaterials(palette: VisualPalette = campusPalette): PrototypeMaterials {
  const glass = std('#7f99a6', { roughness: 0.24, metalness: 0.28 })
  const elevatorGlass = new THREE.MeshStandardMaterial({
    color: '#b6cfd2',
    roughness: 0.18,
    metalness: 0.2,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  })
  const treeCanopy = std('#829e72', { roughness: 0.95 })
  const treeCanopyLight = std('#a2ba8e', { roughness: 0.96 })
  const building: Record<BuildingKind, BuildingMaterials> = {
    library: {
      wall: std('#e8dfce'),
      wallSide: std('#d7cdb9'),
      roof: std('#f2eee4'),
      trim: std('#c4b79f'),
      glass,
      foundation: std('#b9ad98'),
      canopy: std('#c7bca8'),
    },
    teaching: {
      wall: std('#e1e8df'),
      wallSide: std('#cbd8ca'),
      roof: std('#f1f4ee'),
      trim: std('#acbca9'),
      glass,
      foundation: std('#b3b7a8'),
      canopy: std('#c6cec2'),
    },
    activity: {
      wall: std('#ead8bd'),
      wallSide: std('#d4bd9e'),
      roof: std('#f3ece0'),
      trim: std('#c0a47e'),
      glass,
      foundation: std('#b8aa93'),
      canopy: std('#cbb28e'),
    },
    canteen: {
      wall: std('#ecd9bd'),
      wallSide: std('#d7bd9d'),
      roof: std('#f5ede1'),
      trim: std('#c4a67f'),
      glass,
      foundation: std('#b9a98f'),
      canopy: std('#d0b58f'),
    },
    lab: {
      wall: std('#dbe5e8'), wallSide: std('#c1d2d8'), roof: std('#edf3f4'), trim: std('#9fb5bd'),
      glass, foundation: std('#b2b9b8'), canopy: std('#c5cecb'),
    },
    gym: {
      wall: std('#dbe4da'), wallSide: std('#c4d2c5'), roof: std('#eef2ed'), trim: std('#a9b9aa'),
      glass, foundation: std('#b3b8a9'), canopy: std('#c7d0c3'),
    },
    clinic: {
      wall: std('#e9e9e0'), wallSide: std('#d6d7cb'), roof: std('#f5f5ef'), trim: std('#b5b7aa'),
      glass, foundation: std('#b8b9ad'), canopy: std('#d0d1c5'),
    },
    dorm: {
      wall: std('#edd7b9'), wallSide: std('#d9bd99'), roof: std('#f4e9dc'), trim: std('#c0a07b'),
      glass, foundation: std('#b9a68e'), canopy: std('#d0b491'),
    },
    admin: {
      wall: std('#dce6dc'), wallSide: std('#c4d4c6'), roof: std('#eef3ed'), trim: std('#a9bbaa'),
      glass, foundation: std('#b3b8a9'), canopy: std('#c8d2c5'),
    },
    studio: {
      wall: std('#d7e3da'), wallSide: std('#bed1c4'), roof: std('#edf2ed'), trim: std('#a2b8aa'),
      glass, foundation: std('#b0b9ae'), canopy: std('#c4d1c7'),
    },
  }

  if (palette === campusPalette) {
    // Reproduce the planted roof rectangle drawn by SVG BuildingRoofDetail.
    const library = BUILDING_MAP.lib
    const plantedRoof = new THREE.Vector4(worldX(library.x + 28), worldZ(library.y + 18),
      (library.w - 56) * WORLD_SCALE, library.h * 0.30 * WORLD_SCALE)
    building.library.roof.onBeforeCompile = shader => {
      shader.uniforms.plantedRoof = { value: plantedRoof }
      shader.vertexShader = 'varying vec2 roofXZ;\n' + shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n roofXZ = (modelMatrix * vec4(position, 1.0)).xz;')
      shader.fragmentShader = 'uniform vec4 plantedRoof; varying vec2 roofXZ;\n' + shader.fragmentShader
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 local = roofXZ - plantedRoof.xy;
        vec2 edge = min(local, plantedRoof.zw - local);
        float d = min(edge.x, edge.y);
        float aa = max(fwidth(d), 0.001);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.41, 0.53, 0.34), 0.85 * smoothstep(-aa, aa, d));
      `)
    }
    for (const kind of Object.keys(building) as BuildingKind[]) {
      const source = BUILDING_TONES[kind]
      const tone = building[kind]
      tone.roof.color.set(source.roof)
      tone.wall.color.set(source.front)
      tone.wallSide.color.set(source.side)
      tone.trim.color.set(source.line)
      tone.canopy.color.set(source.wall)
      tone.foundation.color.set(source.side)
    }
  }
  if (palette.warmth > 0) {
    const wall = new THREE.Color(palette.wall)
    const roof = new THREE.Color(palette.roof)
    const trim = new THREE.Color(palette.trim)
    for (const tone of Object.values(building)) {
      tone.wall.color.lerp(wall, palette.warmth)
      tone.wallSide.color.lerp(trim, palette.warmth * 0.48)
      tone.roof.color.lerp(roof, palette.warmth)
      tone.trim.color.lerp(trim, palette.warmth)
      tone.foundation.color.lerp(trim, palette.warmth * 0.5)
    }
  }

  const terrain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 })
  terrain.onBeforeCompile = (shader) => {
    shader.uniforms.reliefScale = { value: ELEVATION_SCALE }
    shader.vertexShader = 'uniform float reliefScale; varying float campusHeight;\n' + shader.vertexShader
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n campusHeight = position.y / reliefScale;')
    shader.fragmentShader = 'varying float campusHeight;\n' + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float level = campusHeight * 0.5;
      float width = max(fwidth(level), 0.001);
      float contour = 1.0 - smoothstep(0.05, 0.95, abs(fract(level + 0.5) - 0.5) / width);
      diffuseColor.rgb *= 1.0 - 0.20 * contour * (1.0 - smoothstep(0.18, 0.48, width));
    `)
  }
  return {
    terrain,
    base: std('#d2ccc0'),
    baseSide: std('#b7b1a5'),
    roadMain: roadFinish(palette.roadMain, 0.95, 3),
    roadSecondary: roadFinish(palette.roadSecondary, 0.96, 1),
    ramp: roadFinish('#ad946d', 0.94, 2),
    curb: std(palette.curb, { roughness: 0.92 }),
    stone: std('#bdb6a8', { roughness: 0.9, side: THREE.DoubleSide }),
    // The clipped plaza faces wind toward -Y. Render their upper side without
    // disabling culling for the rest of the stonework, grass or buildings.
    plazaPaving: std(palette.paving, { roughness: 0.96, side: THREE.BackSide }),
    plazaLawn: std('#a8ba91', { roughness: 1, side: THREE.BackSide }),
    stoneLight: std(palette.paving, { roughness: 0.9 }),
    glass,
    elevatorGlass,
    ghost: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    metal: std('#8f9892', { roughness: 0.48, metalness: 0.42 }),
    soil: std('#8a785e', { roughness: 1 }),
    grass: std('#9fb78b', { roughness: 1 }),
    wood: std('#a98961', { roughness: 0.9 }),
    water: new THREE.MeshStandardMaterial({ color: '#9cbcc6', roughness: 0.18, metalness: 0.1 }),
    track: std('#bda98e', { roughness: 0.95 }),
    treeTrunk: std('#866f54', { roughness: 1 }),
    treeCanopy,
    treeCanopyLight,
    routeInk: createRouteInk(),
    routeLimited: std('#545965'),
    routeFacility: std('#76487c'),
    routeSelected: std('#1461b4', { roughness: 0.35, metalness: 0.15, emissive: new THREE.Color('#0d3340'), emissiveIntensity: 0.28 }),
    routeAlternative: std('#405c78', { roughness: 0.55, transparent: true, opacity: 0.85, depthWrite: false }),
    routeClosed: std('#bd5146', { roughness: 0.5, emissive: new THREE.Color('#4e1712'), emissiveIntensity: 0.25 }),
    routeMaintenance: std('#c68438', { roughness: 0.5, emissive: new THREE.Color('#4f2b0b'), emissiveIntensity: 0.2 }),
    routeEnd: std('#f3efe3', { roughness: 0.5 }),
    facility: {
      ramp: std(facilityInk.ramp, { roughness: 0.5, emissive: new THREE.Color('#0f4438'), emissiveIntensity: 0.18 }),
      elevator: std(facilityInk.elevator, { roughness: 0.45, emissive: new THREE.Color('#14364e'), emissiveIntensity: 0.18 }),
      toilet: std(facilityInk.toilet, { roughness: 0.5 }),
      entrance: std(facilityInk.entrance, { roughness: 0.5 }),
      parking: std(facilityInk.parking, { roughness: 0.5 }),
    },
    building,
  }
}

export function disposeMaterials(materials: PrototypeMaterials) {
  const seen = new Set<THREE.Material>()
  const dispose = (material: THREE.Material) => {
    if (seen.has(material)) return
    seen.add(material)
    material.dispose()
  }
  dispose(materials.terrain)
  dispose(materials.base)
  dispose(materials.baseSide)
  dispose(materials.roadMain)
  dispose(materials.roadSecondary)
  dispose(materials.ramp)
  dispose(materials.curb)
  dispose(materials.stone)
  dispose(materials.plazaPaving)
  dispose(materials.plazaLawn)
  dispose(materials.stoneLight)
  dispose(materials.glass)
  dispose(materials.elevatorGlass)
  dispose(materials.ghost)
  dispose(materials.metal)
  dispose(materials.soil)
  dispose(materials.grass)
  dispose(materials.wood)
  dispose(materials.water)
  dispose(materials.track)
  dispose(materials.treeTrunk)
  dispose(materials.treeCanopy)
  dispose(materials.treeCanopyLight)
  dispose(materials.routeInk)
  dispose(materials.routeSelected)
  dispose(materials.routeAlternative)
  dispose(materials.routeClosed)
  dispose(materials.routeMaintenance)
  dispose(materials.routeLimited)
  dispose(materials.routeFacility)
  dispose(materials.routeEnd)
  Object.values(materials.facility).forEach(dispose)
  Object.values(materials.building).forEach((set) => Object.values(set).forEach(dispose))
}

