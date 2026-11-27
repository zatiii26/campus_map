/**
 * 校园平面示意图的几何数据（演示用，按“示意”而非真实测绘绘制）。
 * 坐标系：1120 × 760 的 SVG 用户坐标系。
 */

export interface BuildingShape {
  id: string
  name: string
  x: number
  y: number
  w: number
  h: number
  /** 3D 立体视图中的体块高度（用户坐标系，已适当夸张以便观感） */
  height: number
  major?: boolean
  /** 标注位置相对建筑中心的偏移 */
  labelDy?: number
}

export interface TreeShape {
  x: number
  y: number
  r: number
}

export const CAMPUS_VIEWBOX = { width: 1120, height: 760 }

export const BUILDINGS: BuildingShape[] = [
  { id: 'lib', name: '图书馆', x: 110, y: 64, w: 280, h: 180, height: 52, major: true },
  { id: 't1', name: '第一教学楼', x: 430, y: 74, w: 180, h: 150, height: 40 },
  { id: 't2', name: '第二教学楼', x: 630, y: 74, w: 170, h: 150, height: 37 },
  { id: 'lab', name: '实验中心', x: 850, y: 64, w: 200, h: 190, height: 58, major: true },
  { id: 'act', name: '大学生活动中心', x: 110, y: 300, w: 210, h: 140, height: 31 },
  { id: 'canteen', name: '学生食堂', x: 360, y: 300, w: 190, h: 140, height: 26 },
  { id: 'gym', name: '体育馆', x: 650, y: 290, w: 240, h: 170, height: 44, major: true },
  { id: 'clinic', name: '校医院', x: 900, y: 300, w: 150, h: 150, height: 25 },
  { id: 'd1', name: '1 号宿舍楼', x: 110, y: 520, w: 190, h: 140, height: 36 },
  { id: 'd2', name: '2 号宿舍楼', x: 340, y: 520, w: 190, h: 140, height: 36 },
  { id: 'admin', name: '行政楼', x: 570, y: 520, w: 210, h: 150, height: 38 },
  { id: 'gate', name: '南门', x: 900, y: 596, w: 80, h: 76, height: 16 },
]

export const BUILDING_MAP: Record<string, BuildingShape> = BUILDINGS.reduce(
  (acc, cur) => ({ ...acc, [cur.id]: cur }),
  {},
)

export const BUILDING_BY_NAME: Record<string, BuildingShape> = BUILDINGS.reduce(
  (acc, cur) => ({ ...acc, [cur.name]: cur }),
  {},
)

export const LAWNS: { x: number; y: number; w: number; h: number; alt?: boolean }[] = [
  { x: 92, y: 46, w: 316, h: 214 },
  { x: 412, y: 56, w: 406, h: 184, alt: true },
  { x: 832, y: 46, w: 236, h: 224 },
  { x: 92, y: 284, w: 476, h: 174, alt: true },
  { x: 632, y: 274, w: 436, h: 204 },
  { x: 92, y: 504, w: 456, h: 176 },
  { x: 552, y: 504, w: 446, h: 190, alt: true },
]

export const TREES: TreeShape[] = [
  { x: 76, y: 92, r: 9 },
  { x: 76, y: 152, r: 7 },
  { x: 76, y: 214, r: 8 },
  { x: 1064, y: 92, r: 8 },
  { x: 1064, y: 158, r: 7 },
  { x: 1064, y: 222, r: 9 },
  { x: 452, y: 44, r: 7 },
  { x: 520, y: 42, r: 8 },
  { x: 700, y: 44, r: 7 },
  { x: 762, y: 42, r: 8 },
  { x: 76, y: 332, r: 8 },
  { x: 76, y: 398, r: 7 },
  { x: 340, y: 322, r: 7 },
  { x: 340, y: 398, r: 8 },
  { x: 604, y: 316, r: 7 },
  { x: 620, y: 386, r: 8 },
  { x: 76, y: 566, r: 8 },
  { x: 76, y: 632, r: 7 },
  { x: 320, y: 552, r: 7 },
  { x: 320, y: 650, r: 8 },
  { x: 548, y: 560, r: 7 },
  { x: 548, y: 648, r: 8 },
  { x: 160, y: 700, r: 7 },
  { x: 520, y: 714, r: 8 },
  { x: 1040, y: 700, r: 7 },
]

/** 主路：以折线形式给出，渲染为宽描边 */
export const ROADS: string[][] = [
  // 东西向主路（北）
  ['M 56 272 H 1072'],
  // 东西向主路（南），中间让出中心广场
  ['M 56 488 H 498'],
  ['M 616 488 H 1072'],
  // 南北向道路
  ['M 410 36 V 724'],
  ['M 825 36 V 724'],
  // 广场到南门的步行道
  ['M 555 542 L 660 724'],
  ['M 555 542 L 470 724'],
]

export const PLAZA = { cx: 555, cy: 486, r: 58 }
