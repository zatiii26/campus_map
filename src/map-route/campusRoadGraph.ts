import { terrainElevation } from './terrainData.ts'
import { polylineLength, smoothCenterline } from './centerline.ts'

export interface MapPoint {
  x: number
  y: number
}

export interface RouteNode extends MapPoint {
  id: string
  /** 可选起终点名称 */
  label?: string
  /** 路口、广场或拐点的名称 */
  name?: string
  /** 模拟高程（米），来自统一地形模型 */
  elevation: number
  /** 该出入口服务的建筑 ID */
  buildingId?: string
  kind?: 'entrance' | 'junction' | 'gate' | 'platform'
}

export type EdgeKind = 'walkway' | 'stairs' | 'elevator'
export type EdgeSurface = 'paved' | 'boardwalk' | 'concrete' | 'steps' | 'lift'

export interface RouteEdge {
  id: string
  name: string
  from: string
  to: string
  /** 绘图折点，顺序从 from 到 to */
  via?: readonly MapPoint[]
  /** 计入圆角后的道路中心线（校园坐标） */
  centerline: readonly MapPoint[]
  /** 水平行进距离（米） */
  meters: number
  /** 演示数据以路段两端模拟高差和中心线距离估算坡度（百分比，绝对值）。 */
  slopePercent: number
  /** 起终点平均坡度（百分比），用于展示与决策解释 */
  averageSlopePercent: number
  fromElevation: number
  toElevation: number
  kind: EdgeKind
  wheelchair: boolean
  /** 有效通行宽度（米），演示值 */
  width: number
  surface: EdgeSurface
  main: boolean
  accessible: boolean
  /** 关键连接，封闭后对多个目的地影响明显 */
  key?: boolean
}

export interface RoadGraph {
  nodes: readonly RouteNode[]
  edges: readonly RouteEdge[]
}

type RawNode = Omit<RouteNode, 'elevation'>
interface RawEdge extends Omit<RouteEdge, 'centerline' | 'meters' | 'slopePercent' | 'averageSlopePercent' | 'fromElevation' | 'toElevation' | 'main' | 'accessible'> {
  main?: boolean
  accessible?: boolean
}

