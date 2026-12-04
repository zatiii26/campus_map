import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { MapCanvas } from '../components/MapCanvas'
import { FacilityDrawer } from '../components/FacilityDrawer'
import { Icon } from '../components/Icon'
import { EmptyState, SkeletonLine, StatusBadge } from '../components/ui'
import { CATEGORIES, STATUS_META, type Category, type FacilityStatus } from '../data/types'
import { useApp } from '../store/AppStore'

const CAMPUSES = ['云谷校区', '南山校区（规划中）', '老校区（未纳入）']

type SortKey = 'default' | 'feedback' | 'updated'

export function MapPage() {
  const {
    publicFacilities: facilities,
    feedbacks,
    activeAnnouncements,
    booted,
    role,
  } = useApp()
  const [query, setQuery] = useState('')
  const [cats, setCats] = useState<Category[]>([])
  const [status, setStatus] = useState<'all' | FacilityStatus>('all')
  const [sort, setSort] = useState<SortKey>('default')
  const [campus, setCampus] = useState(CAMPUSES[0])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [detailId, setDetailId] = useState<string | null>(null)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    let list = facilities.filter((f) => {
      const matchCat = cats.length === 0 || cats.includes(f.category)
      const matchStatus = status === 'all' || f.status === status
      const matchQuery =
        !q ||
        f.name.toLowerCase().includes(q) ||
        f.building.toLowerCase().includes(q) ||
        f.floor.toLowerCase().includes(q) ||
        f.features.join(' ').toLowerCase().includes(q)
      return matchCat && matchStatus && matchQuery
    })
    if (sort === 'feedback') list = [...list].sort((a, b) => b.feedbackCount - a.feedbackCount)
    if (sort === 'updated') list = [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    return list
  }, [facilities, query, cats, status, sort])

  const counts = useMemo(() => {
    const map: Record<string, number> = {}
    facilities.forEach((f) => {
      map[f.category] = (map[f.category] ?? 0) + 1
    })
    return map
  }, [facilities])

  const openCount = facilities.filter((f) => f.status === 'open').length
  const issueCount = facilities.filter((f) => f.status !== 'open').length
  const detail = facilities.find((f) => f.id === detailId) ?? null

  const toggleCat = (key: Category) => {
    setCats((prev) => (prev.includes(key) ? prev.filter((c) => c !== key) : [...prev, key]))
  }

  return (
    <div className="page page--wide map-page">
      <div className="map-head">
        <div>
          <p className="t-eyebrow">Campus accessibility map</p>
          <h1 className="page__title">校园无障碍设施地图</h1>
          <p className="page__sub">
            一张图看清电梯、坡道、无障碍卫生间与车位的位置、开放状态和使用注意事项。
          </p>
        </div>
        <div className="map-head__stats">
          <div className="mini-stat">
            <span className="mini-stat__v t-num">{facilities.length}</span>
            <span className="mini-stat__k">设施点位</span>
          </div>
          <div className="mini-stat">
            <span className="mini-stat__v t-num">{openCount}</span>
            <span className="mini-stat__k">正常开放</span>
          </div>
          <div className="mini-stat">
            <span className="mini-stat__v t-num" style={{ color: 'var(--warn)' }}>
              {issueCount}
            </span>
            <span className="mini-stat__k">需留意</span>
          </div>
          <div className="map-head__actions">
            <Link to="/feedback" className="btn btn--primary">
              <Icon name="message" size={15} />
              反馈问题
            </Link>
            {role === 'admin' && (
              <Link to="/admin/facilities" className="btn btn--outline">
                <Icon name="edit" size={15} />
                设施管理
              </Link>
            )}
          </div>
        </div>
      </div>

      {activeAnnouncements.map((announcement) => (
        <div className="notice" key={announcement.id}>
          <span className="notice__icon">
            <Icon name="bell" size={15} />
          </span>
          <span className="notice__text">
            <strong>{announcement.title}</strong> {announcement.content}{' '}
            {announcement.detourInfo && `绕行建议：${announcement.detourInfo}`}
          </span>
          {announcement.affectedFacilityIds[0] && (
            <Link
              to={`/feedback?facility=${announcement.affectedFacilityIds[0]}`}
              className="notice__link"
            >
              反馈影响
              <Icon name="chevronRight" size={13} />
            </Link>
          )}
        </div>
      ))}

      {!booted ? (
        <div className="workspace">
          <div className="card skeleton-panel" />
          <div className="card card--pad stack" style={{ gap: 14 }}>
            <SkeletonLine width="68%" height={14} />
            <SkeletonLine width="100%" height={34} />
            <SkeletonLine width="100%" height={64} />
            <SkeletonLine width="100%" height={64} />
            <SkeletonLine width="100%" height={64} />
            <SkeletonLine width="100%" height={64} />
          </div>
        </div>
      ) : (
        <div className="workspace">
          <div className="workspace__main">
            <MapCanvas
              facilities={filtered}
              activeId={activeId}
              onSelect={setActiveId}
              onOpenDetail={setDetailId}
              campus={campus}
              campuses={CAMPUSES}
              onCampusChange={setCampus}
            />
          </div>

          <aside className="workspace__aside">
            <div className="sidebar">
              <div className="sidebar__head">
                <div className="search">
                  <Icon name="search" size={15} />
                  <input
                    className="input"
                    type="search"
                    placeholder="搜索设施、楼栋或特征"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    aria-label="搜索设施"
                  />
                </div>

                <div className="sidebar__filters" role="group" aria-label="按类别筛选">
                  <button
                    type="button"
                    className="chip"
                    aria-pressed={cats.length === 0}
                    onClick={() => setCats([])}
                  >
                    全部
                    <span className="chip__count">{facilities.length}</span>
                  </button>
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat.key}
                      type="button"
                      className="chip"
                      data-cat={cat.key}
                      aria-pressed={cats.includes(cat.key)}
                      onClick={() => toggleCat(cat.key)}
                    >
                      <Icon name={cat.icon} size={14} strokeWidth={1.9} />
                      {cat.short}
                      <span className="chip__count">{counts[cat.key] ?? 0}</span>
                    </button>
                  ))}
                </div>

                <div className="sidebar__count">
                  <span>
                    共 <strong className="t-num">{filtered.length}</strong> 个设施
                  </span>
                  <select
                    className="select sort-select"
                    value={sort}
                    onChange={(event) => setSort(event.target.value as SortKey)}
                    aria-label="排序方式"
                  >
                    <option value="default">默认排序</option>
                    <option value="feedback">反馈最多</option>
                    <option value="updated">最近更新</option>
                  </select>
                </div>

                <div className="choice-row" role="radiogroup" aria-label="按开放状态筛选">
                  {(
                    [
                      ['all', '全部状态'],
                      ['open', '正常开放'],
                      ['maintenance', '维护中'],
                      ['closed', '暂停使用'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      role="radio"
                      aria-checked={status === key}
                      className="choice choice--sm"
                      onClick={() => setStatus(key)}
                    >
                      <span className="choice__mark" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="sidebar__list">
                {filtered.length === 0 ? (
                  <EmptyState
                    icon="search"
                    title="没有匹配的设施"
                    desc="试试更换类别、清除搜索关键词，或查看全部点位。"
                    action={
                      <button
                        type="button"
                        className="btn btn--sm"
                        onClick={() => {
                          setQuery('')
                          setCats([])
                          setStatus('all')
                        }}
                      >
                        清除筛选条件
                      </button>
                    }
                  />
                ) : (
                  filtered.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className="fac-item"
                      data-cat={f.category}
                      data-active={activeId === f.id}
                      onClick={() => {
                        setActiveId(f.id)
                        setDetailId(f.id)
                      }}
                      onMouseEnter={() => setActiveId(f.id)}
                      onFocus={() => setActiveId(f.id)}
                    >
                      <span className="fac-item__icon">
                        <Icon
                          name={CATEGORIES.find((c) => c.key === f.category)!.icon}
                          size={18}
                          strokeWidth={1.8}
                        />
                      </span>
                      <span className="fac-item__main">
                        <span className="fac-item__title truncate">{f.name}</span>
                        <span className="fac-item__meta">
                          {f.building}
                          <span className="dot" />
                          {f.floor}
                        </span>
                      </span>
                      <StatusBadge status={f.status} />
                    </button>
                  ))
                )}
              </div>

              <div className="sidebar__foot">
                <div className="sidebar__foot-row">
                  <span className="t-muted" style={{ fontSize: 'var(--fs-12)' }}>
                    <Icon name="info" size={12} /> {STATUS_META.open.desc}
                  </span>
                  <Link to="/facilities" className="link-arrow">
                    列表视图
                    <Icon name="arrowRight" size={13} />
                  </Link>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      <FacilityDrawer
        facility={detail}
        feedbacks={feedbacks}
        onClose={() => setDetailId(null)}
      />
    </div>
  )
}
