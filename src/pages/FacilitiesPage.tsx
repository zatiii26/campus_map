import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FacilityDrawer } from '../components/FacilityDrawer'
import { Icon } from '../components/Icon'
import { EmptyState, StatusBadge } from '../components/ui'
import { CATEGORIES, type Category, type FacilityStatus } from '../data/types'
import { useApp } from '../store/AppStore'

const PAGE_SIZE = 9

export function FacilitiesPage() {
  const {
    publicFacilities: facilities,
    feedbacks,
    booted,
    role,
    toast,
  } = useApp()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [cats, setCats] = useState<Category[]>([])
  const [status, setStatus] = useState<'all' | FacilityStatus>('all')
  const [page, setPage] = useState(1)
  const [detailId, setDetailId] = useState<string | null>(null)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return facilities.filter((f) => {
      const matchCat = cats.length === 0 || cats.includes(f.category)
      const matchStatus = status === 'all' || f.status === status
      const matchQuery =
        !q ||
        f.name.toLowerCase().includes(q) ||
        f.building.toLowerCase().includes(q) ||
        f.features.join(' ').toLowerCase().includes(q)
      return matchCat && matchStatus && matchQuery
    })
  }, [facilities, query, cats, status])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = Math.min(page, totalPages)
  const pageItems = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)
  const detail = facilities.find((f) => f.id === detailId) ?? null

  const toggleCat = (key: Category) =>
    setCats((prev) => (prev.includes(key) ? prev.filter((c) => c !== key) : [...prev, key]))

  const exportCsv = () => {
    const header = ['编号', '名称', '类别', '建筑', '楼层', '状态', '开放时间', '最近更新']
    const rows = filtered.map((f) => [
      f.id,
      f.name,
      CATEGORIES.find((c) => c.key === f.category)?.label ?? '',
      f.building,
      f.floor,
      f.status === 'open' ? '正常开放' : f.status === 'maintenance' ? '维护中' : '暂停使用',
      f.hours,
      f.updatedAt,
    ])
    const csv = [header, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\r\n')
    const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `无障碍设施清单-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
    toast(`已导出 ${filtered.length} 条设施记录`, 'ok')
  }

  return (
    <div className="page">
      <div className="page__head">
        <div>
          <p className="t-eyebrow">Facility directory</p>
          <h1 className="page__title">设施清单</h1>
          <p className="page__sub">
            按类别、楼栋和开放状态浏览全校无障碍设施，支持导出清单用于线下走访核对。
          </p>
        </div>
        <div className="page__actions">
          <button type="button" className="btn" onClick={exportCsv}>
            <Icon name="download" size={15} />
            导出 CSV
          </button>
          {role === 'admin' ? (
            <Link to="/admin/facilities" className="btn btn--primary">
              <Icon name="plus" size={15} />
              新增设施
            </Link>
          ) : (
            <Link to="/feedback" className="btn btn--primary">
              <Icon name="message" size={15} />
              反馈问题
            </Link>
          )}
        </div>
      </div>

      <div className="card card--pad filter-bar">
        <div className="search filter-bar__search">
          <Icon name="search" size={15} />
          <input
            className="input"
            type="search"
            placeholder="搜索设施名称、楼栋或特征，如「扶手」「自动门」"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setPage(1)
            }}
            aria-label="搜索设施"
          />
        </div>
        <div className="filter-bar__row">
          <div className="choice-row" role="group" aria-label="按类别筛选">
            <button
              type="button"
              className="choice choice--sm"
              aria-checked={cats.length === 0}
              role="radio"
              onClick={() => {
                setCats([])
                setPage(1)
              }}
            >
              全部类别
            </button>
            {CATEGORIES.map((cat) => (
              <button
                key={cat.key}
                type="button"
                role="radio"
                aria-checked={cats.includes(cat.key)}
                className="choice choice--sm"
                onClick={() => {
                  toggleCat(cat.key)
                  setPage(1)
                }}
              >
                <Icon
                  name={cat.icon}
                  size={14}
                  strokeWidth={1.9}
                  style={{
                    color: `var(--cat-${cat.key})`,
                  }}
                />
                {cat.short}
              </button>
            ))}
          </div>
          <span className="spacer" />
          <div className="filter-bar__tail">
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
                className="segmented__item"
                data-active={status === key}
                aria-pressed={status === key}
                onClick={() => {
                  setStatus(key)
                  setPage(1)
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="list-meta">
        <span>
          共 <strong className="t-num">{filtered.length}</strong> 个设施 · 第 {current} / {totalPages} 页
        </span>
        {(query || cats.length || status !== 'all') && (
          <button
            type="button"
            className="btn btn--sm btn--ghost"
            onClick={() => {
              setQuery('')
              setCats([])
              setStatus('all')
              setPage(1)
            }}
          >
            <Icon name="close" size={13} />
            清除筛选
          </button>
        )}
      </div>

      {!booted ? (
        <div className="facility-grid">
          {Array.from({ length: 6 }).map((_, i) => (
            <div className="card card--pad" key={i}>
              <div className="skeleton" style={{ height: 18, width: '55%' }} />
              <div className="skeleton" style={{ height: 12, marginTop: 12 }} />
              <div className="skeleton" style={{ height: 12, marginTop: 8, width: '80%' }} />
              <div className="skeleton" style={{ height: 60, marginTop: 16 }} />
            </div>
          ))}
        </div>
      ) : pageItems.length === 0 ? (
        <div className="card">
          <EmptyState
            icon="search"
            title="这些条件下没有设施"
            desc="可以放宽筛选条件，或直接通过反馈表单告诉我们你需要的设施。"
            action={
              <Link to="/feedback" className="btn btn--primary btn--sm">
                提交设施需求
              </Link>
            }
          />
        </div>
      ) : (
        <div className="facility-grid">
          {pageItems.map((f) => (
            <article className="fac-card" key={f.id} tabIndex={0} onClick={() => setDetailId(f.id)} onKeyDown={e => { if (e.key === 'Enter') setDetailId(f.id) }}>
              <div className="fac-card__top">
                <span className={`fac-card__icon cat-icon-${f.category}`}>
                  <Icon
                    name={CATEGORIES.find((c) => c.key === f.category)!.icon}
                    size={19}
                    strokeWidth={1.8}
                  />
                </span>
                <span className="fac-card__kind">
                  {CATEGORIES.find((c) => c.key === f.category)!.label}
                </span>
                <span className="spacer" />
                <StatusBadge status={f.status} />
              </div>
              <h3 className="fac-card__title">{f.name}</h3>
              <p className="fac-card__loc">
                <Icon name="pin" size={13} />
                {f.building} · {f.floor}
              </p>
              <div className="fac-card__tags">
                {f.features.slice(0, 3).map((tag) => (
                  <span className="tag" key={tag}>
                    {tag}
                  </span>
                ))}
              </div>
              <div className="fac-card__foot">
                <span className="fac-card__meta">
                  <Icon name="clock" size={12} /> {f.hours}
                </span>
                <span className="fac-card__meta">
                  <Icon name="message" size={12} />
                  {f.feedbackCount}
                </span>
                <button
                  type="button"
                  className="link-arrow"
                  onClick={(event) => {
                    event.stopPropagation()
                    navigate(`/feedback?facility=${f.id}`)
                  }}
                >
                  反馈
                  <Icon name="arrowRight" size={13} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <nav className="pager" aria-label="分页">
          <button
            type="button"
            className="btn btn--sm"
            disabled={current === 1}
            onClick={() => setPage(current - 1)}
          >
            <Icon name="arrowLeft" size={14} />
            上一页
          </button>
          <div className="pager__pages">
            {Array.from({ length: totalPages }).map((_, i) => (
              <button
                key={i}
                type="button"
                className="pager__num"
                aria-current={current === i + 1 ? 'page' : undefined}
                onClick={() => setPage(i + 1)}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn--sm"
            disabled={current === totalPages}
            onClick={() => setPage(current + 1)}
          >
            下一页
            <Icon name="arrowRight" size={14} />
          </button>
        </nav>
      )}

      <FacilityDrawer facility={detail} feedbacks={feedbacks} onClose={() => setDetailId(null)} />
    </div>
  )
}