/** 云谷校区演示路网。坐标、高程与 2D/3D 底图共用。 */
const rawNodes: RawNode[] = [
  { id: 'south-out', x: 585, y: 744, label: '南门外侧步道', kind: 'gate' },
  { id: 'south-gate', x: 585, y: 704, label: '南门无障碍通道', kind: 'gate' },
  { id: 'south-1', x: 585, y: 646, kind: 'junction' },
  { id: 'south-2', x: 585, y: 572, name: '南门林荫道中段', kind: 'junction' },
  { id: 'south-3', x: 585, y: 512, kind: 'junction' },
  { id: 'plaza-s', x: 580, y: 476, name: '中心广场南口', kind: 'junction' },
  { id: 'plaza', x: 558, y: 445, name: '中心广场', kind: 'platform' },
  { id: 'plaza-n', x: 542, y: 386, name: '中心广场北口', kind: 'junction' },
  { id: 'north-1', x: 532, y: 320, name: '图书馆东侧步道口', kind: 'junction' },
  { id: 'teach-junction', x: 520, y: 246, name: '教学区路口', kind: 'junction' },
  { id: 'teaching1', x: 455, y: 237, label: '第一教学楼南门', buildingId: 't1', kind: 'entrance' },
  { id: 'teaching2', x: 620, y: 207, label: '第二教学楼南门', buildingId: 't2', kind: 'entrance' },
  { id: 'north-2', x: 525, y: 128, name: '北门内侧步道', kind: 'junction' },
  { id: 'north-gate', x: 525, y: 32, label: '北门', kind: 'gate' },
  { id: 'lab-west', x: 765, y: 226, name: '实验中心西路口', kind: 'junction' },
  { id: 'lab-door', x: 900, y: 242, label: '实验中心南门', buildingId: 'lab', kind: 'entrance' },
  { id: 'library', x: 305, y: 257, label: '图书馆南侧平台', buildingId: 'lib', kind: 'entrance' },
  { id: 'ramp', x: 322, y: 332, name: '图书馆坡道下口', kind: 'junction' },
  { id: 'lift', x: 332, y: 286, name: '图书馆升降梯下口', kind: 'entrance' },
  { id: 'lib-approach', x: 405, y: 274, name: '图书馆东侧步道口', kind: 'junction' },
  { id: 'west-terrace', x: 325, y: 435, name: '图书馆西侧台地', kind: 'platform' },
  { id: 'west-2', x: 315, y: 470, name: '西侧步道中段', kind: 'junction' },
  { id: 'west-1', x: 210, y: 470, name: '活动中心步道口', kind: 'junction' },
  { id: 'west-in', x: 120, y: 470, name: '西门内侧', kind: 'gate' },
  { id: 'west-gate', x: 55, y: 470, label: '西门', kind: 'gate' },
  { id: 'act', x: 214, y: 430, label: '活动中心北门', buildingId: 'act', kind: 'entrance' },
  { id: 'canteen-spur', x: 430, y: 466, name: '食堂南侧步道', kind: 'junction' },
  { id: 'canteen', x: 430, y: 430, label: '学生食堂西门', buildingId: 'canteen', kind: 'entrance' },
  { id: 'plaza-w', x: 455, y: 462, name: '广场西路口', kind: 'junction' },
  { id: 'plaza-e', x: 650, y: 462, name: '广场东路口', kind: 'junction' },
  { id: 'gym-s', x: 760, y: 480, name: '体育馆南侧步道', kind: 'junction' },
  { id: 'gym', x: 770, y: 452, label: '体育馆南门', buildingId: 'gym', kind: 'entrance' },
  { id: 'east-1', x: 865, y: 480, name: '东侧步道', kind: 'junction' },
  { id: 'clinic-spur', x: 930, y: 480, name: '校医院南侧步道', kind: 'junction' },
  { id: 'clinic', x: 985, y: 448, label: '校医院门诊入口', buildingId: 'clinic', kind: 'entrance' },
  { id: 'east-gate', x: 1000, y: 480, label: '东门', kind: 'gate' },
  { id: 'east-out', x: 1070, y: 480, label: '东门外侧步道', kind: 'gate' },
  { id: 'gate-door', x: 620, y: 704, label: '南门加宽闸机', buildingId: 'gate', kind: 'entrance' },
  { id: 'admin-s', x: 760, y: 690, name: '行政楼南侧步道', kind: 'junction' },
  { id: 'admin', x: 760, y: 684, label: '行政服务楼南门', buildingId: 'admin', kind: 'entrance' },
  { id: 'res-junction', x: 500, y: 690, name: '宿舍区南步道', kind: 'junction' },
  { id: 'dorm-walk-m', x: 322, y: 690, name: '宿舍区中段', kind: 'junction' },
  { id: 'dorm-walk-w', x: 165, y: 690, name: '宿舍区西段', kind: 'junction' },
  { id: 'dorm-1', x: 165, y: 670, label: '1 号宿舍楼门厅', buildingId: 'd1', kind: 'entrance' },
  { id: 'dorm-2', x: 322, y: 670, label: '2 号宿舍楼门厅', buildingId: 'd2', kind: 'entrance' },
  { id: 'dorm-3', x: 480, y: 670, label: '3 号宿舍楼门厅', buildingId: 'd3', kind: 'entrance' },

  // V6.1 教学区环路、中心广场环路、生活区与体育区补充节点
  { id: 'teach-west', x: 345, y: 210, name: '教学区西侧步道口', kind: 'junction' },
  { id: 'teach-north-w', x: 350, y: 55, name: '教学区西北步道', kind: 'junction' },
  { id: 'teach-north-e', x: 625, y: 55, name: '教学区东北步道', kind: 'junction' },
  { id: 'teach-north-court', x: 720, y: 120, name: '实验中心西侧庭院', kind: 'junction' },
  { id: 'teach-court', x: 525, y: 150, name: '教学庭院中庭', kind: 'junction' },
  { id: 'plaza-nw', x: 530, y: 400, name: '中心广场西北口', kind: 'junction' },
  { id: 'plaza-ne', x: 620, y: 400, name: '中心广场东北口', kind: 'junction' },
  { id: 'plaza-sw', x: 500, y: 515, name: '中心广场西南口', kind: 'junction' },
  { id: 'plaza-se', x: 620, y: 515, name: '中心广场东南口', kind: 'junction' },
  { id: 'dorm-n1', x: 165, y: 532, name: '1 号宿舍楼北侧步道', kind: 'junction' },
  { id: 'dorm-n2', x: 322, y: 532, name: '2 号宿舍楼北侧步道', kind: 'junction' },
  { id: 'dorm-n3', x: 480, y: 535, name: '3 号宿舍楼北侧步道', kind: 'junction' },
  { id: 'dorm-ne', x: 620, y: 535, name: '宿舍区东北步道', kind: 'junction' },
  { id: 'dorm-east', x: 640, y: 680, name: '宿舍区东侧步道', kind: 'junction' },
  { id: 'dorm-w-bypass', x: 80, y: 610, name: '1 号宿舍楼西侧步道', kind: 'junction' },
  { id: 'dorm-3-bypass', x: 570, y: 670, name: '3 号宿舍楼东侧步道', kind: 'junction' },
  { id: 'dorm-canteen', x: 470, y: 500, name: '宿舍至食堂连接道', kind: 'junction' },
  { id: 'gym-n', x: 760, y: 265, name: '体育馆北侧步道', kind: 'junction' },
  { id: 'gym-w', x: 680, y: 370, name: '体育馆西侧步道', kind: 'junction' },
  { id: 'gym-e', x: 915, y: 365, name: '体育馆东侧步道', kind: 'junction' },
  { id: 'clinic-n', x: 995, y: 280, name: '校医院北侧步道', kind: 'junction' },
  { id: 'sports-field', x: 950, y: 690, name: '运动场北侧入口', kind: 'junction' },

  { id: 'dorm-1n', x: 165, y: 540, label: '1 号宿舍楼北门', buildingId: 'd1', kind: 'entrance' },
  { id: 'dorm-2n', x: 322, y: 540, label: '2 号宿舍楼北门', buildingId: 'd2', kind: 'entrance' },
  { id: 'dorm-3n', x: 480, y: 545, label: '3 号宿舍楼北门', buildingId: 'd3', kind: 'entrance' },
  { id: 'canteen-n', x: 430, y: 285, label: '学生食堂北门', buildingId: 'canteen', kind: 'entrance' },
  { id: 'gym-w-door', x: 688, y: 370, label: '体育馆西门', buildingId: 'gym', kind: 'entrance' },

  { id: 'clinic-north', x: 995, y: 292, label: '校医院北门', buildingId: 'clinic', kind: 'entrance' },
]

