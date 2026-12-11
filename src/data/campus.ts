/**
 * 云谷校区空间设计数据（虚构演示数据）。
 * 坐标系：1120 × 760 的校园平面坐标，与路网、地形和设施坐标共用。
 * 建筑体块高度为 3D 视图的视觉高度，不代表真实层高。
 */

export type BuildingKind =
  | 'library'
  | 'teaching'
  | 'lab'
  | 'activity'
  | 'canteen'
  | 'gym'
  | 'clinic'
  | 'dorm'
  | 'admin'
  | 'studio'

export interface BuildingShape {
  id: string
  name: string
  x: number
  y: number
  w: number
  h: number
  /** 3D 体块的视觉高度（校园单位） */
  height: number
  floors: number
  kind: BuildingKind
  major?: boolean
  /** 建筑坐落在人工台地上时的视觉基座抬高（米） */
  plinth?: number
  /** 标注位置相对建筑中心的偏移 */
  labelDy?: number
}

export interface TreeShape {
  x: number
  y: number
  r: number
  tone?: 'light' | 'deep'
}

export interface LawnShape {
  x: number
  y: number
  w: number
  h: number
  rx?: number
  alt?: boolean
}

export interface GateShape {
  x: number
  y: number
  /** 门体朝向：gate 的横梁沿校园 x 轴或 y 轴 */
  axis: 'x' | 'y'
  name: string
  width: number
}

export interface CourtShape {
  x: number
  y: number
  w: number
  h: number
  type: 'track' | 'court' | 'water'
  name?: string
}

export const CAMPUS_VIEWBOX = { width: 1120, height: 760 }

export const BUILDINGS: BuildingShape[] = [
  { id: 'lib', name: '图书馆', x: 90, y: 60, w: 220, h: 170, height: 58, floors: 6, kind: 'library', major: true, plinth: 0.4, labelDy: 3 },
  { id: 't1', name: '第一教学楼', x: 360, y: 75, w: 140, h: 120, height: 42, floors: 5, kind: 'teaching', labelDy: 3 },
  { id: 't2', name: '第二教学楼', x: 555, y: 70, w: 140, h: 115, height: 38, floors: 5, kind: 'teaching', labelDy: 3 },
  { id: 'lab', name: '实验中心', x: 800, y: 60, w: 200, h: 160, height: 56, floors: 7, kind: 'lab', major: true, labelDy: 3 },
  { id: 'act', name: '大学生活动中心', x: 95, y: 300, w: 155, h: 110, height: 30, floors: 3, kind: 'activity', labelDy: 3 },
  { id: 'canteen', name: '学生食堂', x: 345, y: 300, w: 170, h: 110, height: 26, floors: 2, kind: 'canteen', labelDy: 3 },
  { id: 'gym', name: '体育馆', x: 700, y: 285, w: 200, h: 150, height: 46, floors: 4, kind: 'gym', major: true, labelDy: 3 },
  { id: 'clinic', name: '校医院', x: 940, y: 300, w: 110, h: 125, height: 28, floors: 3, kind: 'clinic', labelDy: 3 },
  { id: 'd1', name: '1 号宿舍楼', x: 95, y: 550, w: 135, h: 105, height: 34, floors: 5, kind: 'dorm', labelDy: 3 },
  { id: 'd2', name: '2 号宿舍楼', x: 255, y: 550, w: 135, h: 105, height: 34, floors: 5, kind: 'dorm', labelDy: 3 },
  { id: 'd3', name: '3 号宿舍楼', x: 415, y: 558, w: 135, h: 97, height: 32, floors: 5, kind: 'dorm', labelDy: 3 },
  { id: 'admin', name: '行政服务楼', x: 690, y: 548, w: 175, h: 120, height: 38, floors: 4, kind: 'admin', labelDy: 3 },
  { id: 'studio', name: '创新工坊', x: 880, y: 520, w: 150, h: 115, height: 32, floors: 3, kind: 'studio', labelDy: 3 },
]

export const BUILDING_MAP: Record<string, BuildingShape> = BUILDINGS.reduce(
  (acc, cur) => ({ ...acc, [cur.id]: cur }),
  {},
)

export const BUILDING_BY_NAME: Record<string, BuildingShape> = BUILDINGS.reduce(
  (acc, cur) => ({ ...acc, [cur.name]: cur }),
  {},
)

