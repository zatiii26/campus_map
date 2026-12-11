import { useMemo, useState } from 'react'
import { Drawer } from '../components/Drawer'
import { FacilityQr } from '../components/FacilityQr'
import { Icon } from '../components/Icon'
import { CatTag, EmptyState, StatusBadge } from '../components/ui'
import { validateFacility } from '../admin/adminRules'
import { BUILDINGS, CAMPUS_VIEWBOX } from '../data/campus'
import {
  CATEGORIES,
  STATUS_META,
  type Category,
  type Facility,
  type FacilityStatus,
  type VerificationStatus,
} from '../data/types'
import { useApp } from '../store/AppStore'

type ArchiveFilter = 'active' | 'archived' | 'all'

const VERIFICATION_META: Record<
  VerificationStatus,
  { label: string; tone: 'neutral' | 'warn' | 'ok' | 'info' }
> = {
  verified: { label: '已核验', tone: 'ok' },
  pending: { label: '待核验', tone: 'info' },
  stale: { label: '信息待更新', tone: 'warn' },
  unverified: { label: '未核验', tone: 'neutral' },
}

interface FacilityForm {
  id: string
  name: string
  category: Category
  building: string
  floor: string
  x: string
  y: string
  status: FacilityStatus
  statusReason: string
  expectedReopenAt: string
  hours: string
  description: string
  note: string
  features: string
}

const DEFAULT_HOURS = '周一至周五 07:00–22:00'

