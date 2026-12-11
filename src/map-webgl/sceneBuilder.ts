import * as THREE from 'three'
import { PROTOTYPE_BUILDINGS } from './sceneData'
import { createBuilding, type BuildingLabel } from './buildings'
import { createTerrain } from './terrain'
import { createNetwork, type NetworkVisual } from './network'
import { createLandscape } from './landscape'
import { createCampusFeatures } from './campusFeatures'
import type { PrototypeMaterials } from './materials'
import { mergeStaticMeshes } from './mergeStatic'

export interface SceneLabels {
  building: BuildingLabel[]
  elevator?: NetworkVisual['elevatorLabel']
  stairs?: NetworkVisual['stairLabel']
}

import type { VisualPalette } from './visualPalette'

export function buildStaticScene(materials: PrototypeMaterials, palette: VisualPalette) {
  const root = new THREE.Group()
  root.name = 'v6-campus'
  root.add(createTerrain(materials, palette))

  const landscape = createLandscape(materials)
  root.add(landscape)
  root.add(createCampusFeatures(materials))

  const network = createNetwork(materials)
  root.add(network.group)

  const buildingLabels: BuildingLabel[] = []
  for (const proto of PROTOTYPE_BUILDINGS) {
    const visual = createBuilding(proto, materials)
    root.add(visual.group)
    buildingLabels.push(visual.label)
  }

  mergeStaticMeshes(root)

  const labels: SceneLabels = {
    building: buildingLabels,
    elevator: network.elevatorLabel,
    stairs: network.stairLabel,
  }
  return { root, labels }
}
