import { browserBackend, createMemoryBackend, LEGACY_KEYS, load, save, STORAGE_KEY, withWriteLock, type Envelope } from './storage'
import { initialEnvelope } from '../data/seeds'
import { edgeNames } from '../admin/routeEdgeCatalog'

const keys = [STORAGE_KEY, ...LEGACY_KEYS]
const roads = new Set(edgeNames.keys())
export function exportData() {
  const db = browserBackend()
  if (!db) throw Error('无法访问本地数据')
  const raw = Object.fromEntries(keys.map(k=>[k, db.getItem(k)]))
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(raw)],{type:'application/json'}))
  link.download = 'campus-backup-'+Date.now()+'.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),2000)
}

export function previewFile(text: string): Envelope {
  const file = JSON.parse(text)
  const data = createMemoryBackend()
  if (file.schemaVersion !== undefined) data.setItem(STORAGE_KEY,text)
  else if (Array.isArray(file.facilities)) data.setItem(file.version===2?LEGACY_KEYS[0]:LEGACY_KEYS[1],text)
  else for (const k of keys) if (typeof file[k]==='string') data.setItem(k,file[k])
  const plan = load(data,undefined,roads)
  if (plan.status !== 'ok' && plan.status !== 'migrated') throw Error('快照损坏、为空或版本不支持，未写入')
  return plan.envelope
}

export function summary(e:Envelope) {
  return ['设施 '+e.facilities.length,'反馈 '+e.feedbacks.length,'核验 '+e.verifications.length,
    '公告 '+e.announcements.length, ...e.migrations.flatMap(m=>m.notes).slice(0,10)].join(' · ')
}

export async function importData(file: File) {
  const db = browserBackend()
  if (!navigator.locks || !db) throw Error('缺少安全写入条件')
  const before = db.getItem(STORAGE_KEY)
  const plan = previewFile(await file.text())
  const current = load(db,undefined,roads)
  if (current.status==='future') throw Error('当前数据版本较高，不能降级')
  if (current.status==='ok' && (current.envelope.revision || current.envelope.migrations.some(m=>m.source!=='seed')))
    throw Error('当前已有业务操作。请使用空白浏览器环境导入，避免覆盖记录。')
  if (!confirm('导入预览（含私人数据，仅使用可信文件）\n'+summary(plan)+'\n将备份当前快照，再恢复该文件。是否继续？')) return
  await withWriteLock(async ()=>{
    if (before!==db.getItem(STORAGE_KEY)) throw Error('数据发生变化，请重新预览')
    if (before!==null) db.setItem(STORAGE_KEY+':backup:'+crypto.randomUUID(),before)
    const r=save(db,{...plan, revision:plan.revision+1,session:{...plan.session,userId:'user-lin'}})
    if (!r.ok) throw Error(r.message)
  })
  location.reload()
}

// 首次启动与业务提交使用同一把锁，避免两个标签同时初始化。
export async function prepareStorage() {
  const db=browserBackend()
  if (!db || !navigator.locks) return
  await withWriteLock(async ()=>{
    const plan=load(db,undefined,roads)
    if (plan.status==='migrated') {
      if (!confirm('发现旧版记录，原始键将保留。\n'+summary(plan.envelope)+'\n确认迁移？取消将仅导出备份。')) {
        exportData()
        throw Error('迁移未确认，原数据保持不变。刷新可重新预览。')
      }
      const r=save(db,plan.envelope)
      if (!r.ok) throw Error(r.message)
    } else if (plan.status==='empty') {

      const r=save(db,initialEnvelope(new Date().toISOString()))
      if (!r.ok) throw Error(r.message)
    }
  })
}