/** 建筑外围的草坪与景观带。道路绘制在草坪之上。 */
export const LAWNS: LawnShape[] = [
  { x: 58, y: 34, w: 298, h: 270 },
  { x: 338, y: 40, w: 404, h: 202, alt: true },
  { x: 770, y: 34, w: 270, h: 218 },
  { x: 62, y: 276, w: 220, h: 164, alt: true },
  { x: 326, y: 274, w: 236, h: 166 },
  { x: 674, y: 256, w: 250, h: 204, alt: true },
  { x: 910, y: 270, w: 158, h: 184 },
  { x: 58, y: 526, w: 512, h: 160, alt: true },
  { x: 658, y: 522, w: 402, h: 176 },
]

export const TREES: TreeShape[] = [
  { x: 72, y: 86, r: 8, tone: 'deep' },
  { x: 72, y: 138, r: 6.5 },
  { x: 72, y: 192, r: 7.5 },
  { x: 326, y: 54, r: 7 },
  { x: 326, y: 112, r: 8, tone: 'deep' },
  { x: 326, y: 170, r: 6.5 },
  { x: 530, y: 56, r: 7 },
  { x: 740, y: 58, r: 7.5 },
  { x: 1030, y: 76, r: 8, tone: 'deep' },
  { x: 1030, y: 136, r: 6.5 },
  { x: 1030, y: 196, r: 8 },
  { x: 76, y: 330, r: 7.5 },
  { x: 76, y: 388, r: 6.5 },
  { x: 270, y: 322, r: 7 },
  { x: 270, y: 382, r: 8, tone: 'deep' },
  { x: 606, y: 302, r: 7 },
  { x: 620, y: 360, r: 6.5 },
  { x: 926, y: 286, r: 6.5 },
  { x: 1060, y: 292, r: 7 },
  { x: 1060, y: 356, r: 8 },
  { x: 76, y: 560, r: 7 },
  { x: 76, y: 620, r: 8, tone: 'deep' },
  { x: 76, y: 680, r: 6.5 },
  { x: 238, y: 574, r: 6.5 },
  { x: 400, y: 574, r: 7 },
  { x: 560, y: 610, r: 7.5, tone: 'deep' },
  { x: 576, y: 680, r: 6.5 },
  { x: 670, y: 606, r: 6.5 },
  { x: 872, y: 574, r: 7 },
  { x: 872, y: 650, r: 6.5 },
  { x: 1052, y: 580, r: 7.5, tone: 'deep' },
  { x: 1052, y: 648, r: 8 },
  { x: 180, y: 714, r: 6.5 },
  { x: 360, y: 714, r: 7 },
  { x: 680, y: 718, r: 7 },
  { x: 1010, y: 704, r: 6.5 },
  { x: 180, y: 180, r: 5.6 },
  { x: 218, y: 208, r: 4.8, tone: 'deep' },
  { x: 244, y: 178, r: 4.2 },
  { x: 466, y: 164, r: 4.2 },
  { x: 486, y: 181, r: 3.8, tone: 'deep' },
  { x: 585, y: 154, r: 4.1 },
  { x: 601, y: 170, r: 3.7 },
  { x: 620, y: 390, r: 5.2 },
  { x: 650, y: 405, r: 4.6, tone: 'deep' },
  { x: 668, y: 383, r: 4.1 },
  { x: 540, y: 671, r: 4.6 },
  { x: 626, y: 670, r: 4.1, tone: 'deep' },
  { x: 1038, y: 655, r: 5.2 },
  { x: 1038, y: 713, r: 4.5, tone: 'deep' },
  { x: 478, y: 44, r: 4.8 },
  { x: 572, y: 43, r: 4.4, tone: 'deep' },
  { x: 150, y: 430, r: 4.6 },
  { x: 160, y: 512, r: 4.1, tone: 'deep' },
  { x: 1021, y: 440, r: 4.5 },
  { x: 1036, y: 520, r: 4.1, tone: 'deep' },
  { x: 165, y: 634, r: 3.8 },
  { x: 325, y: 635, r: 3.8, tone: 'deep' },
  { x: 485, y: 638, r: 3.8 },
]