export function AdminFacilities() {
  const {
    facilities,
    addFacility,
    updateFacility,
    setFacilityStatus,
    archiveFacility,
    toast,
  } = useApp()
  const [verificationFilter, setVerificationFilter] = useState('all')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | FacilityStatus>('all')
  const [archiveFilter, setArchiveFilter] = useState<ArchiveFilter>('active')
  const [editing, setEditing] = useState<Facility | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState<FacilityForm>(() => emptyForm(''))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [archiveTarget, setArchiveTarget] = useState<Facility | null>(null)
  const [statusTarget, setStatusTarget] = useState<Facility | null>(null)
  const [statusForm, setStatusForm] = useState({
    status: 'maintenance' as FacilityStatus,
    reason: '',
    expectedReopenAt: '',
  })

  const list = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    return facilities.filter((facility) => {
      const matchesQuery =
        !normalizedQuery ||
        facility.id.toLowerCase().includes(normalizedQuery) ||
        facility.name.toLowerCase().includes(normalizedQuery) ||
        facility.building.toLowerCase().includes(normalizedQuery)
      const matchesStatus = statusFilter === 'all' || facility.status === statusFilter
      const matchesArchive =
        archiveFilter === 'all' ||
        (archiveFilter === 'archived' && Boolean(facility.archivedAt)) ||
        (archiveFilter === 'active' && !facility.archivedAt)
      return matchesQuery && matchesStatus && matchesArchive &&
        (verificationFilter === 'all' || verificationFilter === (facility.verificationStatus ?? 'unverified')) &&
        (categoryFilter === 'all' || categoryFilter === facility.category)
    })
  }, [categoryFilter, verificationFilter, archiveFilter, facilities, query, statusFilter])

  const openCreate = () => {
    setEditing(null)
    setForm(emptyForm(''))
    setErrors({})
    setFormOpen(true)
  }

  const openEdit = (facility: Facility) => {
    if (facility.archivedAt) {
      toast('归档设施只读，不能继续编辑', 'err')
      return
    }
    setEditing(facility)
    setForm({
      id: facility.id,
      name: facility.name,
      category: facility.category,
      building: facility.building,
      floor: facility.floor,
      x: String(facility.x),
      y: String(facility.y),
      status: facility.status,
      statusReason: facility.statusReason ?? '',
      expectedReopenAt: facility.expectedReopenAt ?? '',
      hours: facility.hours,
      description: facility.description,
      note: facility.note,
      features: facility.features.join('、'),
    })
    setErrors({})
    setFormOpen(true)
  }

  const updateCoordinate = (event: React.PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = Math.round(((event.clientX - bounds.left) / bounds.width) * CAMPUS_VIEWBOX.width)
    const y = Math.round(((event.clientY - bounds.top) / bounds.height) * CAMPUS_VIEWBOX.height)
    setForm((current) => ({
      ...current,
      x: String(Math.max(0, Math.min(CAMPUS_VIEWBOX.width, x))),
      y: String(Math.max(0, Math.min(CAMPUS_VIEWBOX.height, y))),
    }))
  }

  const save = async () => {
    const input = {
      id: form.id.trim(),
      name: form.name.trim(),
      category: form.category,
      building: form.building,
      floor: form.floor.trim(),
      x: Number(form.x),
      y: Number(form.y),
      status: form.status,
      statusReason: form.statusReason.trim(),
      expectedReopenAt: form.expectedReopenAt,
    }
    const validation = validateFacility(input)
    const nextErrors = { ...validation.errors }
    if (!editing) delete nextErrors.id
    if (
      !editing &&
      facilities.some((facility) => facility.id.toLowerCase() === input.id.toLowerCase())
    ) {
      nextErrors.id = `设施编号 ${input.id} 已存在`
    }
    if (!form.hours.trim()) nextErrors.hours = '请填写开放时间'
    if (!form.description.trim()) nextErrors.description = '请补充设施说明'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) {
      toast(Object.values(nextErrors)[0] ?? '请检查设施信息', 'err')
      return
    }

    const featureList = form.features
      .split(/[、,，;；]/)
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 6)

    const common: Partial<Facility> = {
      id: input.id,
      name: input.name,
      category: input.category,
      building: input.building,
      floor: input.floor,
      x: input.x,
      y: input.y,
      status: input.status,
      statusReason: input.statusReason,
      expectedReopenAt: input.expectedReopenAt || undefined,
      hours: form.hours.trim(),
      description: form.description.trim(),
      note: form.note.trim() || '暂无特别说明。',
      features: featureList.length ? featureList : editing?.features ?? ['待管理员补充'],
      updatedAt: new Date().toISOString().slice(0, 10),
    }

    const result = editing
      ? await updateFacility(editing.id, common)
      : await addFacility({
          id: input.id,
          name: input.name,
          category: input.category,
          building: input.building,
          floor: input.floor,
          x: input.x,
          y: input.y,
          status: input.status,
          statusReason: input.statusReason,
          expectedReopenAt: input.expectedReopenAt || undefined,
          hours: form.hours.trim(),
          description: form.description.trim(),
          note: form.note.trim() || '暂无特别说明。',
          features: featureList.length ? featureList : ['待管理员补充'],
          updatedAt: new Date().toISOString().slice(0, 10),
          views: 0,
          rating: 0,
          feedbackCount: 0,
          archivedAt: null,
          verificationStatus: 'unverified',
          lastVerifiedAt: null,
          verificationHistory: [],
        })
    if (!result.ok) {
      toast(result.error, 'err')
      return
    }
    setFormOpen(false)
    toast(editing ? '设施信息已保存并同步到用户端' : '设施已新增，坐标已写入统一设施数据')
  }

  const openStatusEditor = (facility: Facility) => {
    setStatusTarget(facility)
    setStatusForm({
      status: facility.status === 'open' ? 'maintenance' : facility.status,
      reason: facility.statusReason ?? '',
      expectedReopenAt: facility.expectedReopenAt ?? '',
    })
  }

  const saveStatus = async () => {
    if (!statusTarget) return
    const result = await setFacilityStatus(statusTarget.id, statusForm.status, {
      reason: statusForm.reason,
      expectedReopenAt: statusForm.expectedReopenAt || undefined,
    })
    if (!result.ok) {
      toast(result.error, 'err')
      return
    }
    setStatusTarget(null)
    toast('设施运行状态已更新，并保留核验状态')
  }

  const confirmArchive = async () => {
    if (!archiveTarget) return
    const result = await archiveFacility(archiveTarget.id)
    if (!result.ok) {
      toast(result.error, 'err')
      return
    }
    toast('设施已归档：公开地图与清单隐藏，历史反馈保留')
    setArchiveTarget(null)
  }

  const xValue = Number(form.x)
  const yValue = Number(form.y)
  const pointVisible =
    Number.isFinite(xValue) &&
    Number.isFinite(yValue) &&
    xValue >= 0 &&
    xValue <= CAMPUS_VIEWBOX.width &&
    yValue >= 0 &&
    yValue <= CAMPUS_VIEWBOX.height

  return (
    <>
      <div className="toolbar-row admin-toolbar">
        <div className="search" style={{ maxWidth: 320, flex: 1 }}>
          <Icon name="search" size={15} />
          <input
            className="input"
            type="search"
            placeholder="搜索编号、名称或楼栋"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="搜索设施"
          />
        </div>
        <select className="select select--compact" aria-label="设施分类" value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)}>
          <option value="all">全部类别</option>
          {CATEGORIES.map(c=><option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
        <select className="select select--compact" aria-label="核验状态" value={verificationFilter} onChange={e=>setVerificationFilter(e.target.value)}>
          <option value="all">全部核验状态</option>
          {Object.entries(VERIFICATION_META).map(([key,m])=><option key={key} value={key}>{m.label}</option>)}
        </select>
        <div className="segmented admin-filter-tabs"  role="group" aria-label="按运行状态筛选">
          {(
            [
              ['all', '全部状态'],
              ['open', '开放'],
              ['maintenance', '维护'],
              ['closed', '关闭'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className="segmented__item"
              data-active={statusFilter === key}
              aria-pressed={statusFilter === key}
              onClick={() => setStatusFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <select
          className="select select--compact"
          value={archiveFilter}
          onChange={(event) => setArchiveFilter(event.target.value as ArchiveFilter)}
          aria-label="按归档状态筛选"
        >
          <option value="active">当前台账</option>
          <option value="archived">已归档</option>
          <option value="all">全部记录</option>
        </select>
        <span className="spacer" />
        <button type="button" className="btn btn--primary" onClick={openCreate}>
          <Icon name="plus" size={15} />
          新增设施
        </button>
      </div>

      <div className="card card--pad">
        <div className="panel-head">
          <h2 className="panel-title">
            <Icon name="building" size={15} /> 设施台账
            <span className="panel-title__hint">当前视图 {list.length} 条</span>
          </h2>
          <span className="t-muted" style={{ fontSize: 'var(--fs-12)' }}>
            运行状态与核验状态分列维护；归档不会删除历史反馈
          </span>
        </div>

        {list.length === 0 ? (
          <EmptyState
            icon="search"
            title="没有符合条件的设施"
            desc="调整筛选条件，或新增一个设施点位。"
            action={
              <button type="button" className="btn btn--sm" onClick={openCreate}>
                新增设施
              </button>
            }
          />
        ) : (
          <div className="table-wrap">
            <table className="table admin-facility-table">
              <thead>
                <tr>
                  <th>设施</th>
                  <th>位置与坐标</th>
                  <th>类别</th>
                  <th>运行状态</th>
                  <th>信息核验</th>
                  <th>记录</th>
                  <th style={{ textAlign: 'right' }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {list.map((facility) => {
                  const verification = VERIFICATION_META[facility.verificationStatus ?? 'unverified']
                  return (
                    <tr key={facility.id} className={facility.archivedAt ? 'is-archived' : undefined}>
                      <td>
                        <div className="cell-strong">{facility.name}</div>
                        <div className="table__sub">净宽 {facility.accessibility?.clearWidthMeters == null ? '未知' : facility.accessibility.clearWidthMeters+' m'} · 坡度 {facility.accessibility?.slopePercent == null ? '未知' : facility.accessibility.slopePercent+'%'}</div>
                        <div className="table__sub t-num">
                          {facility.id}
                          {facility.archivedAt && ' · 已归档'}
                        </div>
                      </td>
                      <td>
                        <div>{facility.building}</div>
                        <div className="table__sub">{facility.floor}</div>
                        <div className="table__sub t-num">
                          x {facility.x} · y {facility.y}
                        </div>
                      </td>
                      <td>
                        <CatTag category={facility.category} short />
                      </td>
                      <td>
                        <StatusBadge status={facility.status} />
                        {facility.statusReason && (
                          <div className="table__sub admin-table-note">{facility.statusReason}</div>
                        )}
                      </td>
                      <td>
                        <span className={`badge badge--${verification.tone}`}>
                          <span className="badge__dot" />
                          {verification.label}
                        </span>
                        {facility.lastVerifiedAt && (
                          <div className="table__sub t-num">
                            {facility.lastVerifiedAt.slice(0, 10)}
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="t-num">{facility.feedbackCount} 条反馈</div>
                        <div className="table__sub">
                          {facility.verificationHistory?.length ?? 0} 条核验记录
                        </div>
                      </td>
                      <td>
                        <div className="row-actions">
                          {!facility.archivedAt ? (
                            <>
                              <button
                                type="button"
                                className="btn btn--sm btn--ghost"
                                onClick={() => openStatusEditor(facility)}
                              >
                                <Icon name="refresh" size={13} />
                                状态
                              </button>
                              <button
                                type="button"
                                className="btn btn--sm btn--ghost"
                                onClick={() => openEdit(facility)}
                              >
                                <Icon name="edit" size={13} />
                                编辑
                              </button>
                              <button
                                type="button"
                                className="btn btn--sm btn--danger"
                                onClick={() => setArchiveTarget(facility)}
                              >
                                <Icon name="trash" size={13} />
                                归档
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              className="btn btn--sm btn--ghost"
                              disabled
                            >
                              已归档
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Drawer
        open={formOpen}
        onClose={() => setFormOpen(false)}
        labelledBy="facility-form-title"
      >
        <div className="drawer__head">
          <div className="drawer__head-row">
            <span className="badge badge--info">
              <Icon name={editing ? 'edit' : 'plus'} size={12} />
              {editing ? '编辑设施' : '新增设施'}
            </span>
            <span className="spacer" />
            <button
              type="button"
              className="btn btn--icon btn--sm btn--ghost"
              onClick={() => setFormOpen(false)}
              aria-label="关闭设施表单"
            >
              <Icon name="close" size={16} />
            </button>
          </div>
          <h2 id="facility-form-title" className="drawer__title">
            {editing ? editing.name : '录入新的无障碍设施'}
          </h2>
          <p className="drawer__sub">
            <Icon name="info" size={13} />
            请核对设施位置和通行属性，保存后将同步到校园地图
          </p>
        </div>

        <div className="drawer__body">
          {editing && <details className="discovery-visual"><summary>查看与下载设施二维码</summary><FacilityQr facility={editing} /></details>}
          <div className="form-grid">
            <div className="field">
              <label className="field__label" htmlFor="f-id">
                设施编号 <span className="req">*</span>
              </label>
              <input
                id="f-id"
                className="input"
                value={form.id}
                readOnly placeholder="保存后自动分配"
                aria-invalid={Boolean(errors.id)} aria-describedby={errors.id ? 'error-id' : undefined}
                onChange={(event) => setForm({ ...form, id: event.target.value.toUpperCase() })}
              />
              {errors.id && <p className="field__error" id="error-id">{errors.id}</p>}
            </div>
            <div className="field">
              <label className="field__label" htmlFor="f-category">
                设施类别
              </label>
              <select
                id="f-category"
                className="select"
                value={form.category}
                onChange={(event) =>
                  setForm({ ...form, category: event.target.value as Category })
                }
              >
                {CATEGORIES.map((category) => (
                  <option key={category.key} value={category.key}>
                    {category.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <label className="field__label" htmlFor="f-name">
              设施名称 <span className="req">*</span>
            </label>
            <input
              id="f-name"
              className="input"
              value={form.name}
              aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? 'error-name' : undefined}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
            {errors.name && <p className="field__error" id="error-name">{errors.name}</p>}
          </div>

          <div className="form-grid">
            <div className="field">
              <label className="field__label" htmlFor="f-building">
                所在建筑
              </label>
              <select
                id="f-building"
                className="select"
                value={form.building}
                onChange={(event) => setForm({ ...form, building: event.target.value })}
              >
                {BUILDINGS.map((building) => (
                  <option key={building.id} value={building.name}>
                    {building.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label className="field__label" htmlFor="f-floor">
                楼层与位置 <span className="req">*</span>
              </label>
              <input
                id="f-floor"
                className="input"
                value={form.floor}
                aria-invalid={Boolean(errors.floor)} aria-describedby={errors.floor ? 'error-floor' : undefined}
                onChange={(event) => setForm({ ...form, floor: event.target.value })}
              />
              {errors.floor && <p className="field__error" id="error-floor">{errors.floor}</p>}
            </div>
          </div>

          <section className="admin-coordinate-panel">
            <div className="panel-head">
              <span className="panel-title">
                <Icon name="pin" size={14} />
                显式坐标
              </span>
              <span className="t-muted" style={{ fontSize: 'var(--fs-11)' }}>
                点击预览区域也可选点
              </span>
            </div>
            <div className="form-grid">
              <div className="field">
                <label className="field__label" htmlFor="f-x">
                  x 坐标 <span className="req">*</span>
                </label>
                <input
                  id="f-x"
                  className="input"
                  inputMode="numeric"
                  value={form.x}
                  aria-invalid={Boolean(errors.x)} aria-describedby={errors.x ? 'error-x' : undefined}
                  onChange={(event) => setForm({ ...form, x: event.target.value })}
                />
                {errors.x && <p className="field__error" id="error-x">{errors.x}</p>}
              </div>
              <div className="field">
                <label className="field__label" htmlFor="f-y">
                  y 坐标 <span className="req">*</span>
                </label>
                <input
                  id="f-y"
                  className="input"
                  inputMode="numeric"
                  value={form.y}
                  aria-invalid={Boolean(errors.y)} aria-describedby={errors.y ? 'error-y' : undefined}
                  onChange={(event) => setForm({ ...form, y: event.target.value })}
                />
                {errors.y && <p className="field__error" id="error-y">{errors.y}</p>}
              </div>
            </div>
            <div
              className="admin-coordinate-preview"
              onPointerDown={updateCoordinate}
              role="button"
              tabIndex={0}
              aria-label="点击地图预览选择设施坐标"
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return
                event.preventDefault()
                toast('请使用鼠标或触控在预览区域点击选点，或直接输入坐标')
              }}
            >
              {BUILDINGS.map((building) => (
                <span
                  key={building.id}
                  className="admin-coordinate-preview__building"
                  style={{
                    left: `${(building.x / CAMPUS_VIEWBOX.width) * 100}%`,
                    top: `${(building.y / CAMPUS_VIEWBOX.height) * 100}%`,
                    width: `${(building.w / CAMPUS_VIEWBOX.width) * 100}%`,
                    height: `${(building.h / CAMPUS_VIEWBOX.height) * 100}%`,
                  }}
                />
              ))}
              {pointVisible && (
                <span
                  className="admin-coordinate-preview__pin"
                  style={{
                    left: `${(xValue / CAMPUS_VIEWBOX.width) * 100}%`,
                    top: `${(yValue / CAMPUS_VIEWBOX.height) * 100}%`,
                  }}
                />
              )}
            </div>
          </section>

          <div className="form-grid">
            <div className="field">
              <label className="field__label" htmlFor="f-status">
                运行状态
              </label>
              <select
                id="f-status"
                className="select"
                value={form.status}
                onChange={(event) =>
                  setForm({ ...form, status: event.target.value as FacilityStatus })
                }
              >
                {(Object.keys(STATUS_META) as FacilityStatus[]).map((key) => (
                  <option key={key} value={key}>
                    {STATUS_META[key].label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label className="field__label" htmlFor="f-hours">
                开放时间 <span className="req">*</span>
              </label>
              <input
                id="f-hours"
                className="input"
                value={form.hours}
                aria-invalid={Boolean(errors.hours)} aria-describedby={errors.hours ? 'error-hours' : undefined}
                onChange={(event) => setForm({ ...form, hours: event.target.value })}
              />
              {errors.hours && <p className="field__error" id="error-hours">{errors.hours}</p>}
            </div>
          </div>

          {form.status !== 'open' && (
            <div className="form-grid admin-status-detail">
              <div className="field">
                <label className="field__label" htmlFor="f-status-reason">
                  状态原因 <span className="req">*</span>
                </label>
                <input
                  id="f-status-reason"
                  className="input"
                  value={form.statusReason}
                  aria-invalid={Boolean(errors.statusReason)} aria-describedby={errors.statusReason ? 'error-statusReason' : undefined}
                  onChange={(event) => setForm({ ...form, statusReason: event.target.value })}
                />
                {errors.statusReason && <p className="field__error" id="error-statusReason">{errors.statusReason}</p>}
              </div>
              <div className="field">
                <label className="field__label" htmlFor="f-reopen">
                  预计恢复
                </label>
                <input
                  id="f-reopen"
                  className="input"
                  type="datetime-local"
                  value={form.expectedReopenAt}
                  onChange={(event) => setForm({ ...form, expectedReopenAt: event.target.value })}
                />
              </div>
            </div>
          )}

          <div className="field">
            <label className="field__label" htmlFor="f-features">
              设施亮点（用顿号分隔，最多 6 项）
            </label>
            <input
              id="f-features"
              className="input"
              value={form.features}
              onChange={(event) => setForm({ ...form, features: event.target.value })}
            />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="f-desc">
              使用说明 <span className="req">*</span>
            </label>
            <textarea
              id="f-desc"
              className="textarea"
              value={form.description}
              aria-invalid={Boolean(errors.description)} aria-describedby={errors.description ? 'error-description' : undefined}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
            />
            {errors.description && <p className="field__error" id="error-description">{errors.description}</p>}
          </div>
          <div className="field">
            <label className="field__label" htmlFor="f-note">
              特别提示
            </label>
            <textarea
              id="f-note"
              className="textarea admin-textarea--compact"
              value={form.note}
              onChange={(event) => setForm({ ...form, note: event.target.value })}
            />
          </div>

          {editing && (
            <section className="admin-verification-history">
              <h3>信息核验记录</h3>
              {editing.verificationHistory?.length ? (
                [...editing.verificationHistory]
                  .reverse()
                  .slice(0, 3)
                  .map((record) => (
                    <div key={record.id}>
                      <span className={`badge badge--${record.decision === 'confirmed' ? 'ok' : 'warn'}`}>
                        {record.decision === null ? '待核验' : record.decision === 'confirmed' ? '确认' : '驳回'}
                      </span>
                      <p>{record.summary}</p>
                      <small className="t-num">
                        {record.createdAt} · {record.actorName}
                      </small>
                    </div>
                  ))
              ) : (
                <p className="t-muted">尚无审核记录。</p>
              )}
            </section>
          )}
        </div>

        <div className="drawer__foot">
          <button type="button" className="btn btn--primary btn--lg btn--block" onClick={save}>
            <Icon name="save" size={16} />
            {editing ? '保存修改' : '创建设施'}
          </button>
          <button type="button" className="btn btn--lg" onClick={() => setFormOpen(false)}>
            取消
          </button>
        </div>
      </Drawer>

      <Drawer
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        labelledBy="status-form-title"
      >
        <div className="drawer__head">
          <span className="badge badge--warn">运行状态变更</span>
          <h2 id="status-form-title" className="drawer__title">
            {statusTarget?.name}
          </h2>
          <p className="drawer__sub">状态与核验状态相互独立，本次操作不会修改核验结论</p>
        </div>
        <div className="drawer__body">
          <div className="field">
            <span className="field__label">目标状态</span>
            <div className="choice-row" role="radiogroup" aria-label="目标运行状态">
              {(Object.keys(STATUS_META) as FacilityStatus[]).map((status) => (
                <button
                  key={status}
                  type="button"
                  role="radio"
                  aria-checked={statusForm.status === status}
                  className="choice"
                  onClick={() => setStatusForm({ ...statusForm, status })}
                >
                  <span className="choice__mark" />
                  {STATUS_META[status].label}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <label className="field__label" htmlFor="status-reason">
              变更原因 <span className="req">*</span>
            </label>
            <textarea
              id="status-reason"
              className="textarea"
              value={statusForm.reason}
              placeholder="写明设备故障、施工、临时占用等原因"
              onChange={(event) =>
                setStatusForm({ ...statusForm, reason: event.target.value })
              }
            />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="status-reopen">
              预计恢复时间
            </label>
            <input
              id="status-reopen"
              className="input"
              type="datetime-local"
              value={statusForm.expectedReopenAt}
              onChange={(event) =>
                setStatusForm({ ...statusForm, expectedReopenAt: event.target.value })
              }
            />
          </div>
          {statusForm.status !== 'open' && (
            <div className="callout callout--warn">
              <Icon name="bell" size={15} />
              <div>
                <strong>还需要同步发布通行公告</strong>
                <p>本次设施状态会立即同步到用户端；影响路线时请到“通行公告”关联道路边。</p>
              </div>
            </div>
          )}
        </div>
        <div className="drawer__foot">
          <button type="button" className="btn btn--primary btn--lg btn--block" onClick={saveStatus}>
            保存运行状态
          </button>
          <button type="button" className="btn btn--lg" onClick={() => setStatusTarget(null)}>
            取消
          </button>
        </div>
      </Drawer>

      <Drawer
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        labelledBy="archive-title"
      >
        <div className="drawer__head">
          <span className="badge badge--danger">归档确认</span>
          <h2 id="archive-title" className="drawer__title">
            归档「{archiveTarget?.name}」
          </h2>
        </div>
        <div className="drawer__body">
          <div className="callout callout--danger">
            <Icon name="alert" size={15} />
            <div>
              <strong>公开入口将立即隐藏</strong>
              <p>
                该设施从用户端地图和设施清单中移除，但历史反馈、设施名称快照和核验记录保留，
                不会被物理删除。
              </p>
            </div>
          </div>
        </div>
        <div className="drawer__foot">
          <button type="button" className="btn btn--danger btn--lg btn--block" onClick={confirmArchive}>
            确认归档
          </button>
          <button type="button" className="btn btn--lg" onClick={() => setArchiveTarget(null)}>
            取消
          </button>
        </div>
      </Drawer>
    </>
  )
}

function emptyForm(id: string): FacilityForm {
  return {
    id,
    name: '',
    category: 'ramp',
    building: BUILDINGS[0].name,
    floor: '1F',
    x: String(Math.round(CAMPUS_VIEWBOX.width / 2)),
    y: String(Math.round(CAMPUS_VIEWBOX.height / 2)),
    status: 'open',
    statusReason: '',
    expectedReopenAt: '',
    hours: DEFAULT_HOURS,
    description: '',
    note: '',
    features: '',
  }
}