const nodes: RouteNode[] = rawNodes.map((node) => ({
  ...node,
  elevation: terrainElevation(node.x, node.y),
}))

const rawEdges: RawEdge[] = [
  // 南门主轴
  { id: 'south-approach', name: '南门外侧步道', from: 'south-out', to: 'south-gate', kind: 'walkway', wheelchair: true, width: 3.2, surface: 'paved', main: true },
  { id: 'south-boulevard-1', name: '南门林荫道', from: 'south-gate', to: 'south-1', kind: 'walkway', wheelchair: true, width: 3.4, surface: 'paved', main: true },
  { id: 'south-boulevard-2', name: '南门林荫道中段', from: 'south-1', to: 'south-2', kind: 'walkway', wheelchair: true, width: 3.4, surface: 'paved', main: true },
  { id: 'south-boulevard-3', name: '南门林荫道上段', from: 'south-2', to: 'south-3', kind: 'walkway', wheelchair: true, width: 3.4, surface: 'paved', main: true },
  { id: 'south-boulevard-4', name: '中心广场南侧步道', from: 'south-3', to: 'plaza-s', kind: 'walkway', wheelchair: true, width: 3.4, surface: 'paved', main: true },
  { id: 'plaza-ramp', name: '中心广场缓坡道', from: 'plaza-s', to: 'plaza-n', via: [{ x: 558, y: 445 }], kind: 'walkway', wheelchair: true, width: 3.6, surface: 'paved', main: true, key: true },

  // 中心广场向东西两翼展开
  { id: 'plaza-west-link', name: '中心广场西侧步道', from: 'plaza-s', to: 'plaza-w', via: [{ x: 520, y: 472 }], kind: 'walkway', wheelchair: true, width: 3, surface: 'paved', main: true },
  { id: 'plaza-east-link', name: '中心广场东侧步道', from: 'plaza-s', to: 'plaza-e', via: [{ x: 620, y: 472 }], kind: 'walkway', wheelchair: true, width: 3, surface: 'paved', main: true },

  // 教学区与北门
  { id: 'north-boulevard-1', name: '教学区缓坡道', from: 'plaza-n', to: 'north-1', kind: 'walkway', wheelchair: true, width: 3.1, surface: 'paved', main: true },
  { id: 'north-boulevard-2', name: '教学区台地步道', from: 'north-1', to: 'teach-junction', kind: 'walkway', wheelchair: true, width: 3.1, surface: 'paved', main: true },
  { id: 'teaching-entry', name: '第一教学楼入口通道', from: 'teach-junction', to: 'teaching1', kind: 'walkway', wheelchair: true, width: 2.4, surface: 'concrete', accessible: true },
  { id: 'teaching2-entry', name: '第二教学楼入口通道', from: 'teach-junction', to: 'teaching2', kind: 'walkway', wheelchair: true, width: 2.4, surface: 'concrete', accessible: true },
  { id: 'north-gate-link', name: '北门内侧步道', from: 'teach-junction', to: 'north-gate', via: [{ x: 525, y: 128 }], kind: 'walkway', wheelchair: true, width: 2.8, surface: 'paved', main: true },
  { id: 'north-walk', name: '北侧景观连廊', from: 'north-2', to: 'lab-west', via: [{ x: 525, y: 45 }, { x: 700, y: 45 }, { x: 748, y: 70 }, { x: 765, y: 140 }, { x: 765, y: 205 }], kind: 'walkway', wheelchair: true, width: 2.8, surface: 'boardwalk', main: true, accessible: true },

  // 图书馆高地：短坡、台阶、升降梯与西侧缓坡
  { id: 'library-link', name: '图书馆东侧步道', from: 'teach-junction', to: 'lib-approach', via: [{ x: 455, y: 262 }], kind: 'walkway', wheelchair: true, width: 2.8, surface: 'paved', main: true },
  { id: 'ramp-approach', name: '图书馆坡道引道', from: 'lib-approach', to: 'ramp', via: [{ x: 340, y: 284 }, { x: 330, y: 300 }], kind: 'walkway', wheelchair: true, width: 2.2, surface: 'paved' },
  { id: 'library-ramp', name: '图书馆主入口坡道', from: 'ramp', to: 'library', via: [{ x: 318, y: 310 }, { x: 310, y: 288 }], kind: 'walkway', wheelchair: true, width: 2.4, surface: 'paved', accessible: true, key: true },
  { id: 'library-steps', name: '图书馆南侧台阶', from: 'ramp', to: 'library', via: [{ x: 316, y: 304 }, { x: 308, y: 282 }], kind: 'stairs', wheelchair: false, width: 2.2, surface: 'steps' },
  { id: 'library-steps-east', name: '图书馆东侧台阶捷径', from: 'lib-approach', to: 'library', via: [{ x: 368, y: 268 }, { x: 334, y: 262 }], kind: 'stairs', wheelchair: false, width: 2, surface: 'steps' },
  { id: 'lift-approach', name: '图书馆升降梯引道', from: 'lib-approach', to: 'lift', via: [{ x: 372, y: 280 }], kind: 'walkway', wheelchair: true, width: 2.2, surface: 'concrete' },
  { id: 'library-lift', name: '图书馆平台升降梯', from: 'lift', to: 'library', kind: 'elevator', wheelchair: true, width: 1.4, surface: 'lift', accessible: true, key: true },
  { id: 'west-ramp-link', name: '图书馆西侧连接坡道', from: 'west-terrace', to: 'ramp', via: [{ x: 320, y: 410 }], kind: 'walkway', wheelchair: true, width: 1.8, surface: 'paved' },
  { id: 'library-gentle', name: '图书馆西南缓坡步道', from: 'west-terrace', to: 'library', via: [{ x: 268, y: 420 }, { x: 262, y: 385 }, { x: 262, y: 360 }, { x: 272, y: 348 }, { x: 300, y: 342 }, { x: 300, y: 330 }, { x: 330, y: 306 }, { x: 318, y: 282 }], kind: 'walkway', wheelchair: true, width: 2.4, surface: 'paved', accessible: true, key: true },

  // 西侧校园
  { id: 'west-gate-approach', name: '西门接驳道', from: 'west-gate', to: 'west-in', kind: 'walkway', wheelchair: true, width: 3, surface: 'paved', main: true },
  { id: 'west-campus-1', name: '西侧校园步道', from: 'west-in', to: 'west-1', kind: 'walkway', wheelchair: true, width: 3.2, surface: 'paved', main: true },
  { id: 'west-campus-2', name: '活动中心南侧步道', from: 'west-1', to: 'west-2', kind: 'walkway', wheelchair: true, width: 3.2, surface: 'paved', main: true },
  { id: 'west-campus-3', name: '食堂西侧步道', from: 'west-2', to: 'canteen-spur', kind: 'walkway', wheelchair: true, width: 3, surface: 'paved', main: true },
  { id: 'west-campus-4', name: '食堂南侧步道', from: 'canteen-spur', to: 'plaza-w', kind: 'walkway', wheelchair: true, width: 3, surface: 'paved', main: true },
  { id: 'activity-entry', name: '活动中心入口坡道', from: 'west-1', to: 'act', kind: 'walkway', wheelchair: true, width: 2.2, surface: 'paved', accessible: true },
  { id: 'canteen-entry', name: '食堂西侧入口坡道', from: 'canteen-spur', to: 'canteen', kind: 'walkway', wheelchair: true, width: 2.2, surface: 'paved', accessible: true },
  { id: 'west-ascent', name: '图书馆西侧上行坡道', from: 'west-2', to: 'west-terrace', via: [{ x: 300, y: 462 }, { x: 300, y: 442 }], kind: 'walkway', wheelchair: true, width: 2.4, surface: 'paved', accessible: true },

  // 东侧校园
  { id: 'east-walk-1', name: '广场东侧步道', from: 'plaza-e', to: 'gym-s', kind: 'walkway', wheelchair: true, width: 3.2, surface: 'paved', main: true },
  { id: 'gym-entry', name: '体育馆南门坡道', from: 'gym-s', to: 'gym', kind: 'walkway', wheelchair: true, width: 2.4, surface: 'paved', accessible: true },
  { id: 'east-walk-2', name: '体育馆东侧窄步道（净宽 1.0m）', from: 'gym-s', to: 'east-1', kind: 'walkway', wheelchair: true, width: 1.0, surface: 'paved', main: true },
  { id: 'sports-wide-bypass', name: '体育区南侧无障碍宽道', from: 'gym-s', to: 'east-1', via: [{ x: 810, y: 515 }], kind: 'walkway', wheelchair: true, width: 3, surface: 'paved', main: true },
  { id: 'east-walk-3', name: '校医院南侧步道', from: 'east-1', to: 'clinic-spur', kind: 'walkway', wheelchair: true, width: 3, surface: 'paved', main: true },
  { id: 'clinic-entry', name: '校医院门诊入口连接道', from: 'clinic-spur', to: 'clinic', kind: 'walkway', wheelchair: true, width: 2.2, surface: 'concrete', accessible: true },
  { id: 'east-walk-4', name: '东门内侧步道', from: 'clinic-spur', to: 'east-gate', kind: 'walkway', wheelchair: true, width: 3, surface: 'paved', main: true },
  { id: 'east-approach', name: '东门接驳道', from: 'east-gate', to: 'east-out', kind: 'walkway', wheelchair: true, width: 3, surface: 'paved', main: true },
  { id: 'east-north-connector', name: '东侧台地连廊', from: 'east-1', to: 'lab-west', via: [{ x: 920, y: 474 }, { x: 920, y: 248 }, { x: 800, y: 246 }], kind: 'walkway', wheelchair: true, width: 2.6, surface: 'boardwalk', main: false, accessible: true, key: true },
  { id: 'lab-access', name: '实验中心入口连廊', from: 'lab-west', to: 'lab-door', via: [{ x: 825, y: 246 }], kind: 'walkway', wheelchair: true, width: 2.4, surface: 'concrete', accessible: true },

  // 南门内侧：宿舍区与行政楼
  { id: 'gate-entry', name: '南门加宽闸机连接道', from: 'south-gate', to: 'gate-door', kind: 'walkway', wheelchair: true, width: 2.4, surface: 'concrete', accessible: true },
  { id: 'south-res-link', name: '宿舍区南侧连接通道', from: 'south-gate', to: 'res-junction', via: [{ x: 560, y: 690 }], kind: 'walkway', wheelchair: true, width: 3, surface: 'paved', main: true, key: true },
  { id: 'dorm-walk-1', name: '宿舍区南步道东段', from: 'res-junction', to: 'dorm-walk-m', kind: 'walkway', wheelchair: true, width: 2.8, surface: 'paved', main: true },
  { id: 'dorm-walk-2', name: '宿舍区南步道西段', from: 'dorm-walk-m', to: 'dorm-walk-w', kind: 'walkway', wheelchair: true, width: 2.8, surface: 'paved', main: true },
  { id: 'dorm-entry-1', name: '1 号宿舍楼入口坡道', from: 'dorm-walk-w', to: 'dorm-1', kind: 'walkway', wheelchair: true, width: 2.2, surface: 'paved', accessible: true },
  { id: 'dorm-entry-2', name: '2 号宿舍楼入口坡道', from: 'dorm-walk-m', to: 'dorm-2', kind: 'walkway', wheelchair: true, width: 2.2, surface: 'paved', accessible: true },
  { id: 'dorm-entry-3', name: '3 号宿舍楼入口坡道', from: 'res-junction', to: 'dorm-3', via: [{ x: 498, y: 680 }], kind: 'walkway', wheelchair: true, width: 2.2, surface: 'paved', accessible: true },
  { id: 'admin-link', name: '行政楼南侧步道', from: 'south-gate', to: 'admin-s', via: [{ x: 665, y: 690 }], kind: 'walkway', wheelchair: true, width: 3, surface: 'paved', main: true },
  { id: 'admin-entry', name: '行政服务楼入口通道', from: 'admin-s', to: 'admin', kind: 'walkway', wheelchair: true, width: 2.4, surface: 'concrete', accessible: true },

  // V6.1 教学区环路
  { id: 'teach-west-link', name: '教学区西侧连接步道', from: 'teach-junction', to: 'teach-west', via: [{ x: 430, y: 245 }], kind: 'walkway', wheelchair: true, width: 2.8, surface: 'paved' },
  { id: 'teach-west-north', name: '教学区西北侧步道', from: 'teach-west', to: 'teach-north-w', via: [{ x: 340, y: 140 }], kind: 'walkway', wheelchair: true, width: 2.6, surface: 'paved' },
  { id: 'teach-north-boulevard', name: '教学区北侧步道', from: 'teach-north-w', to: 'teach-north-e', via: [{ x: 500, y: 55 }], kind: 'walkway', wheelchair: true, width: 3, surface: 'paved', main: true },
  { id: 'teach-north-court', name: '实验中心西侧庭院步道', from: 'teach-north-e', to: 'teach-north-court', via: [{ x: 720, y: 55 }], kind: 'walkway', wheelchair: true, width: 2.7, surface: 'paved' },
  { id: 'teach-north-lab', name: '实验中心西侧连接道', from: 'teach-north-court', to: 'lab-west', via: [{ x: 735, y: 180 }], kind: 'walkway', wheelchair: true, width: 2.6, surface: 'paved', accessible: true },
  { id: 'teach-court-s', name: '教学庭院南入口', from: 'teach-junction', to: 'teach-court', via: [{ x: 525, y: 190 }], kind: 'walkway', wheelchair: true, width: 2.8, surface: 'paved' },
  { id: 'teach-court-t1', name: '第一教学楼庭院入口', from: 'teach-court', to: 'teaching1', via: [{ x: 515, y: 205 }], kind: 'walkway', wheelchair: true, width: 2.5, surface: 'concrete', accessible: true },
  { id: 'teach-court-t2', name: '第二教学楼庭院入口', from: 'teach-court', to: 'teaching2', via: [{ x: 540, y: 200 }], kind: 'walkway', wheelchair: true, width: 2.5, surface: 'concrete', accessible: true },
  { id: 'teach-north-gate', name: '北门庭院连接道', from: 'teach-court', to: 'north-2', kind: 'walkway', wheelchair: true, width: 2.6, surface: 'paved' },

  // V6.1 中心广场环路
  { id: 'plaza-ring-nw', name: '中心广场西北侧步道', from: 'plaza-w', to: 'plaza-nw', via: [{ x: 520, y: 430 }], kind: 'walkway', wheelchair: true, width: 3, surface: 'paved' },
  { id: 'plaza-ring-n', name: '中心广场北侧步道', from: 'plaza-nw', to: 'plaza-n', kind: 'walkway', wheelchair: true, width: 3.2, surface: 'paved' },
  { id: 'plaza-ring-ne', name: '中心广场东北侧步道', from: 'plaza-n', to: 'plaza-ne', via: [{ x: 580, y: 390 }], kind: 'walkway', wheelchair: true, width: 3, surface: 'paved' },
  { id: 'plaza-ring-e', name: '中心广场东侧环路', from: 'plaza-ne', to: 'plaza-e', via: [{ x: 640, y: 430 }], kind: 'walkway', wheelchair: true, width: 3, surface: 'paved' },
  { id: 'plaza-ring-se', name: '中心广场东南侧步道', from: 'plaza-e', to: 'plaza-se', via: [{ x: 650, y: 490 }], kind: 'walkway', wheelchair: true, width: 3, surface: 'paved' },
  { id: 'plaza-ring-s', name: '中心广场南侧环路', from: 'plaza-se', to: 'plaza-s', via: [{ x: 610, y: 500 }], kind: 'walkway', wheelchair: true, width: 3.2, surface: 'paved' },
  { id: 'plaza-ring-sw', name: '中心广场西南侧步道', from: 'plaza-s', to: 'plaza-sw', via: [{ x: 540, y: 500 }], kind: 'walkway', wheelchair: true, width: 3, surface: 'paved' },
  { id: 'plaza-ring-w', name: '中心广场西侧环路', from: 'plaza-sw', to: 'plaza-w', via: [{ x: 470, y: 490 }], kind: 'walkway', wheelchair: true, width: 3, surface: 'paved' },

  // V6.1 生活区内部环路
  { id: 'dorm-w-bypass-1', name: '1 号宿舍楼西侧连接道', from: 'dorm-1', to: 'dorm-w-bypass', via: [{ x: 80, y: 670 }], kind: 'walkway', wheelchair: true, width: 2.4, surface: 'paved' },
  { id: 'dorm-w-bypass-2', name: '1 号宿舍楼北侧连接道', from: 'dorm-w-bypass', to: 'dorm-n1', via: [{ x: 80, y: 532 }], kind: 'walkway', wheelchair: true, width: 2.4, surface: 'paved' },
  { id: 'dorm-3-bypass-1', name: '3 号宿舍楼东侧连接道', from: 'dorm-3', to: 'dorm-3-bypass', kind: 'walkway', wheelchair: true, width: 2.4, surface: 'paved' },
  { id: 'dorm-3-bypass-2', name: '3 号宿舍楼北侧连接道', from: 'dorm-3-bypass', to: 'dorm-n3', via: [{ x: 570, y: 540 }], kind: 'walkway', wheelchair: true, width: 2.4, surface: 'paved' },
  { id: 'dorm-north-1', name: '宿舍区北侧步道东段', from: 'dorm-n1', to: 'dorm-n2', kind: 'walkway', wheelchair: true, width: 3, surface: 'paved', main: true },
  { id: 'dorm-north-2', name: '宿舍区北侧步道中段', from: 'dorm-n2', to: 'dorm-n3', kind: 'walkway', wheelchair: true, width: 3, surface: 'paved', main: true },
  { id: 'dorm-north-3', name: '宿舍区北侧步道东段', from: 'dorm-n3', to: 'dorm-ne', via: [{ x: 560, y: 535 }], kind: 'walkway', wheelchair: true, width: 3, surface: 'paved' },
  { id: 'dorm-east-link', name: '宿舍区东侧连接道', from: 'dorm-ne', to: 'dorm-east', via: [{ x: 640, y: 600 }], kind: 'walkway', wheelchair: true, width: 2.8, surface: 'paved' },
  { id: 'dorm-east-res', name: '宿舍区东侧回车段', from: 'dorm-east', to: 'res-junction', via: [{ x: 570, y: 690 }], kind: 'walkway', wheelchair: true, width: 2.8, surface: 'paved' },
  { id: 'dorm-canteen-link', name: '宿舍至食堂连接道', from: 'dorm-n3', to: 'dorm-canteen', via: [{ x: 475, y: 520 }], kind: 'walkway', wheelchair: true, width: 2.6, surface: 'paved', accessible: true },
  { id: 'dorm-canteen-entry', name: '宿舍至食堂入口连接道', from: 'dorm-canteen', to: 'canteen-spur', kind: 'walkway', wheelchair: true, width: 2.4, surface: 'concrete' },

  // V6.1 体育区、校医院与运动场环路
  { id: 'sports-west', name: '体育馆西侧步道', from: 'plaza-e', to: 'gym-w', via: [{ x: 665, y: 420 }], kind: 'walkway', wheelchair: true, width: 2.8, surface: 'paved' },
  { id: 'sports-north-1', name: '体育馆西北侧步道', from: 'gym-w', to: 'gym-n', via: [{ x: 680, y: 270 }], kind: 'walkway', wheelchair: true, width: 2.8, surface: 'paved' },
  { id: 'sports-north-2', name: '体育馆东北侧步道', from: 'gym-n', to: 'gym-e', via: [{ x: 930, y: 260 }, { x: 930, y: 365 }], kind: 'walkway', wheelchair: true, width: 2.8, surface: 'paved' },
  { id: 'sports-clinic-north', name: '校医院北侧步道', from: 'gym-e', to: 'clinic-n', via: [{ x: 930, y: 270 }], kind: 'walkway', wheelchair: true, width: 2.7, surface: 'paved' },
  { id: 'sports-clinic-west', name: '校医院西侧连接道', from: 'clinic-n', to: 'clinic-spur', via: [{ x: 925, y: 270 }, { x: 925, y: 460 }], kind: 'walkway', wheelchair: true, width: 2.6, surface: 'paved', accessible: true },
  { id: 'sports-gym-west', name: '体育馆西南侧步道', from: 'gym-w', to: 'gym-s', via: [{ x: 680, y: 480 }], kind: 'walkway', wheelchair: true, width: 2.8, surface: 'paved' },
  { id: 'sports-gym-east', name: '体育馆东南侧步道', from: 'gym-e', to: 'gym-s', via: [{ x: 930, y: 460 }], kind: 'walkway', wheelchair: true, width: 2.8, surface: 'paved' },
  { id: 'sports-field-link', name: '运动场北侧连接道', from: 'east-1', to: 'sports-field', via: [{ x: 1070, y: 480 }, { x: 1070, y: 690 }], kind: 'walkway', wheelchair: true, width: 2.6, surface: 'paved', accessible: true },

  // V6.1 广场中心与周边步道形成真实拓扑
  { id: 'plaza-hub-n', name: '中心广场中心至北入口', from: 'plaza', to: 'plaza-n', via: [{ x: 550, y: 415 }], kind: 'walkway', wheelchair: true, width: 3, surface: 'paved' },
  { id: 'plaza-hub-s', name: '中心广场中心至南入口', from: 'plaza', to: 'plaza-s', via: [{ x: 570, y: 462 }], kind: 'walkway', wheelchair: true, width: 3, surface: 'paved' },
  { id: 'plaza-hub-w', name: '中心广场中心至西入口', from: 'plaza', to: 'plaza-w', via: [{ x: 500, y: 455 }], kind: 'walkway', wheelchair: true, width: 2.8, surface: 'paved' },
  { id: 'plaza-hub-e', name: '中心广场中心至东入口', from: 'plaza', to: 'plaza-e', via: [{ x: 610, y: 455 }], kind: 'walkway', wheelchair: true, width: 2.8, surface: 'paved' },

  // V6.1 宿舍区台阶捷径：普通步行可用，轮椅路线必须走无障碍环路
  { id: 'dorm-steps-east', name: '宿舍区东侧台阶捷径', from: 'dorm-east', to: 'admin', via: [{ x: 700, y: 690 }], kind: 'stairs', wheelchair: false, width: 1.8, surface: 'steps' },
  { id: 'dorm-canteen-steps', name: '宿舍至食堂台阶捷径', from: 'dorm-n3', to: 'dorm-canteen', via: [{ x: 486, y: 518 }], kind: 'stairs', wheelchair: false, width: 1.6, surface: 'steps' },

  // V6.1 次级建筑入口
  { id: 'dorm-entry-1n', name: '1 号宿舍楼北门连接', from: 'dorm-n1', to: 'dorm-1n', kind: 'walkway', wheelchair: true, width: 2.2, surface: 'paved', accessible: true },
  { id: 'dorm-entry-2n', name: '2 号宿舍楼北门连接', from: 'dorm-n2', to: 'dorm-2n', kind: 'walkway', wheelchair: true, width: 2.2, surface: 'paved', accessible: true },
  { id: 'dorm-entry-3n', name: '3 号宿舍楼北门连接', from: 'dorm-n3', to: 'dorm-3n', kind: 'walkway', wheelchair: true, width: 2.2, surface: 'paved', accessible: true },
  { id: 'canteen-north-link', name: '食堂北侧入口步道', from: 'plaza-nw', to: 'canteen-n', via: [{ x: 535, y: 280 }], kind: 'walkway', wheelchair: true, width: 2.6, surface: 'paved', accessible: true },
  { id: 'gym-west-entry', name: '体育馆西门连接', from: 'gym-w', to: 'gym-w-door', kind: 'walkway', wheelchair: true, width: 2.2, surface: 'paved', accessible: true },

  // V6.2 无障碍决策场景
  { id: 'dorm-2-stairs', name: '2 号宿舍楼西侧台阶捷径', from: 'dorm-2', to: 'dorm-n2', via: [{ x: 240, y: 660 }, { x: 240, y: 532 }], kind: 'stairs', wheelchair: false, width: 1.8, surface: 'steps' },
  { id: 'dorm-2-canteen-stairs', name: '宿舍至食堂北侧台阶捷径', from: 'dorm-n2', to: 'dorm-canteen', via: [{ x: 400, y: 515 }], kind: 'stairs', wheelchair: false, width: 1.8, surface: 'steps' },
  { id: 'teach-west-stairs', name: '教学区西侧台阶近路', from: 'teach-north-w', to: 'teach-west', via: [{ x: 330, y: 130 }], kind: 'stairs', wheelchair: false, width: 1.8, surface: 'steps' },
  { id: 'clinic-north-entry', name: '校医院北门连接', from: 'clinic-n', to: 'clinic-north', kind: 'walkway', wheelchair: true, width: 2.2, surface: 'concrete', accessible: true },
]

