import type { Facility, FacilityStatus } from '../data/types.ts'
import type { RoadGraph } from './campusRoadGraph.ts'

export type Endpoint = 'origin' | 'destination'

export interface FacilityRouteAccess {
  nodeId: string
  access: 'entrance' | 'nearby'
  affectedEdgeIds?: readonly string[]
  affectedNodeIds?: readonly string[]
  area?: string
  alternative?: string
}

/**
 * 设施 ID 与路网室外接入点的映射。
 * 室内设施指向已知的室外入口；室外入口可达不代表整栋建筑内部完全无障碍。
 */
export const facilityRouteAccess: Readonly<Partial<Record<string, FacilityRouteAccess>>> = {
  'F-101': {
    nodeId: 'library', access: 'entrance', affectedEdgeIds: ['library-ramp'],
    area: '图书馆南侧平台', alternative: '可改走平台升降梯或西南缓坡步道。',
  },
  'F-102': { nodeId: 'library', access: 'nearby' },
  'F-103': { nodeId: 'library', access: 'nearby' },
  'F-104': {
    nodeId: 'teaching1', access: 'entrance', affectedNodeIds: ['teaching1'],
    area: '第一教学楼南门', alternative: '可选其他已建模的校园地点。',
  },
  'F-105': { nodeId: 'teaching1', access: 'nearby' },
  'F-106': { nodeId: 'teaching2', access: 'nearby' },
  'F-107': { nodeId: 'lab-door', access: 'nearby' },
  'F-108': { nodeId: 'canteen', access: 'entrance', affectedEdgeIds: ['canteen-entry'], area: '学生食堂西门' },
  'F-109': { nodeId: 'canteen', access: 'nearby' },
  'F-110': { nodeId: 'gym', access: 'nearby' },
  'F-111': { nodeId: 'gym', access: 'nearby' },
  'F-112': { nodeId: 'act', access: 'entrance', affectedEdgeIds: ['activity-entry'], area: '活动中心北门' },
  'F-113': { nodeId: 'dorm-1', access: 'entrance', affectedEdgeIds: ['dorm-entry-1'], area: '1 号宿舍楼门厅' },
  'F-114': { nodeId: 'admin', access: 'nearby' },
  'F-115': {
    nodeId: 'clinic', access: 'entrance', affectedEdgeIds: ['clinic-entry'],
    area: '校医院门诊入口', alternative: '可规划至校医院南侧步道，再确认可用入口。',
  },
  'F-116': {
    nodeId: 'gate-door', access: 'entrance', affectedEdgeIds: ['gate-entry'],
    area: '南门加宽闸机', alternative: '可改走南门主通道或西门。',
  },
}

export interface DemoRoadClosure {
  id: string
  title: string
  edgeIds: readonly string[]
  area: string
  alternative: string
  status: 'closed' | 'maintenance'
  facilityOutage?: boolean
}

/**
 * 答辩演示事件。它们只修改演示路网，不写入管理员真实数据。
 * 多个事件同时开启时，受影响边取并集；只有全部解除后才恢复通行。
 */
