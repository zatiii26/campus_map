import { useMemo, useState } from 'react'
import { Drawer } from '../components/Drawer'
import { Icon } from '../components/Icon'
import { EmptyState } from '../components/ui'
import {
  detectAnnouncementConflict,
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
  scheduled: { label: '等待生效', tone: 'info' },
  active: { label: '生效中', tone: 'ok' },
  expired: { label: '已到期', tone: 'warn' },
  ended: { label: '已结束', tone: 'neutral' },
}

const EDGE_EXAMPLES = ['E-SOUTH-ENTRY', 'E-SOUTH-PLAZA', 'E-TEACHING2-EAST']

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
  edgeIds: string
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
    edgeIds: '',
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
    nextAnnouncementId,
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
  }, [announcements, tab])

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
      edgeIds: announcement.affectedEdgeIds.join(', '),
    })
    setErrors({})
    setFormOpen(true)
  }

  const buildAnnouncement = (): Announcement => {
    const timestamp = new Date()
    const localNow = toLocalInput(timestamp)
    return {
      id: editing?.id ?? nextAnnouncementId(),
      title: form.title.trim(),
      content: form.content.trim(),
      reason: form.reason.trim(),
      detourInfo: form.detourInfo.trim(),
      startsAt: form.startsAt,
      endsAt: form.endsAt,
      status: form.status,
      affectedFacilityIds: form.facilityIds,
      affectedEdgeIds: form.edgeIds
        .split(/[,，;\s]+/)
        .map((item) => item.trim())
        .filter(Boolean),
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
    if (announcement.status === 'active') {
      const conflict = detectAnnouncementConflict(announcement, announcements)
      if (conflict) {
        toast(
          `与公告 ${conflict.conflictingAnnouncementId} 在对象 ${conflict.sharedTargetId} 上时间冲突`,
          'err',
        )
        return false
      }
    }
    return true
  }

  const save = () => {
    const announcement = buildAnnouncement()
    if (!validateForPublish(announcement)) return
    const result = editing
      ? updateAnnouncement(announcement)
      : createAnnouncement(announcement)
    if (!result.ok) {
      toast(result.error, 'err')
      return
    }
    setFormOpen(false)
    toast(editing ? '公告已保存' : '公告草稿已创建')
  }

  const publish = (announcement: Announcement) => {
    if (!validateForPublish({ ...announcement, status: 'active' })) return
    const result = publishAnnouncement(announcement.id)
    if (!result.ok) {
      toast(result.error, 'err')
      return
    }
    toast('公告已发布，用户端提醒与路线状态即时更新')
  }

  const end = (announcement: Announcement) => {
    const result = endAnnouncement(announcement.id)
    if (!result.ok) {
      toast(result.error, 'err')
      return
    }
    toast('公告已结束，相关通道恢复参与路线计算')
  }

  return (
    <>
      <div className="page__head admin-page-head">
        <div>
          <p className="t-eyebrow">Passage announcements</p>
          <h2 className="section-title">临时通行公告</h2>
          <p className="t-muted">
            公告通过设施 ID 和道路边 ID 同时驱动地图提醒与路线状态；相同对象在重叠时段内禁止重复发布。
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
            {new Set(activeAnnouncements.flatMap((item) => item.affectedFacilityIds)).size}
          </strong>
          <small>个</small>
        </div>
        <div className="admin-impact-strip__item">
          <span>受影响道路边</span>
          <strong className="t-num">
            {new Set(activeAnnouncements.flatMap((item) => item.affectedEdgeIds)).size}
          </strong>
          <small>条</small>
        </div>
        <div className="admin-impact-strip__note">
          <Icon name="shield" size={16} />
          <span>
            路线模块应读取 <code>activeAnnouncements</code> 的 <code>affectedEdgeIds</code>
            ；公告结束或到期后该边自动恢复。
          </span>
        </div>
      </div>

      <div className="toolbar-row">
        <div className="segmented admin-filter-tabs" role="tablist" aria-label="按公告状态筛选">
          {(
            [
              ['all', '全部'],
              ['active', '生效中'],
              ['scheduled', '等待生效'],
              ['draft', '草稿'],
              ['expired', '已到期'],
              ['ended', '已结束'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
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
                    <span className="admin-meta-label">关闭原因</span>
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
                  {announcement.affectedEdgeIds.map((edgeId) => (
                    <span className="tag tag--mono" key={edgeId}>
                      {edgeId}
                    </span>
                  ))}
                </div>
                <div className="admin-card-actions">
                  {announcement.status !== 'ended' && (
                    <button
                      type="button"
                      className="btn btn--sm btn--ghost"
                      onClick={() => openEdit(announcement)}
                    >
                      <Icon name="edit" size={13} />
                      编辑
                    </button>
                  )}
                  {announcement.status === 'draft' && (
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
            时间字段缺失或对象为空时不能发布有效封闭公告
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
              aria-invalid={Boolean(errors.title)}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
            />
            {errors.title && <p className="field__error">{errors.title}</p>}
          </div>
          <div className="field">
            <label className="field__label" htmlFor="an-content">
              公告说明 <span className="req">*</span>
            </label>
            <textarea
              id="an-content"
              className="textarea"
              value={form.content}
              aria-invalid={Boolean(errors.content)}
              onChange={(event) => setForm({ ...form, content: event.target.value })}
            />
            {errors.content && <p className="field__error">{errors.content}</p>}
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
                aria-invalid={Boolean(errors.startsAt || errors.timeRange)}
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
                aria-invalid={Boolean(errors.endsAt || errors.timeRange)}
                onChange={(event) => setForm({ ...form, endsAt: event.target.value })}
              />
            </div>
          </div>
          {(errors.startsAt || errors.endsAt || errors.timeRange) && (
            <p className="field__error">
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
              aria-invalid={Boolean(errors.reason)}
              onChange={(event) => setForm({ ...form, reason: event.target.value })}
            />
            {errors.reason && <p className="field__error">{errors.reason}</p>}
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
              受影响设施 <span className="req">*</span>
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
            <label className="field__label" htmlFor="an-edges">
              受影响道路边 ID
            </label>
            <input
              id="an-edges"
              className="input"
              value={form.edgeIds}
              placeholder="多个 ID 用逗号分隔"
              aria-describedby="an-edges-hint"
              onChange={(event) => setForm({ ...form, edgeIds: event.target.value })}
            />
            <p className="field__hint" id="an-edges-hint">
              示例：{EDGE_EXAMPLES.join('、')}。实际 ID 由地图路线模块提供。
            </p>
          </div>
          {errors.targets && <p className="field__error">{errors.targets}</p>}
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
                  aria-checked={form.status === status}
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