const nodeById = new Map(nodes.map((node) => [node.id, node]))

function pathOf(raw: RawEdge): MapPoint[] {
  const from = nodeById.get(raw.from)!
  const to = nodeById.get(raw.to)!
  return [{ x: from.x, y: from.y }, ...raw.via ?? [], { x: to.x, y: to.y }]
}

function centerlineOf(raw: RawEdge): MapPoint[] {
  const points = pathOf(raw)
  // 台阶保留直折踏步，普通道路和坡道进行两轮圆角采样。
  return raw.kind === 'stairs' ? points : smoothCenterline(points, 2)
}

const edges: RouteEdge[] = rawEdges.map((raw) => {
  const centerline = centerlineOf(raw)
  const fromElevation = nodeById.get(raw.from)!.elevation
  const toElevation = nodeById.get(raw.to)!.elevation
  const meters = Math.max(1, Math.round(polylineLength(centerline)))
  // 路线坡度按路段（包括 via 折点）计算。高程剖面以实际路线距离均摊高差，
  // 因而同一座台地上的长距离绕行会得到更缓的坡度。
  const grade = raw.kind === 'elevator'
    ? 0
    : Math.round(Math.abs(toElevation - fromElevation) / meters * 100 * 10) / 10
  return {
    ...raw,
    centerline,
    meters,
    slopePercent: grade,
    averageSlopePercent: grade,
    fromElevation,
    toElevation,
    main: Boolean(raw.main),
    accessible: Boolean(raw.accessible),
  }
})

export const campusRoadGraph: RoadGraph = { nodes, edges }
export const routeDestinations = nodes.filter(
  (node): node is RouteNode & { label: string } => node.label !== undefined,
)
export const routeNodesById = new Map(nodes.map((node) => [node.id, node]))
export const routeEdgesById = new Map(edges.map((edge) => [edge.id, edge]))
export const roadEdgeById = routeEdgesById

/** 台阶与升降梯不按普通坡道计算用户坡度上限。 */
export function constraintSlope(edge: RouteEdge) {
  return edge.kind === 'walkway' ? edge.slopePercent : 0
}