export const demoRoadClosures: readonly DemoRoadClosure[] = [
  {
    id: 'demo:plaza', title: '中心广场缓坡道', edgeIds: ['plaza-ramp'], status: 'closed',
    area: '中心广场南北向主通道',
    alternative: '由规划器比较广场中心连接和两侧环路。',
  },
  {
    id: 'demo:south-res', title: '宿舍区南侧连接通道', edgeIds: ['south-res-link'], status: 'maintenance',
    area: '南门至宿舍区的南侧直接通道',
    alternative: '可绕行宿舍区东侧无障碍环路；普通步行也可走东侧台阶捷径。',
  },
  {
    id: 'demo:dorm-accessible', title: '宿舍区无障碍连接维护', edgeIds: ['south-res-link', 'dorm-east-res', 'dorm-canteen-entry'], status: 'maintenance',
    area: '宿舍区无障碍环路的多处连接',
    alternative: '普通步行可走宿舍东侧台阶捷径；轮椅模式没有合规替代通道。',
  },
  {
    id: 'demo:sports-construction', title: '体育馆东侧窄步道施工', edgeIds: ['east-walk-2'], status: 'maintenance',
    area: '体育馆至校医院东侧的 1.0 m 窄步道',
    alternative: '体育区南侧有 3.0 m 宽的绕行步道，仍需满足当前通行条件。',
  },
  {
    id: 'demo:clinic-north', title: '校医院北门暂停使用', edgeIds: ['clinic-north-entry'], status: 'maintenance',
    area: '校医院北门入口连接',
    alternative: '可改走校医院南侧门诊入口；指定北门时系统应提示入口关闭。',
  },
  {
    id: 'demo:east-connector', title: '东侧台地连廊', edgeIds: ['east-north-connector'], status: 'maintenance',
    area: '体育馆与实验中心之间的台地连廊',
    alternative: '可改走中心广场与北侧景观连廊。',
  },
  {
    id: 'demo:lift', title: '图书馆平台升降梯', edgeIds: ['library-lift'], status: 'maintenance', facilityOutage: true,
    area: '图书馆南侧平台垂直连接',
    alternative: '可改走主入口坡道或西南缓坡步道。',
  },
  {
    id: 'demo:library-gentle', title: '图书馆西南缓坡步道', edgeIds: ['library-gentle'], status: 'closed',
    area: '图书馆高地西南侧唯一连续缓坡',
    alternative: '可改走主入口坡道或平台升降梯；若两者同时受限，将没有满足轮椅与坡度条件的路线。',
  },
]

export const maintenanceDemoFacility = 'F-101'

export interface RouteImpact {
  id: string
  title: string
  status: Exclude<FacilityStatus, 'open'>
  area: string
  alternative: string
  edgeIds: readonly string[]
  nodeIds: readonly string[]
  facilityId?: string
  simulated?: boolean
  demoId?: string
  facilityOutage?: boolean
}

export function getRouteImpacts(
  facilities: readonly Pick<Facility, 'id' | 'name' | 'status' | 'building'>[],
  demoIds: readonly string[],
  demoMaintenance: boolean,
): RouteImpact[] {
  const roadImpacts: RouteImpact[] = demoRoadClosures
    .filter((closure) => demoIds.includes(closure.id))
    .map((closure) => ({
      id: `road:${closure.id}`,
      title: closure.title,
      status: closure.status,
      area: closure.area,
      alternative: closure.alternative,
      edgeIds: closure.edgeIds,
      nodeIds: [],
      simulated: true,
      demoId: closure.id,
      facilityOutage: closure.facilityOutage,
    }))

  const facilityImpacts = facilities.flatMap((facility): RouteImpact[] => {
    const simulated = demoMaintenance && facility.id === maintenanceDemoFacility && facility.status === 'open'
    const status = simulated ? 'maintenance' : facility.status
    if (status === 'open') return []
    const access = facilityRouteAccess[facility.id]
    return [{
      id: `facility:${facility.id}`,
      title: facility.name,
      status,
      area: access?.area ?? facility.building,
      alternative: access?.alternative ?? '该设施的使用受限。校园步道路网可以照常规划。',
      edgeIds: access?.affectedEdgeIds ?? [],
      nodeIds: access?.affectedNodeIds ?? [],
      facilityId: facility.id,
      facilityOutage: true,
      simulated,
    }]
  })
  return [...roadImpacts, ...facilityImpacts]
}

export function routeLink(endpoint: Endpoint, facilityId: string) {
  return `/?${new URLSearchParams({ routeEndpoint: endpoint, routeFacility: facilityId })}`
}

export function getBlockedRouteEdges(graph: RoadGraph, impacts: readonly RouteImpact[]) {
  const blockedNodes = new Set(impacts.flatMap(({ nodeIds }) => nodeIds))
  const blockedEdges = new Set(impacts.flatMap(({ edgeIds }) => edgeIds))
  return graph.edges.filter(({ id, from, to }) =>
    blockedEdges.has(id) || blockedNodes.has(from) || blockedNodes.has(to))
}