/** 入口门楼。门楼不参与建筑碰撞检测，路线从门洞穿过。 */
export const GATES: GateShape[] = [
  { x: 585, y: 719, axis: 'x', name: '南门', width: 54 },
  { x: 63, y: 470, axis: 'y', name: '西门', width: 48 },
  { x: 1058, y: 480, axis: 'y', name: '东门', width: 48 },
  { x: 525, y: 26, axis: 'x', name: '北门', width: 46 },
]

export const PLAZA = {
  cx: 558,
  cy: 445,
  r: 64,
  outer: 82,
  name: '中心广场',
}

/** 校园东南侧的场地与运动设施，主要用于丰富空间层次。 */
export const COURTS: CourtShape[] = [
  { x: 900, y: 646, w: 128, h: 76, type: 'track', name: '运动场' },
  { x: 70, y: 690, w: 130, h: 44, type: 'water', name: '景观水面' },
]

export const CAMPUS_BOUNDARY = { x: 34, y: 20, w: 1052, h: 716, rx: 34 }

export const BUILDING_TONES: Record<BuildingKind, {
  roof: string
  front: string
  side: string
  wall: string
  line: string
}> = {
  library: { roof: '#f8f3e7', front: '#d9cbb1', side: '#c3b69c', wall: '#eee4d1', line: '#9d9078' },
  teaching: { roof: '#f8faf5', front: '#ccdbce', side: '#adc0b0', wall: '#e4ebe1', line: '#81997f' },
  lab: { roof: '#eef4f5', front: '#becfd5', side: '#9fb7bf', wall: '#d9e4e8', line: '#78949e' },
  activity: { roof: '#faf2e5', front: '#e0c9a9', side: '#c8ad85', wall: '#eedcc2', line: '#a98251' },
  canteen: { roof: '#faf3e8', front: '#e3c9a4', side: '#c9ad84', wall: '#efdcc1', line: '#ad8452' },
  gym: { roof: '#eff3ed', front: '#c5d5c8', side: '#a6b9aa', wall: '#d9e4da', line: '#7f9887' },
  clinic: { roof: '#f9f9f3', front: '#d5d7cb', side: '#bbbfb0', wall: '#e8e9df', line: '#a2a697' },
  dorm: { roof: '#f9efe1', front: '#e2c39d', side: '#c8a77d', wall: '#ecd7ba', line: '#a97e50' },
  admin: { roof: '#f2f5ef', front: '#c6d4c8', side: '#a7b9aa', wall: '#d9e4da', line: '#80977f' },
  studio: { roof: '#eef2ed', front: '#c0d1c7', side: '#9fb4a8', wall: '#d4e1d8', line: '#788f83' },
}

/* ============================================================
   V5 总平面补充：庭院、入口广场、挡土墙、连廊与校园标签
   ============================================================ */

export interface PlanPoint {
  x: number
  y: number
}

export interface CampusCourtyard {
  id: string
  buildingId: string
  name: string
  points: PlanPoint[]
  paving: 'stone' | 'garden'
}

export const COURTYARDS: CampusCourtyard[] = [
  {
    id: 'library-court', buildingId: 'lib', name: '图书馆阅读庭院', paving: 'garden',
    points: [
      { x: 162, y: 153 }, { x: 258, y: 153 }, { x: 258, y: 224 }, { x: 162, y: 224 },
    ],
  },
  {
    id: 't1-court', buildingId: 't1', name: '一教中庭', paving: 'stone',
    points: [
      { x: 438, y: 142 }, { x: 494, y: 142 }, { x: 494, y: 189 }, { x: 438, y: 189 },
    ],
  },
  {
    id: 't2-court', buildingId: 't2', name: '二教中庭', paving: 'stone',
    points: [
      { x: 560, y: 134 }, { x: 612, y: 134 }, { x: 612, y: 179 }, { x: 560, y: 179 },
    ],
  },
  {
    id: 'd1-court', buildingId: 'd1', name: '一号楼庭院', paving: 'garden',
    points: [
      { x: 135, y: 616 }, { x: 190, y: 616 }, { x: 190, y: 651 }, { x: 135, y: 651 },
    ],
  },
  {
    id: 'd2-court', buildingId: 'd2', name: '二号楼庭院', paving: 'garden',
    points: [
      { x: 295, y: 616 }, { x: 350, y: 616 }, { x: 350, y: 651 }, { x: 295, y: 651 },
    ],
  },
  {
    id: 'd3-court', buildingId: 'd3', name: '三号楼庭院', paving: 'garden',
    points: [
      { x: 455, y: 622 }, { x: 514, y: 622 }, { x: 514, y: 650 }, { x: 455, y: 650 },
    ],
  },
]

