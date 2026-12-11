import { useMemo, useState } from 'react'
import { AreaChart, BarList, Donut, Legend } from '../components/Charts'
import { Icon } from '../components/Icon'
import { CATEGORIES, FEEDBACK_STATUS_META, STATUS_META } from '../data/types'
import { useApp } from '../store/AppStore'

function parseLocal(value?: string) {
  if (!value) return null
  const normalized = value.includes('T') ? value : value.replace(' ', 'T')
  const date = new Date(normalized)
  return Number.isNaN(date.getTime()) ? null : date
}

function dayKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate(),
  ).padStart(2, '0')}`
}

export function AdminStats() {
  const { facilities, publicFacilities, feedbacks, activeAnnouncements, pendingVerificationCount } = useApp()
  const [range, setRange] = useState<7 | 14 | 30>(14)

  const report = useMemo(() => {
    const today = new Date()
    today.setHours(23, 59, 59, 999)
    const days = Array.from({ length: range }, (_, index) => {
      const date = new Date(today)
      date.setDate(date.getDate() - (range - index - 1))
      return { key: dayKey(date), label: `${date.getMonth() + 1}/${date.getDate()}` }
    })
    const start = new Date(today)
    start.setDate(start.getDate() - range + 1)
    start.setHours(0, 0, 0, 0)

    const submitted = new Map<string, number>()
    const resolved = new Map<string, number>()
    const responseHours: number[] = []

    feedbacks.forEach((feedback) => {
      const created = parseLocal(feedback.createdAt)
      if (created && created >= start && created <= today) {
        const key = dayKey(created)
        submitted.set(key, (submitted.get(key) ?? 0) + 1)
      }

      const events = feedback.events ?? []
      const submittedEvent = events.find((event) => event.type === 'submitted')
      const acceptedEvent = events.find((event) => event.type === 'accepted')
      const submittedAt = parseLocal(submittedEvent?.createdAt ?? feedback.createdAt)
      const acceptedAt = parseLocal(acceptedEvent?.createdAt)
      if (submittedAt && acceptedAt && acceptedAt >= submittedAt) {
        responseHours.push((acceptedAt.getTime() - submittedAt.getTime()) / 3_600_000)
      }

      events
        .filter((event) => event.type === 'resolved')
        .forEach((event) => {
          const resolvedAt = parseLocal(event.createdAt)
          if (resolvedAt && resolvedAt >= start && resolvedAt <= today) {
            const key = dayKey(resolvedAt)
            resolved.set(key, (resolved.get(key) ?? 0) + 1)
          }
        })
    })

    const submittedSeries = days.map((day) => submitted.get(day.key) ?? 0)
    const resolvedSeries = days.map((day) => resolved.get(day.key) ?? 0)
    const totalSubmitted = submittedSeries.reduce((sum, value) => sum + value, 0)
    const totalResolved = resolvedSeries.reduce((sum, value) => sum + value, 0)
    const averageResponse = responseHours.length
      ? responseHours.reduce((sum, value) => sum + value, 0) / responseHours.length
      : null

    return {
      days,
      submittedSeries,
      resolvedSeries,
      totalSubmitted,
      totalResolved,
      averageResponse,
    }
  }, [feedbacks, range])

  const catData = CATEGORIES.map((category) => ({
    label: category.short,
    value: feedbacks.filter((item) => {
      const facility = facilities.find((entry) => entry.id === item.facilityId)
      return facility?.category === category.key
    }).length,
    color: `var(--cat-${category.key})`,
  }))

  const buildingRank = useMemo(() => {
    const counts = new Map<string, number>()
    feedbacks.forEach((item) => {
      const facility = facilities.find((entry) => entry.id === item.facilityId)
      const building = facility?.archivedAt ? item.facilitySnapshot?.building ?? facility.building : facility?.building ?? item.facilitySnapshot?.building
      if (!building) return
      counts.set(building, (counts.get(building) ?? 0) + 1)
    })
    return [...counts.entries()]
      .sort((left, right) => right[1] - left[1])
      .slice(0, 6)
      .map(([label, value]) => ({ label, value }))
  }, [facilities, feedbacks])

  const statusData = (['pending', 'processing', 'resolved'] as const).map((status) => ({
    label: FEEDBACK_STATUS_META[status].label,
    value: feedbacks.filter((item) => item.status === status).length,
    color:
      status === 'pending'
        ? 'var(--warn)'
        : status === 'processing'
          ? 'var(--info)'
          : 'var(--ok)',
  }))

  const verifiedCount = publicFacilities.filter(
    (facility) => facility.verificationStatus === 'verified',
  ).length
  const pendingVerification = publicFacilities.filter(
    (facility) => facility.verificationStatus === 'pending',
  ).length
  const staleCount = publicFacilities.filter(
    (facility) => facility.verificationStatus === 'stale',
  ).length
  const completeCount = publicFacilities.filter(
    (facility) =>
      facility.name.trim().length > 0 && facility.features.length >= 1 &&
      facility.description.trim().length > 0 &&
      facility.hours.trim().length > 0 &&
      Number.isFinite(facility.x) &&
      Number.isFinite(facility.y),
  ).length
  const closedFeedbackCount = feedbacks.filter((item) => item.status === 'resolved').length

  return (
    <>
      <div className="toolbar-row">
        <div>
          <h2 className="section-title">反馈与可信度数据</h2>
          <p className="t-muted" style={{ fontSize: 'var(--fs-13)' }}>
            区间仅影响提交、解决和趋势。首次响应按全部受理记录计算，其余数据为当前快照。
          </p>
        </div>
        <span className="spacer" />
        <div className="segmented" role="group" aria-label="选择统计区间">
          {([7, 14, 30] as const).map((value) => (
            <button
              key={value}
              type="button"
              className="segmented__item"
              data-active={range === value}
              aria-pressed={range === value}
              onClick={() => setRange(value)}
            >
              近 {value} 天
            </button>
          ))}
        </div>
      </div>

      <div className="stat-grid">
        <div className="stat">
          <span className="stat__label">
            <Icon name="message" size={15} /> 区间提交
          </span>
          <p className="stat__value">
            {report.totalSubmitted}
            <small>条</small>
          </p>
          <p className="stat__foot">
            日均 {(report.totalSubmitted / range).toFixed(1)} 条
          </p>
        </div>
        <div className="stat">
          <span className="stat__label">
            <Icon name="check" size={15} /> 区间解决
          </span>
          <p className="stat__value" style={{ color: 'var(--ok)' }}>
            {report.totalResolved}
            <small>条</small>
          </p>
          <p className="stat__foot">
            按解决事件计，含此前提交的反馈
          </p>
        </div>
        <div className="stat">
          <span className="stat__label">
            <Icon name="clock" size={15} /> 平均首次响应
          </span>
          <p className="stat__value">
            {report.averageResponse === null ? '—' : report.averageResponse.toFixed(1)}
            <small>{report.averageResponse === null ? '' : '小时'}</small>
          </p>
          <p className="stat__foot">
            {report.averageResponse === null ? '暂无足够的受理事件' : '全部记录，按提交与首次受理时间计算'}
          </p>
        </div>
        <div className="stat">
          <span className="stat__label">
            <Icon name="shield" size={15} /> 信息核验覆盖
          </span>
          <p className="stat__value">
            {publicFacilities.length ? Math.round(verifiedCount / publicFacilities.length * 100)+'%' : '—'}
          </p>
          <p className="stat__foot">
            已核验 {verifiedCount} · 待核验设施 {pendingVerification} · 信息待更新 {staleCount}
          </p>
        </div>
      </div>

      <div className="admin-grid">
        <section className="card card--pad admin-span-2">
          <div className="panel-head">
            <h2 className="panel-title">
              <Icon name="chart" size={15} /> 反馈事件趋势
              <span className="panel-title__hint">近 {range} 天</span>
            </h2>
            <div className="chart-legend">
              <span>
                <i style={{ background: 'var(--brand)' }} /> 提交
              </span>
              <span>
                <i style={{ background: 'var(--info)' }} /> 解决
              </span>
            </div>
          </div>
          {!report.totalSubmitted && !report.totalResolved ? <p className="flow-note">所选区间暂无提交或解决事件</p> : <AreaChart
            labels={report.days.map((day) => day.label)}
            series={[
              { label: '提交', color: 'var(--brand)', values: report.submittedSeries },
              { label: '解决', color: 'var(--info)', values: report.resolvedSeries },
            ]}
            height={230}
          />}
          <details className="chart-data"><summary>按日查看数据（条）</summary>
            <table className="table"><thead><tr><th>日期</th><th>提交</th><th>解决</th></tr></thead>
              <tbody>{report.days.map((day,index)=><tr key={day.key}><th scope="row">{day.key}</th><td>{report.submittedSeries[index]}</td><td>{report.resolvedSeries[index]}</td></tr>)}</tbody>
            </table>
          </details>
        </section>

        <section className="card card--pad">
          <div className="panel-head">
            <h2 className="panel-title">
              <Icon name="inbox" size={15} /> 当前处理状态
            </h2>
          </div>
          <div className="donut-wrap">
            <Donut
              segments={statusData}
              centerValue={`${feedbacks.length}`}
              centerLabel="累计反馈"
            />
            <Legend items={statusData} />
          </div>
        </section>

        <section className="card card--pad">
          <div className="panel-head">
            <h2 className="panel-title">
              <Icon name="layers" size={15} /> 按设施类别分布
            </h2>
          </div>
          <BarList items={catData} unit=" 条" />
        </section>

        <section className="card card--pad admin-span-2">
          <div className="panel-head">
            <h2 className="panel-title">
              <Icon name="building" size={15} /> 反馈最多的楼栋
            </h2>
            <span className="t-muted" style={{ fontSize: 'var(--fs-12)' }}>
              已归档设施使用历史快照参与统计
            </span>
          </div>
          <BarList items={buildingRank} unit=" 条" />
        </section>
      </div>

      <div className="card card--pad">
        <div className="panel-head">
          <h2 className="panel-title">
            <Icon name="file" size={15} /> 指标口径与当前值
          </h2>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>指标</th>
                <th>当前值</th>
                <th>计算口径</th>
                <th>数据边界</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="cell-strong">公开设施数</td>
                <td className="t-num">{publicFacilities.length}</td>
                <td>排除已归档设施</td>
                <td>与地图和设施查询一致</td>
              </tr>
              <tr>
                <td className="cell-strong">当前反馈解决率</td>
                <td className="t-num">{feedbacks.length ? Math.round(closedFeedbackCount * 100 / feedbacks.length) + '%' : '暂无数据'}</td>
                <td>当前已解决 {closedFeedbackCount} 条 / 全部 {feedbacks.length} 条</td>
                <td>包含纠错反馈，与趋势时间范围无关</td>
              </tr>
              <tr>
                <td className="cell-strong">待审核纠错</td>
                <td className="t-num">{pendingVerificationCount}</td>
                <td>按待审核请求逐条计数</td>
                <td>同一设施可有多个请求</td>
              </tr>
              <tr>
                <td className="cell-strong">未闭环反馈</td>
                <td className="t-num">
                  {feedbacks.length - closedFeedbackCount}
                </td>
                <td>待处理与处理中记录之和</td>
                <td>事件时间线为准，不单独维护计数</td>
              </tr>
              <tr>
                <td className="cell-strong">设施信息完整率</td>
                <td className="t-num">
                  {publicFacilities.length ? Math.round(completeCount / publicFacilities.length * 100)+'%' : '暂无数据'}
                </td>
                <td>名称、说明、开放时间、有效坐标与至少一项通行属性齐全</td>
                <td>模拟数据仅用于课程演示</td>
              </tr>
              <tr>
                <td className="cell-strong">设施运行状态分布</td>
                <td className="t-num">
                  {(['open', 'maintenance', 'closed'] as const)
                    .map(
                      (status) =>
                        `${STATUS_META[status].label} ${
                          publicFacilities.filter((facility) => facility.status === status).length
                        }`,
                    )
                    .join(' · ')}
                </td>
                <td>按设施当前运行状态统计</td>
                <td>与信息核验状态独立</td>
              </tr>
              <tr>
                <td className="cell-strong">有效公告</td>
                <td className="t-num">{activeAnnouncements.length}</td>
                <td>状态为 active，且当前时间位于公告有效区间</td>
                <td>已到期或手动结束公告不计入</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}
