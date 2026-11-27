import { useMemo, useState } from 'react'
import { AreaChart, BarList, Donut, Legend } from '../components/Charts'
import { Icon } from '../components/Icon'
import { CATEGORIES, FEEDBACK_STATUS_META } from '../data/types'
import { useApp } from '../store/AppStore'

const SERIES_7 = [2, 4, 3, 6, 5, 8, 6]
const SERIES_14 = [2, 4, 3, 6, 5, 8, 6, 9, 7, 5, 8, 11, 9, 12]
const SERIES_30 = [
  1, 3, 2, 4, 3, 5, 4, 6, 5, 7, 6, 8, 6, 9, 7, 5, 8, 6, 9, 7, 10, 8, 6, 9, 7, 11, 9, 8, 10, 12,
]

export function AdminStats() {
  const { facilities, feedbacks } = useApp()
  const [range, setRange] = useState<7 | 14 | 30>(14)

  const labels = useMemo(() => {
    const out: string[] = []
    const now = new Date('2026-11-27T00:00:00')
    for (let i = range - 1; i >= 0; i -= 1) {
      const d = new Date(now)
      d.setDate(d.getDate() - i)
      out.push(`${d.getMonth() + 1}/${d.getDate()}`)
    }
    return out
  }, [range])

  const submitted =
    range === 7 ? SERIES_7 : range === 14 ? SERIES_14 : SERIES_30
  const resolvedSeries = submitted.map((v, i) => Math.max(0, Math.round(v * 0.62 + ((i * 7) % 3) - 1)))

  const catData = CATEGORIES.map((cat) => ({
    label: cat.short,
    value: feedbacks.filter((item) => {
      const fac = facilities.find((f) => f.id === item.facilityId)
      return fac?.category === cat.key
    }).length,
    color: `var(--cat-${cat.key})`,
  }))

  const buildingRank = useMemo(() => {
    const map = new Map<string, number>()
    feedbacks.forEach((item) => {
      const fac = facilities.find((f) => f.id === item.facilityId)
      if (!fac) return
      map.set(fac.building, (map.get(fac.building) ?? 0) + 1)
    })
    return [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([label, value]) => ({ label, value }))
  }, [feedbacks, facilities])

  const statusData = (['pending', 'processing', 'resolved'] as const).map((key) => ({
    label: FEEDBACK_STATUS_META[key].label,
    value: feedbacks.filter((f) => f.status === key).length,
    color: key === 'pending' ? 'var(--warn)' : key === 'processing' ? 'var(--info)' : 'var(--ok)',
  }))

  const totalSubmitted = submitted.reduce((a, b) => a + b, 0)
  const totalResolved = resolvedSeries.reduce((a, b) => a + b, 0)

  return (
    <>
      <div className="toolbar-row">
        <div>
          <h2 className="section-title">反馈与设施数据</h2>
          <p className="t-muted" style={{ fontSize: 'var(--fs-13)' }}>
            趋势与指标为演示模拟数据，用于说明统计页的图表结构；反馈明细以「反馈处理」列表为准。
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
            <Icon name="message" size={15} /> 区间反馈量
          </span>
          <p className="stat__value">{totalSubmitted}<small>条</small></p>
          <p className="stat__foot">日均 {(totalSubmitted / range).toFixed(1)} 条 · 环比 +18%</p>
        </div>
        <div className="stat">
          <span className="stat__label">
            <Icon name="check" size={15} /> 区间解决量
          </span>
          <p className="stat__value" style={{ color: 'var(--ok)' }}>
            {totalResolved}
            <small>条</small>
          </p>
          <p className="stat__foot">解决率 {Math.round((totalResolved / Math.max(1, totalSubmitted)) * 100)}%</p>
        </div>
        <div className="stat">
          <span className="stat__label">
            <Icon name="clock" size={15} /> 平均首次响应
          </span>
          <p className="stat__value">
            6.2<small>小时</small>
          </p>
          <p className="stat__foot">目标 8 小时内 · 达标率 92%</p>
        </div>
        <div className="stat">
          <span className="stat__label">
            <Icon name="star" size={15} /> 回访满意度
          </span>
          <p className="stat__value">
            4.4<small>/ 5.0</small>
          </p>
          <p className="stat__foot">共 23 次回访 · 96% 表示问题已解决</p>
        </div>
      </div>

      <div className="admin-grid">
        <section className="card card--pad admin-span-2">
          <div className="panel-head">
            <h2 className="panel-title">
              <Icon name="chart" size={15} /> 反馈趋势
              <span className="panel-title__hint">近 {range} 天</span>
            </h2>
            <div className="chart-legend">
              <span>
                <i style={{ background: 'var(--brand)' }} /> 提交
              </span>
              <span>
                <i style={{ background: 'var(--warn)' }} /> 解决
              </span>
            </div>
          </div>
          <AreaChart
            labels={labels}
            series={[
              { label: '提交', color: 'var(--brand)', values: submitted },
              { label: '解决', color: 'var(--warn)', values: resolvedSeries },
            ]}
            height={230}
          />
        </section>

        <section className="card card--pad">
          <div className="panel-head">
            <h2 className="panel-title">
              <Icon name="inbox" size={15} /> 处理状态分布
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
              <Icon name="layers" size={15} /> 按类别分布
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
              排名靠前的楼栋建议优先安排巡查
            </span>
          </div>
          <BarList items={buildingRank} unit=" 条" />
        </section>
      </div>

      <div className="card card--pad">
        <div className="panel-head">
          <h2 className="panel-title">
            <Icon name="file" size={15} /> 关键指标说明
          </h2>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>指标</th>
                <th>当前值</th>
                <th>目标</th>
                <th>说明</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="cell-strong">设施信息完整率</td>
                <td className="t-num">96%</td>
                <td className="t-num">≥ 95%</td>
                <td>每条设施至少包含 3 项亮点与 1 条使用说明</td>
              </tr>
              <tr>
                <td className="cell-strong">反馈首次响应时长</td>
                <td className="t-num">6.2 小时</td>
                <td className="t-num">≤ 8 小时</td>
                <td>从用户提交到管理员首次回复的时间</td>
              </tr>
              <tr>
                <td className="cell-strong">问题闭环率</td>
                <td className="t-num">
                  {Math.round(
                    (feedbacks.filter((f) => f.status === 'resolved').length /
                      Math.max(1, feedbacks.length)) *
                      100,
                  )}
                  %
                </td>
                <td className="t-num">≥ 85%</td>
                <td>已解决反馈占全部反馈的比例</td>
              </tr>
              <tr>
                <td className="cell-strong">设施平均评分</td>
                <td className="t-num">
                  {(
                    facilities.reduce((acc, f) => acc + f.rating, 0) /
                    Math.max(1, facilities.length)
                  ).toFixed(1)}{' '}
                  / 5.0
                </td>
                <td className="t-num">≥ 4.5</td>
                <td>来自使用者的评分累计（演示数据）</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}
