import type { Feedback } from './types'

/** 演示数据：学生提交的设施问题反馈（含处理流转记录） */
export const FEEDBACKS: Feedback[] = [
  {
    id: 'FB-2026-0118',
    facilityId: 'F-116',
    type: 'blocked',
    title: '南门闸机改造，通道完全封闭却没有现场告示',
    content:
      '今天下午推轮椅从南门进校，走到门岗才发现闸机拆了、通道拉了警戒线，只能绕到西侧人行门，多走了大概 400 米。建议在路口提前放指引牌，或者在这里同步更新停用信息。',
    contact: 'linzhiyuan@stu.example.edu',
    createdAt: '2026-11-24 16:42',
    status: 'processing',
    author: '林知远',
    replies: [
      {
        by: '保卫处 · 值班室',
        at: '2026-11-25 09:10',
        content: '已确认施工期为 11-24 至 12-06。今天下午会在南门西门各加一块绕行指引牌。',
      },
    ],
  },
  {
    id: 'FB-2026-0117',
    facilityId: 'F-105',
    type: 'damage',
    title: '一教无障碍卫生间呼叫按钮按下无反应',
    content:
      '按了三次紧急呼叫按钮，服务台的应答灯都不亮。当时里面有同学在使用，如果真的出现意外会比较危险，希望能尽快检修。',
    contact: '134****8821',
    createdAt: '2026-11-23 10:05',
    status: 'processing',
    author: '林知远',
    replies: [
      {
        by: '后勤保障部',
        at: '2026-11-23 15:20',
        content: '已联系厂商，呼叫模块与扶手一起更换，预计 11-28 前完成并做一次按压测试。',
      },
    ],
  },
  {
    id: 'FB-2026-0116',
    facilityId: 'F-108',
    type: 'blocked',
    title: '食堂西侧坡道下方中午长期停放餐车',
    content: '11:40 左右坡道最下面一级台阶被两辆餐车挡住，轮椅过不去，需要等人挪开。',
    contact: '微信：linzy_2023',
    createdAt: '2026-11-21 12:11',
    status: 'resolved',
    author: '周与安',
    replies: [
      {
        by: '餐饮服务中心',
        at: '2026-11-21 16:40',
        content: '已在坡道前 3m 划定禁停线，并调整餐车停放点。感谢反馈。',
      },
      {
        by: '无障碍环境建设办公室',
        at: '2026-11-22 09:00',
        content: '现场复查通过，后续每周巡查两次。',
      },
    ],
  },
  {
    id: 'FB-2026-0115',
    facilityId: 'F-103',
    type: 'suggestion',
    title: '图书馆客梯高峰排队久，能否公示另一部电梯',
    content:
      '早上 8:30 左右等电梯要 5 分钟以上，能否在 1 层张贴指引，告知读者可以走东侧货梯（同样方便轮椅）？',
    contact: 'linzhiyuan@stu.example.edu',
    createdAt: '2026-11-19 08:52',
    status: 'resolved',
    author: '林知远',
    replies: [
      {
        by: '图书馆办公室',
        at: '2026-11-20 11:30',
        content: '已在电梯厅加贴指引牌，并把东侧电梯纳入无障碍设施清单。',
      },
    ],
  },
  {
    id: 'FB-2026-0114',
    facilityId: 'F-110',
    type: 'blocked',
    title: '体育馆无障碍车位被普通车辆占用',
    content: '周六下午两辆车停在无障碍车位上，没有放置无障碍停车证，现场也没有巡查。',
    contact: '137****0932',
    createdAt: '2026-11-16 15:28',
    status: 'resolved',
    author: '陈以宁',
    replies: [
      {
        by: '保卫处 · 交通管理',
        at: '2026-11-17 08:40',
        content: '已联系车主挪车并进行提醒，后续在比赛日安排专人引导。',
      },
    ],
  },
  {
    id: 'FB-2026-0113',
    facilityId: 'F-106',
    type: 'info',
    title: '二教坡道开放时间与页面不一致',
    content: '页面写 06:30–22:00，但实际 21:40 东侧门就锁了，晚上自习出来被挡在坡道外面。',
    contact: 'zhouyuan@stu.example.edu',
    createdAt: '2026-11-14 21:52',
    status: 'pending',
    author: '周与安',
    replies: [],
  },
  {
    id: 'FB-2026-0112',
    facilityId: 'F-113',
    type: 'damage',
    title: '1 号楼坡道扶手有一段晃动',
    content: '靠近门口的大概 80cm 一截扶手固定螺栓松了，用力会晃，冬天扶不稳比较危险。',
    contact: 'linzhiyuan@stu.example.edu',
    createdAt: '2026-11-12 09:16',
    status: 'resolved',
    author: '林知远',
    replies: [
      {
        by: '后勤保障部',
        at: '2026-11-13 14:05',
        content: '已更换膨胀螺栓并加固，附现场照片存档。',
      },
    ],
  },
  {
    id: 'FB-2026-0111',
    facilityId: 'F-102',
    type: 'suggestion',
    title: '建议在无障碍卫生间门口增加低位标识',
    content: '标识装在门上方 2.1m，坐轮椅时看不到。建议在门侧 1.2m 高度补一块。',
    contact: '134****8821',
    createdAt: '2026-11-09 14:33',
    status: 'pending',
    author: '林知远',
    replies: [],
  },
  {
    id: 'FB-2026-0110',
    facilityId: 'F-101',
    type: 'damage',
    title: '图书馆坡道雨天积水打滑',
    content: '坡道中段有一块地面积水，推轮椅时会轻微打滑，建议加做防滑或者增加排水口。',
    contact: 'wangyi@stu.example.edu',
    createdAt: '2026-11-06 10:20',
    status: 'resolved',
    author: '王奕',
    replies: [
      {
        by: '后勤保障部',
        at: '2026-11-08 16:00',
        content: '已清理排水口并在坡面加铺防滑条。',
      },
    ],
  },
]
