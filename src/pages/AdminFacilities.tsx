import { useMemo, useState } from 'react'
import { Drawer } from '../components/Drawer'
import { FacilityQr } from '../components/FacilityQr'
import { Icon } from '../components/Icon'
import { CatTag, EmptyState, StatusBadge } from '../components/ui'
import { BUILDINGS } from '../data/campus'
import {
  CATEGORIES,
  STATUS_META,
  type Category,
  type Facility,
  type FacilityStatus,
} from '../data/types'
import { nextId, useApp } from '../store/AppStore'

const EMPTY_FORM = {
  name: '',
  category: 'ramp' as Category,
  building: BUILDINGS[0].name,
  floor: '1F',
  status: 'open' as FacilityStatus,
  hours: '周一至周五 07:00–22:00',
  description: '',
  note: '',
  features: '',
}

export function AdminFacilities() {
  const { facilities, feedbacks, addFacility, updateFacility, removeFacility, setFacilityStatus, toast } =
    useApp()
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | FacilityStatus>('all')
  const [editing, setEditing] = useState<Facility | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [confirmId, setConfirmId] = useState<string | null>(null)

  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    return facilities.filter((f) => {
      const okQuery =
        !q || f.name.toLowerCase().includes(q) || f.building.toLowerCase().includes(q)
      const okStatus = statusFilter === 'all' || f.status === statusFilter
      return okQuery && okStatus
    })
  }, [facilities, query, statusFilter])

  const openCreate = () => {
    setEditing(null)
    setForm(EMPTY_FORM)
    setErrors({})
    setFormOpen(true)
  }

  const openEdit = (facility: Facility) => {
    setEditing(facility)
    setForm({
      name: facility.name,
      category: facility.category,
      building: facility.building,
      floor: facility.floor,
      status: facility.status,
      hours: facility.hours,
      description: facility.description,
      note: facility.note,
      features: facility.features.join('、'),
    })
    setErrors({})
    setFormOpen(true)
  }

  const save = () => {
    const next: Record<string, string> = {}
    if (!form.name.trim()) next.name = '请填写设施名称'
    if (form.name.trim().length > 24) next.name = '名称请控制在 24 字以内'
    if (!form.floor.trim()) next.floor = '请填写楼层与位置'
    if (!form.hours.trim()) next.hours = '请填写开放时间'
    if (!form.description.trim()) next.description = '请补充设施说明'
    setErrors(next)
    if (Object.keys(next).length) {
      toast('请补全设施信息', 'err')
      return
    }

    const features = form.features
      .split(/[、,，;；]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6)

    if (editing) {
      updateFacility(editing.id, {
        ...form,
        name: form.name.trim(),
        features: features.length ? features : editing.features,
      })
      toast('设施信息已更新')
    } else {
      const building = BUILDINGS.find((b) => b.name === form.building) ?? BUILDINGS[0]
      addFacility({
        id: nextId('F-', facilities),
        name: form.name.trim(),
        category: form.category,
        building: form.building,
        floor: form.floor,
        status: form.status,
        hours: form.hours,
        description: form.description,
        note: form.note || '暂无特别说明。',
        features: features.length ? features : ['待管理员补充'],
        x: building.x + building.w / 2,
        y: building.y + building.h + 16,
        updatedAt: new Date().toISOString().slice(0, 10),
        views: 0,
        rating: 0,
        feedbackCount: 0,
      })
      toast('设施已新增，已同步到地图与清单')
    }
    setFormOpen(false)
  }

  return (
    <>
      <div className="toolbar-row">
        <div className="search" style={{ maxWidth: 320, flex: 1 }}>
          <Icon name="search" size={15} />
          <input
            className="input"
            type="search"
            placeholder="搜索设施名称或楼栋"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="搜索设施"
          />
        </div>
        <div className="segmented" role="group" aria-label="按状态筛选">
          {(
            [
              ['all', '全部'],
              ['open', '开放'],
              ['maintenance', '维护'],
              ['closed', '停用'],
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
            <span className="panel-title__hint">共 {list.length} 个点位</span>
          </h2>
          <span className="t-muted" style={{ fontSize: 'var(--fs-12)' }}>
            状态变更会实时同步到用户端地图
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
            <table className="table">
              <thead>
                <tr>
                  <th>设施</th>
                  <th>位置</th>
                  <th>类别</th>
                  <th>状态</th>
                  <th>反馈</th>
                  <th>最近更新</th>
                  <th style={{ textAlign: 'right' }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {list.map((f) => {
                  const related = feedbacks.filter((fb) => fb.facilityId === f.id).length
                  return (
                    <tr key={f.id}>
                      <td>
                        <div className="cell-strong">{f.name}</div>
                        <div className="table__sub t-num">{f.id}</div>
                      </td>
                      <td>
                        <div>{f.building}</div>
                        <div className="table__sub">{f.floor}</div>
                      </td>
                      <td>
                        <CatTag category={f.category} short />
                      </td>
                      <td>
                        <select
                          className="select select--inline"
                          value={f.status}
                          aria-label={`修改 ${f.name} 的状态`}
                          onChange={(event) => {
                            setFacilityStatus(f.id, event.target.value as FacilityStatus)
                            toast(`${f.name} 状态已更新为「${STATUS_META[event.target.value as FacilityStatus].label}」`)
                          }}
                        >
                          {(Object.keys(STATUS_META) as FacilityStatus[]).map((key) => (
                            <option key={key} value={key}>
                              {STATUS_META[key].label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <span className="t-num">{related}</span>
                        <span className="table__sub"> 条</span>
                      </td>
                      <td className="t-num">{f.updatedAt}</td>
                      <td>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn btn--sm btn--ghost"
                            onClick={() => openEdit(f)}
                          >
                            <Icon name="edit" size={14} />
                            编辑
                          </button>
                          <button
                            type="button"
                            className={`btn btn--sm ${confirmId === f.id ? 'btn--danger' : 'btn--ghost'}`}
                            onClick={() => {
                              if (confirmId === f.id) {
                                removeFacility(f.id)
                                setConfirmId(null)
                                toast(`${f.name} 已删除`)
                              } else {
                                setConfirmId(f.id)
                                window.setTimeout(() => setConfirmId((v) => (v === f.id ? null : v)), 3200)
                              }
                            }}
                          >
                            <Icon name="trash" size={14} />
                            {confirmId === f.id ? '确认删除' : '删除'}
                          </button>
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
              aria-label="关闭"
            >
              <Icon name="close" size={16} />
            </button>
          </div>
          <h2 id="facility-form-title" className="drawer__title">
            {editing ? editing.name : '录入新的无障碍设施'}
          </h2>
          <p className="drawer__sub">
            <Icon name="info" size={13} />
            保存后会同步显示在用户端地图与设施清单
          </p>
        </div>

        <div className="drawer__body">
          {editing && <FacilityQr facility={editing} />}
          <div className="form-grid">
            <div className="field">
              <label className="field__label" htmlFor="f-name">
                设施名称 <span className="req">*</span>
              </label>
              <input
                id="f-name"
                className="input"
                value={form.name}
                placeholder="例如：图书馆 2 号无障碍卫生间"
                aria-invalid={Boolean(errors.name)}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
              {errors.name && (
                <p className="field__error">
                  <Icon name="alert" size={12} />
                  {errors.name}
                </p>
              )}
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
                {CATEGORIES.map((cat) => (
                  <option key={cat.key} value={cat.key}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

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
                {BUILDINGS.map((b) => (
                  <option key={b.id} value={b.name}>
                    {b.name}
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
                placeholder="例如：2F · 东侧电梯厅旁"
                aria-invalid={Boolean(errors.floor)}
                onChange={(event) => setForm({ ...form, floor: event.target.value })}
              />
              {errors.floor && (
                <p className="field__error">
                  <Icon name="alert" size={12} />
                  {errors.floor}
                </p>
              )}
            </div>

            <div className="field">
              <label className="field__label" htmlFor="f-status">
                当前状态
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
                aria-invalid={Boolean(errors.hours)}
                onChange={(event) => setForm({ ...form, hours: event.target.value })}
              />
              {errors.hours && (
                <p className="field__error">
                  <Icon name="alert" size={12} />
                  {errors.hours}
                </p>
              )}
            </div>
          </div>

          <div className="field">
            <label className="field__label" htmlFor="f-features">
              设施亮点（用顿号分隔，最多 6 项）
            </label>
            <input
              id="f-features"
              className="input"
              value={form.features}
              placeholder="坡度 1:12、双侧扶手、防滑面层"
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
              placeholder="描述该设施的通行路径、适用人群与注意事项"
              aria-invalid={Boolean(errors.description)}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
            />
            {errors.description && (
              <p className="field__error">
                <Icon name="alert" size={12} />
                {errors.description}
              </p>
            )}
          </div>

          <div className="field">
            <label className="field__label" htmlFor="f-note">
              特别提示
            </label>
            <textarea
              id="f-note"
              className="textarea"
              style={{ minHeight: 78 }}
              value={form.note}
              placeholder="例如：雨天坡道湿滑，建议从东侧连廊绕行"
              onChange={(event) => setForm({ ...form, note: event.target.value })}
            />
          </div>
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
    </>
  )
}