export interface EntryPlaza {
  id: string
  name: string
  cx: number
  cy: number
  rx: number
  ry: number
}

export const ENTRY_PLAZAS: EntryPlaza[] = [
  { id: 'south', name: '南门广场', cx: 585, cy: 690, rx: 62, ry: 28 },
  { id: 'west', name: '西门广场', cx: 118, cy: 470, rx: 36, ry: 52 },
  { id: 'east', name: '东门广场', cx: 1002, cy: 480, rx: 38, ry: 46 },
  { id: 'north', name: '北门平台', cx: 525, cy: 42, rx: 44, ry: 30 },
]

export interface RetainingWall {
  id: string
  name: string
  top: PlanPoint[]
  bottom: PlanPoint[]
  drop: number
}

export const RETAINING_WALLS: RetainingWall[] = [
  {
    id: 'library-south-wall',
    name: '图书馆高地南侧挡土墙',
    top: [{ x: 78, y: 286 }, { x: 238, y: 286 }],
    bottom: [{ x: 78, y: 318 }, { x: 238, y: 318 }],
    drop: 4.2,
  },
  {
    id: 'library-west-wall',
    name: '图书馆高地西侧挡土墙',
    top: [{ x: 64, y: 92 }, { x: 64, y: 252 }],
    bottom: [{ x: 84, y: 92 }, { x: 84, y: 252 }],
    drop: 3.2,
  },
  {
    id: 'teaching-south-wall',
    name: '教学台地南侧挡土墙',
    top: [{ x: 568, y: 243 }, { x: 688, y: 243 }],
    bottom: [{ x: 568, y: 268 }, { x: 688, y: 268 }],
    drop: 2.4,
  },
]

export interface Skybridge {
  id: string
  name: string
  from: PlanPoint
  to: PlanPoint
  width: number
  deckHeight: number
}

export const SKYBRIDGES: Skybridge[] = [
  {
    id: 't1-t2-link', name: '教学连廊',
    from: { x: 499, y: 116 }, to: { x: 556, y: 116 },
    width: 14, deckHeight: 5.2,
  },
]

export interface CampusLabel {
  id: string
  text: string
  x: number
  y: number
  tone: 'zone' | 'landscape' | 'entrance'
  elevationAnchor?: PlanPoint
}

export const CAMPUS_LABELS: CampusLabel[] = [
  { id: 'lib-garden', text: '图书馆高地', x: 185, y: 318, tone: 'zone', elevationAnchor: { x: 185, y: 250 } },
  { id: 'teaching-court', text: '教学庭院', x: 500, y: 206, tone: 'landscape', elevationAnchor: { x: 520, y: 205 } },
  { id: 'central-green', text: '中央草坪', x: 626, y: 378, tone: 'landscape', elevationAnchor: { x: 626, y: 392 } },
  { id: 'sports-zone', text: '运动场', x: 965, y: 682, tone: 'zone', elevationAnchor: { x: 965, y: 682 } },
  { id: 'living-zone', text: '学生生活区', x: 280, y: 705, tone: 'zone', elevationAnchor: { x: 280, y: 640 } },
  { id: 'south-forecourt', text: '南门广场', x: 528, y: 680, tone: 'entrance', elevationAnchor: { x: 585, y: 690 } },
]

export const GARDEN_BEDS: { cx: number; cy: number; rx: number; ry: number; tone?: 'light' | 'deep' }[] = [
  { cx: 175, cy: 195, rx: 20, ry: 25 },
  { cx: 615, cy: 380, rx: 38, ry: 22, tone: 'light' },
  { cx: 660, cy: 414, rx: 28, ry: 18 },
  { cx: 126, cy: 530, rx: 24, ry: 18, tone: 'deep' },
  { cx: 556, cy: 572, rx: 22, ry: 16, tone: 'light' },
]