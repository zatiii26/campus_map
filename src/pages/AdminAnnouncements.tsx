import {routeEdgeCatalog, edgeNames} from '../admin/routeEdgeCatalog'
import { useMemo, useState } from 'react'
import { Drawer } from '../components/Drawer'
import { Icon } from '../components/Icon'
import { EmptyState } from '../components/ui'
import {
  needsReview,
  effectiveAnnouncementState,
  validateAnnouncement,
} from '../admin/adminRules'
import type {
  Announcement,
  AnnouncementStatus,
  EffectiveAnnouncementState,
} from '../data/types'
import { useApp } from '../store/AppStore'

const STATE_META: Record<
  EffectiveAnnouncementState,
  { label: string; tone: 'neutral' | 'warn' | 'ok' | 'info' | 'danger' }
> = {
  draft: { label: '草稿', tone: 'neutral' },
  scheduled: { label: '预约生效', tone: 'info' },
  active: { label: '当前生效', tone: 'ok' },
  expired: { label: '已过期', tone: 'warn' },
  ended: { label: '已结束', tone: 'neutral' },
}



function toLocalInput(date: Date) {
  const pad = (number: number) => String(number).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`
}

function defaultDateRange() {
  const start = new Date()
  start.setMinutes(0, 0, 0)
  start.setHours(start.getHours() + 1)
  const end = new Date(start)
  end.setDate(end.getDate() + 2)
  return [toLocalInput(start), toLocalInput(end)] as const
}

interface AnnouncementForm {
  title: string
  content: string
  reason: string
  detourInfo: string
  startsAt: string
  endsAt: string
  status: AnnouncementStatus
  facilityIds: string[]
  kind: NonNullable<Announcement['kind']>
  edgeEffects: NonNullable<Announcement['edgeEffects']>
  facilityEffects: NonNullable<Announcement['facilityEffects']>
}

function emptyForm(): AnnouncementForm {
  const [startsAt, endsAt] = defaultDateRange()
  return {
    title: '',
    content: '',
    reason: '',
    detourInfo: '',
    startsAt,
    endsAt,
    status: 'draft',
    facilityIds: [],
    kind:'notice_only', edgeEffects:[], facilityEffects:[],
  }
}

export function AdminAnnouncements() {
  const {
    announcements,
    facilities,
    activeAnnouncements,
    createAnnouncement,
    updateAnnouncement,
    publishAnnouncement,
    endAnnouncement,
    toast,
  } = useApp()
  const [tab, setTab] = useState<'all' | EffectiveAnnouncementState>('all')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Announcement | null>(null)
  const [form, setForm] = useState<AnnouncementForm>(emptyForm)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const rows = useMemo(() => {
    const now = new Date()
    return announcements
      .map((announcement) => ({
        announcement,
        effective: effectiveAnnouncementState(announcement, now),
      }))
      .filter((row) => tab === 'all' || row.effective === tab)
      .sort((left, right) => right.announcement.updatedAt.localeCompare(left.announcement.updatedAt))
  }, [announcements, tab, activeAnnouncements])

  const openCreate = () => {
    setEditing(null)
    setForm(emptyForm())
    setErrors({})
    setFormOpen(true)
  }

  const openEdit = (announcement: Announcement) => {
    if (announcement.status === 'ended') {
      toast('已结束公告只保留历史记录，不能继续编辑', 'err')
      return
    }
    setEditing(announcement)
    setForm({
      title: announcement.title,
      content: announcement.content,
      reason: announcement.reason,
      detourInfo: announcement.detourInfo,
      startsAt: announcement.startsAt,
      endsAt: announcement.endsAt,
      status: announcement.status,
      facilityIds: announcement.affectedFacilityIds,
      kind: announcement.kind ?? 'notice_only', edgeEffects:announcement.edgeEffects ?? [], facilityEffects:announcement.facilityEffects ?? [],
    })
    setErrors({})
    setFormOpen(true)
  }

  const buildAnnouncement = (): Announcement => {
    const timestamp = new Date()
    const localNow = toLocalInput(timestamp)
    return {
      id: editing?.id ?? '',
      title: form.title.trim(),
      content: form.content.trim(),
      reason: form.reason.trim(),
      detourInfo: form.detourInfo.trim(),
      startsAt: form.startsAt,
      endsAt: form.endsAt,
      status: form.status,
      affectedFacilityIds: form.facilityIds,
      affectedEdgeIds: [],
      targetReview:'verified', kind:form.kind,
      edgeEffects: form.kind==='access_restriction' ? form.edgeEffects : [],
      facilityEffects: form.kind==='access_restriction' ? form.facilityEffects : [],
      createdAt: editing?.createdAt ?? localNow,
      updatedAt: localNow,
      createdBy: editing?.createdBy ?? '王砚秋',
    }
  }

  const validateForPublish = (announcement: Announcement) => {
    const validation = validateAnnouncement(announcement)
    setErrors(validation.errors)
    if (!validation.ok) {
      toast(Object.values(validation.errors)[0] ?? '请检查公告内容', 'err')
      return false
    }
    return true
  }

  const save = async () => {
    const announcement = buildAnnouncement()
    if (!validateForPublish(announcement)) return
    const result = editing
      ? await updateAnnouncement(announcement)
      : await createAnnouncement(announcement)
    if (!result.ok) {
      toast(result.error, 'err')
      return
    }
    setFormOpen(false)
    toast(editing ? '公告已保存' : form.status === 'active' ? '公告已发布' : '公告草稿已创建')
  }

  const publish = async (announcement: Announcement) => {
    if (!validateForPublish({ ...announcement, status: 'active' })) return
    const result = await publishAnnouncement(announcement.id)
    if (!result.ok) {
      toast(result.error, 'err')
      return
    }
    toast('公告已发布，将按生效时间更新通行提示')
  }

  const end = async (announcement: Announcement) => {
    const result = await endAnnouncement(announcement.id)
    if (!result.ok) {
      toast(result.error, 'err')
      return
    }
    toast('公告已结束，其他有效限制仍然保留')
  }

  return (
    <>
      <div className="page__head admin-page-head">
        <div>

          <h2 className="section-title">临时通行公告</h2>
          <p className="t-muted">
            普通通知显示在地图上。通行限制生效后，系统会自动重算相关路线。
          </p>
        </div>
        <span className="spacer" />
        <button type="button" className="btn btn--primary" onClick={openCreate}>
          <Icon name="plus" size={15} />
          新建公告
        </button>
      </div>

      <div className="admin-impact-strip">
        <div className="admin-impact-strip__item">
          <span>当前生效</span>
          <strong className="t-num">{activeAnnouncements.length}</strong>
          <small>条公告</small>
        </div>
        <div className="admin-impact-strip__item">
          <span>受影响设施</span>
          <strong className="t-num">
            {new Set(activeAnnouncements.filter(a=>!needsReview(a) && a.kind==='access_restriction').flatMap((item) => (item.facilityEffects ?? []).map(e=>e.facilityId))).size}
          </strong>
          <small>个</small>
        </div>
        <div className="admin-impact-strip__item">
          <span>受影响道路边</span>
          <strong className="t-num">
            {new Set(activeAnnouncements.filter(a=>!needsReview(a) && a.kind==='access_restriction').flatMap((item) => (item.edgeEffects ?? []).map(e=>e.edgeId))).size}
          </strong>
          <small>条</small>
        </div>
        <div className="admin-impact-strip__note">
          <Icon name="shield" size={16} />
          <span>
            道路限制取所有生效公告的并集。结束一条公告后，其他公告仍可能限制同一路段。
          </span>
        </div>
      </div>

      <div className="toolbar-row">
        <div className="segmented admin-filter-tabs" role="group" aria-label="按公告状态筛选">
          {(
            [
              ['all', '全部'],
              ['active', '当前生效'],
              ['scheduled', '预约生效'],
              ['draft', '草稿'],
              ['expired', '已过期'],
              ['ended', '已结束'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={tab === key}
              className="segmented__item"
              data-active={tab === key}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="spacer" />
        <span className="t-muted" style={{ fontSize: 'var(--fs-12)' }}>
          共 {rows.length} 条
        </span>
      </div>

      {rows.length === 0 ? (
        <div className="card">
          <EmptyState
            icon="bell"
            title="当前视图没有公告"
            desc="新建公告后，可先保存为草稿，再确认影响对象与时间后发布。"
            action={
              <button type="button" className="btn btn--sm" onClick={openCreate}>
                新建公告
              </button>
            }
          />
        </div>
      ) : (
        <div className="announcement-list">
          {rows.map(({ announcement, effective }) => {
            const meta = STATE_META[effective]
            const affectedFacilities = facilities.filter((facility) =>
              announcement.affectedFacilityIds.includes(facility.id),
            )
            return (
              <article className="card card--pad announcement-card" key={announcement.id}>
                <div className="announcement-card__head">
                  <strong>{announcement.kind === 'access_restriction' ? '通行限制' : '普通通知'}</strong>
                  <span className={`badge badge--${meta.tone}`}>
                    <span className="badge__dot" />
                    {meta.label}
                  </span>
                  <h3>{announcement.title}</h3>
                  <span className="spacer" />
                  <span className="t-num t-muted">{announcement.id}</span>
                </div>
                <p className="announcement-card__content">{announcement.content}</p>
                <div className="announcement-card__grid">
                  <div>
                    <span className="admin-meta-label">生效时段</span>
                    <p className="t-num">
                      {announcement.startsAt.replace('T', ' ')} 至{' '}
                      {announcement.endsAt.replace('T', ' ')}
                    </p>
                  </div>
                  <div>
                    <span className="admin-meta-label">公告原因</span>
                    <p>{announcement.reason}</p>
                  </div>
                  <div>
                    <span className="admin-meta-label">绕行建议</span>
                    <p>{announcement.detourInfo || '尚未填写'}</p>
                  </div>
                </div>
                <div className="announcement-targets">
                  {affectedFacilities.map((facility) => (
                    <span className="tag" key={facility.id}>
                      {facility.name}
                    </span>
                  ))}
                  {needsReview(announcement) && <strong>影响范围待核实 · 无通行限制</strong>}
                  {(announcement.facilityEffects ?? []).map(e=><span key={e.facilityId}>{facilities.find(f=>f.id===e.facilityId)?.name} · {e.status==='closed'?'关闭':'维护'}</span>)}
                  {(announcement.edgeEffects ?? []).map(e=><span key={e.edgeId}>{edgeNames.get(e.edgeId)} · {e.status==='closed'?'关闭':'维护'}</span>)}
                  {announcement.affectedEdgeIds.filter(id=>!announcement.edgeEffects?.some(effect=>effect.edgeId===id)).map((edgeId) => (
                    <span className="tag tag--mono" key={edgeId}>
                      {edgeNames.get(edgeId) ?? edgeId}
                    </span>
                  ))}
                </div>
                <div className="admin-card-actions">
                  {announcement.status !== 'ended' && effective !== 'expired' && !needsReview(announcement) && (
                    <button
                      type="button"
                      className="btn btn--sm btn--ghost"
                      onClick={() => openEdit(announcement)}
                    >
                      <Icon name="edit" size={13} />
                      编辑
                    </button>
                  )}
                  {announcement.status === 'draft' && !needsReview(announcement) && (
                    <button
                      type="button"
                      className="btn btn--sm btn--primary"
                      onClick={() => publish(announcement)}
                    >
                      <Icon name="send" size={13} />
                      发布
                    </button>
                  )}
                  {announcement.status === 'active' && (
                    <button
                      type="button"
                      className="btn btn--sm btn--danger"
                      onClick={() => end(announcement)}
                    >
                      <Icon name="close" size={13} />
                      结束公告
                    </button>
                  )}
                  <span className="spacer" />
                  <span className="t-muted t-num">更新于 {announcement.updatedAt}</span>
                </div>
              </article>
            )
          })}
        </div>
      )}

      <Drawer
        open={formOpen}
        onClose={() => setFormOpen(false)}
        labelledBy="announcement-form-title"
      >
        <div className="drawer__head">
          <div className="drawer__head-row">
            <span className="badge badge--info">
              <Icon name={editing ? 'edit' : 'plus'} size={12} />
              {editing ? '编辑公告' : '新建公告'}
            </span>
            <span className="spacer" />
            <button
              type="button"
              className="btn btn--icon btn--sm btn--ghost"
              onClick={() => setFormOpen(false)}
              aria-label="关闭公告表单"
            >
              <Icon name="close" size={16} />
            </button>
          </div>
          <h2 id="announcement-form-title" className="drawer__title">
            {editing ? form.title || '编辑临时通行公告' : '说明本次通行变化'}
          </h2>
          <p className="drawer__sub">
            <Icon name="info" size={13} />
            普通通知只展示消息。通行限制需明确指定道路或设施。
          </p>
        </div>
        <div className="drawer__body">
          <div className="field">
            <label className="field__label" htmlFor="an-title">
              公告标题 <span className="req">*</span>
            </label>
            <input
              id="an-title"
              className="input"
              value={form.title}
              aria-invalid={Boolean(errors.title)} aria-describedby={errors.title ? 'error-title' : undefined}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
            />
            {errors.title && <p className="field__error" id="error-title">{errors.title}</p>}
          </div>
          <div className="field">
            <label className="field__label" htmlFor="an-content">
              公告说明 <span className="req">*</span>
            </label>
            <textarea
              id="an-content"
              className="textarea"
              value={form.content}
              aria-invalid={Boolean(errors.content)} aria-describedby={errors.content ? 'error-content' : undefined}
              onChange={(event) => setForm({ ...form, content: event.target.value })}
            />
            {errors.content && <p className="field__error" id="error-content">{errors.content}</p>}
          </div>
          <div className="form-grid">
            <div className="field">
              <label className="field__label" htmlFor="an-start">
                生效时间 <span className="req">*</span>
              </label>
              <input
                id="an-start"
                className="input"
                type="datetime-local"
                value={form.startsAt}
                aria-invalid={Boolean(errors.startsAt || errors.timeRange)} aria-describedby={errors.startsAt || errors.endsAt || errors.timeRange ? "error-range" : undefined}
                onChange={(event) => setForm({ ...form, startsAt: event.target.value })}
              />
            </div>
            <div className="field">
              <label className="field__label" htmlFor="an-end">
                预计结束 <span className="req">*</span>
              </label>
              <input
                id="an-end"
                className="input"
                type="datetime-local"
                value={form.endsAt}
                aria-invalid={Boolean(errors.endsAt || errors.timeRange)} aria-describedby={errors.startsAt || errors.endsAt || errors.timeRange ? "error-range" : undefined}
                onChange={(event) => setForm({ ...form, endsAt: event.target.value })}
              />
            </div>
          </div>
          {(errors.startsAt || errors.endsAt || errors.timeRange) && (
            <p className="field__error" id="error-range">
              {errors.startsAt ?? errors.endsAt ?? errors.timeRange}
            </p>
          )}
          <div className="field">
            <label className="field__label" htmlFor="an-reason">
              关闭或维护原因 <span className="req">*</span>
            </label>
            <input
              id="an-reason"
              className="input"
              value={form.reason}
              aria-invalid={Boolean(errors.reason)} aria-describedby={errors.reason ? 'error-reason' : undefined}
              onChange={(event) => setForm({ ...form, reason: event.target.value })}
            />
            {errors.reason && <p className="field__error" id="error-reason">{errors.reason}</p>}
          </div>
          <div className="field">
            <label className="field__label" htmlFor="an-detour">
              替代通道或绕行建议
            </label>
            <textarea
              id="an-detour"
              className="textarea admin-textarea--compact"
              value={form.detourInfo}
              onChange={(event) => setForm({ ...form, detourInfo: event.target.value })}
            />
          </div>
          <fieldset className="admin-choice-field">
            <legend className="field__label">
              关联设施（仅展示）
            </legend>
            <div className="admin-check-grid">
              {facilities
                .filter((facility) => !facility.archivedAt)
                .map((facility) => (
                  <label className="checkbox admin-check" key={facility.id}>
                    <input
                      type="checkbox"
                      checked={form.facilityIds.includes(facility.id)}
                      onChange={(event) =>
                        setForm({
                          ...form,
                          facilityIds: event.target.checked
                            ? [...form.facilityIds, facility.id]
                            : form.facilityIds.filter((id) => id !== facility.id),
                        })
                      }
                    />
                    <span>
                      {facility.name}
                      <small className="t-num">{facility.id}</small>
                    </span>
                  </label>
                ))}
            </div>
          </fieldset>
          <div className="field">
            <label htmlFor="an-kind">公告类型</label>
            <select id="an-kind" className="input" value={form.kind} onChange={e=>setForm({...form,kind:e.target.value as AnnouncementForm['kind']})}>
              <option value="notice_only">普通通知</option><option value="access_restriction">通行限制</option>
            </select>
            {form.kind==='access_restriction' && <>
              <p className="flow-note" role="status">已选 {form.edgeEffects.length} 条道路、{form.facilityEffects.length} 个设施限制。生效后可能改道或导致无可行路线。仅关联设施不会限制通行。</p>
              <label htmlFor="an-edges">选择限制道路</label>
              <select id="an-edges" className="input" value="" onChange={e=>setForm({...form,edgeEffects:[...form.edgeEffects,{edgeId:e.target.value,status:'closed'}]})}>
                <option value="" disabled>添加道路</option>
                {routeEdgeCatalog.edges.filter(e=>!form.edgeEffects.some(v=>v.edgeId===e.id)).map(e=><option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
              {form.edgeEffects.map(effect=><label key={effect.edgeId}>{edgeNames.get(effect.edgeId)}
                <select className="select" value={effect.status} onChange={e=>setForm({...form,edgeEffects:form.edgeEffects.flatMap(v=>v!==effect?[v]:e.target.value==='remove'?[]:[{...v,status:e.target.value as typeof v.status}])})}>
                  <option value="closed">关闭</option><option value="maintenance">维护</option><option value="remove">移除影响</option>
                </select></label>)}
              <label htmlFor="an-effect">选择限制设施</label>
              <select id="an-effect" className="input" value="" onChange={e=>setForm({...form,facilityEffects:[...form.facilityEffects,{facilityId:e.target.value,status:'maintenance'}]})}>
                <option value="" disabled>添加设施影响</option>
                {facilities.filter(f=>!f.archivedAt && !form.facilityEffects.some(v=>v.facilityId===f.id)).map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
              {form.facilityEffects.map(effect=><label key={effect.facilityId}>{facilities.find(f=>f.id===effect.facilityId)?.name}
                <select className="select" value={effect.status} onChange={e=>setForm({...form,facilityEffects:form.facilityEffects.flatMap(v=>v!==effect?[v]:e.target.value==='remove'?[]:[{...v,status:e.target.value as typeof v.status}])})}>
                  <option value="closed">关闭</option><option value="maintenance">维护</option><option value="remove">移除影响</option>
                </select></label>)}
            </>}
          </div>
          {errors.targets && <p role="alert" className="field__error">{errors.targets}</p>}
          <div className="field">
            <span className="field__label">保存方式</span>
            <div className="choice-row" role="radiogroup" aria-label="公告保存方式">
              {(
                [
                  ['draft', '保存草稿'],
                  ['active', '直接发布'],
                ] as const
              ).map(([status, label]) => (
                <button
                  key={status}
                  type="button"
                  role="radio"
                  disabled={editing?.status === 'active' && status === 'draft'} aria-checked={form.status === status}
                  className="choice"
                  onClick={() => setForm({ ...form, status })}
                >
                  <span className="choice__mark" />
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="drawer__foot">
          <button
            type="button"
            className="btn btn--primary btn--lg btn--block"
            onClick={save}
          >
            <Icon name="save" size={16} />
            {editing ? '保存修改' : form.status === 'active' ? '发布公告' : '创建草稿'}
          </button>
          <button type="button" className="btn btn--lg" onClick={() => setFormOpen(false)}>
            取消
          </button>
        </div>
      </Drawer>
    </>
  )
}
