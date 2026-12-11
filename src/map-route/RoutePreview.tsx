import { useEffect, useState } from 'react'
import { Icon } from '../components/Icon'
import type { NavigationStep } from './elevationProfile'

const KIND_LABEL = { walkway: '步道', stairs: '台阶', elevator: '升降梯' } as const

export function RoutePreview({
  steps,
  activeIndex,
  onSelect,
  onExit,
}: {
  steps: NavigationStep[]
  activeIndex: number | null
  onSelect: (index: number) => void
  onExit: () => void
  }) {
  const [playing, setPlaying] = useState(false)
  const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const active = activeIndex === null ? null : steps[activeIndex]

  useEffect(() => {
    if (!playing || activeIndex === null) return
    if (activeIndex >= steps.length - 1) {
      setPlaying(false)
      return
    }
    const timer = window.setTimeout(() => onSelect(activeIndex + 1), 2600)
    return () => window.clearTimeout(timer)
  }, [playing, activeIndex, steps.length, onSelect])

  if (activeIndex === null) {
    return (
      <button type="button" className="preview-start" onClick={() => onSelect(0)}>
        <Icon name="locate" size={15} />
        开始 3D 分段预览
        <small>逐段查看坡道、台阶与入口</small>
      </button>
    )
  }

  return (
    <section className="route-preview" aria-label="分段路线预览">
      <header className="route-preview__head">
        <div>
          <span className="route-preview__eyebrow">SEGMENT PREVIEW</span>
          <h4>分段导航预览</h4>
        </div>
        <button type="button" className="btn btn--icon btn--ghost" aria-label="退出分段预览" onClick={() => { setPlaying(false); onExit() }}>
          <Icon name="close" size={16} />
        </button>
      </header>

      {active && (
        <div className="route-preview__active">
          <span className="preview-index">{String(active.index + 1).padStart(2, '0')} / {String(steps.length).padStart(2, '0')}</span>
          <strong>{active.name}</strong>
          <p>{active.from} <Icon name="arrowRight" size={12} /> {active.to}</p>
          <ul>
            <li>{active.meters} m</li>
            <li>{KIND_LABEL[active.kind]}</li>
            <li>坡度 {active.slopePercent.toFixed(1)}%</li>
            <li>高差 {active.elevationChange > 0 ? '+' : ''}{active.elevationChange.toFixed(1)} m</li>
          </ul>
        </div>
      )}

      <div className="route-preview__controls">
        <button type="button" className="btn btn--sm" disabled={activeIndex <= 0} onClick={() => { setPlaying(false); onSelect(activeIndex - 1) }}>
          <Icon name="arrowLeft" size={13} /> 上一段
        </button>
        <button
          type="button"
          className="btn btn--sm btn--primary"
          onClick={() => setPlaying((value) => !value)}
          disabled={reduce}
          title={reduce ? '系统已开启减少动态效果' : '自动逐段预览'}
        >
          {playing ? '暂停' : reduce ? '减少动态' : '自动预览'}
        </button>
        <button type="button" className="btn btn--sm" disabled={activeIndex >= steps.length - 1} onClick={() => { setPlaying(false); onSelect(activeIndex + 1) }}>
          下一段 <Icon name="arrowRight" size={13} />
        </button>
      </div>

      <ol className="route-preview__steps">
        {steps.map((step, index) => (
          <li key={step.edgeId}>
            <button
              type="button"
              aria-current={index === activeIndex ? 'step' : undefined}
              onClick={() => { setPlaying(false); onSelect(index) }}
            >
              <span className="preview-step__dot" data-kind={step.kind} />
              <span className="preview-step__text">
                <strong>{step.name}</strong>
                <small>{step.from} → {step.to}</small>
              </span>
              <span className="preview-step__meta">{step.meters} m</span>
            </button>
          </li>
        ))}
      </ol>
      <p className="route-preview__note">演示预览：不是实时 GPS 导航；镜头聚焦用于辅助理解空间关系。</p>
    </section>
  )
}
