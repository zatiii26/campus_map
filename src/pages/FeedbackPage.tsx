import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { CatTag, FeedbackStatusBadge, StatusBadge } from '../components/ui'
import {
  CATEGORIES,
  FEEDBACK_TYPE_META,
  STATUS_META,
  type FeedbackType,
} from '../data/types'
import { useApp } from '../store/AppStore'

const TYPES: FeedbackType[] = ['damage', 'blocked', 'info', 'suggestion']

const STEPS = [
  { icon: 'send', title: '提交反馈', desc: '填写设施与问题描述，1 分钟内完成' },
  { icon: 'shield', title: '管理员受理', desc: '1 个工作日内确认，同步处理责任部门' },
  { icon: 'eye', title: '现场核查', desc: '后勤或保卫处到场核实并拍照留档' },
  { icon: 'check', title: '处理回访', desc: '处理完成后回复反馈人并更新设施状态' },
]

export function FeedbackPage() {
  const { facilities, feedbacks, addFeedback, toast } = useApp()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const preset = params.get('facility') ?? ''
  const presetInvalid = Boolean(preset) && !facilities.some((facility) => facility.id === preset)
  const presetArchived = preset && facilities.find((facility) => facility.id === preset)?.archivedAt

  const [form, setForm] = useState({
    facilityId: facilities.some((f) => f.id === preset) ? preset : '',
    type: 'damage' as FeedbackType,
    title: '',
    content: '',
    contact: '',
    agree: false,
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)

  const selected = facilities.find((f) => f.id === form.facilityId)
  const resolved = useMemo(
    () => feedbacks.filter((f) => f.status === 'resolved').slice(0, 3),
    [feedbacks],
  )

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    setErrors((prev) => ({ ...prev, [key]: '' }))
  }

  const validate = () => {
    const next: Record<string, string> = {}
    if (!form.facilityId) next.facilityId = '请选择要反馈的设施'
    if (!form.title.trim()) next.title = '请填写反馈标题'
    else if (form.title.trim().length < 6) next.title = '标题至少 6 个字，便于管理员快速定位'
    else if (form.title.length > 40) next.title = '标题请控制在 40 字以内'
    if (!form.content.trim()) next.content = '请描述具体问题'
    else if (form.content.trim().length < 15) next.content = '描述至少 15 个字，写清时间、位置和现象'
    if (form.contact && !/^([\w.+-]+@[\w-]+\.[\w.]+|1\d{10})$/.test(form.contact.trim())) {
      next.contact = '请填写有效的邮箱或 11 位手机号'
    }
    if (!form.agree) next.agree = '请勾选真实性承诺后再提交'
    return next
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    const next = validate()
    setErrors(next)
    if (Object.keys(next).length) {
      const firstKey = Object.keys(next)[0]
      document.getElementById(`field-${firstKey}`)?.focus()
      toast('请先补全必填信息', 'err')
      return
    }
    setSubmitting(true)
    window.setTimeout(() => {
      try {
        const created = addFeedback({
          facilityId: form.facilityId,
          type: form.type,
          title: form.title.trim(),
          content: form.content.trim(),
          contact: form.contact.trim(),
        })
        setSubmitting(false)
        toast(`反馈已提交，单号 ${created.id}`)
        navigate('/my-feedback')
      } catch (error) {
        setSubmitting(false)
        toast(error instanceof Error ? error.message : '反馈提交失败，请重试', 'err')
      }
    }, 480)
  }

  return (
    <div className="page">
      <div className="page__head">
        <div>
          <p className="t-eyebrow">Feedback</p>
          <h1 className="page__title">提交问题反馈</h1>
          <p className="page__sub">
            设施损坏、通道被占用、信息有误或改进建议都可以在这里提交。管理员会在 1 个工作日内受理。
          </p>
        </div>
        <div className="page__actions">
          <Link to="/my-feedback" className="btn">
            <Icon name="inbox" size={15} />
            我的反馈
          </Link>
        </div>
      </div>

      {(presetInvalid || presetArchived) && (
        <div className="callout callout--warn" role="alert" style={{ marginBottom: 'var(--sp-4)' }}>
          <Icon name="alert" size={15} />
          <div>
            <strong>二维码设施参数不可用</strong>
            <p>
              {presetArchived
                ? '该设施已归档，不能作为新的反馈目标。请在下方选择仍公开的设施。'
                : '二维码中的设施 ID 不存在。请在下方选择设施，或直接提交普通反馈。'}
            </p>
          </div>
        </div>
      )}

      <div className="feedback-layout">
        <form className="card card--pad form-card" onSubmit={submit} noValidate>
          <div className="form-section">
            <div className="form-section__head">
              <span className="form-step">1</span>
              <div>
                <h2 className="form-section__title">选择设施</h2>
                <p className="form-section__desc">先定位到具体点位，便于管理员安排责任部门</p>
              </div>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="field-facilityId">
                设施
                <span className="req">*</span>
              </label>
              <select
                id="field-facilityId"
                className="select"
                value={form.facilityId}
                aria-invalid={Boolean(errors.facilityId)}
                aria-describedby={errors.facilityId ? 'err-facilityId' : undefined}
                onChange={(event) => set('facilityId', event.target.value)}
              >
                <option value="">请选择设施（共 {facilities.length} 个点位）</option>
                {CATEGORIES.map((cat) => (
                  <optgroup key={cat.key} label={cat.label}>
                    {facilities
                      .filter((f) => f.category === cat.key)
                      .map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name} · {f.building}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
              {errors.facilityId && (
                <p className="field__error" id="err-facilityId">
                  <Icon name="alert" size={12} />
                  {errors.facilityId}
                </p>
              )}
              {selected && (
                <div className="selected-facility">
                  <CatTag category={selected.category} short />
                  <span className="selected-facility__name">{selected.name}</span>
                  <span className="selected-facility__loc">{selected.floor}</span>
                  <span className="spacer" />
                  <StatusBadge status={selected.status} />
                </div>
              )}
            </div>

            <fieldset className="field field--fieldset">
              <legend className="field__label">
                问题类型
                <span className="req">*</span>
              </legend>
              <div className="type-grid" role="radiogroup" aria-label="问题类型">
                {TYPES.map((type) => {
                  const meta = FEEDBACK_TYPE_META[type]
                  const icons: Record<FeedbackType, string> = {
                    damage: 'alert',
                    blocked: 'filter',
                    info: 'info',
                    suggestion: 'sparkle',
                  }
                  return (
                    <button
                      key={type}
                      type="button"
                      role="radio"
                      aria-checked={form.type === type}
                      className="type-card"
                      onClick={() => set('type', type)}
                    >
                      <span className="type-card__icon">
                        <Icon name={icons[type]} size={17} />
                      </span>
                      <span className="type-card__title">{meta.label}</span>
                      <span className="type-card__desc">{meta.desc}</span>
                    </button>
                  )
                })}
              </div>
            </fieldset>
          </div>

          <hr className="rule" />

          <div className="form-section">
            <div className="form-section__head">
              <span className="form-step">2</span>
              <div>
                <h2 className="form-section__title">描述问题</h2>
                <p className="form-section__desc">写清发生时间、具体位置和现象，能更快被处理</p>
              </div>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="field-title">
                标题
                <span className="req">*</span>
              </label>
              <input
                id="field-title"
                className="input"
                placeholder="例如：二教东侧坡道扶手松动"
                value={form.title}
                maxLength={40}
                aria-invalid={Boolean(errors.title)}
                aria-describedby={errors.title ? 'err-title' : undefined}
                onChange={(event) => set('title', event.target.value)}
              />
              {errors.title ? (
                <p className="field__error" id="err-title">
                  <Icon name="alert" size={12} />
                  {errors.title}
                </p>
              ) : (
                <p className="field__hint">
                  6–40 字 <span className="spacer" /> {form.title.length}/40
                </p>
              )}
            </div>

            <div className="field">
              <label className="field__label" htmlFor="field-content">
                详细描述
                <span className="req">*</span>
              </label>
              <textarea
                id="field-content"
                className="textarea"
                placeholder="例如：11 月 23 日上午 10 点，坡道北侧第二段扶手固定螺栓松动，推轮椅经过时会晃动，希望尽快加固。"
                value={form.content}
                maxLength={300}
                aria-invalid={Boolean(errors.content)}
                aria-describedby={errors.content ? 'err-content' : undefined}
                onChange={(event) => set('content', event.target.value)}
              />
              {errors.content ? (
                <p className="field__error" id="err-content">
                  <Icon name="alert" size={12} />
                  {errors.content}
                </p>
              ) : (
                <p className="field__hint">
                  写清时间、位置、现象即可 <span className="spacer" /> {form.content.length}/300
                </p>
              )}
            </div>

            <div className="field">
              <label className="field__label" htmlFor="field-contact">
                联系方式
                <span className="t-muted" style={{ fontWeight: 400 }}>
                  选填
                </span>
              </label>
              <input
                id="field-contact"
                className="input"
                placeholder="邮箱或手机号，处理完成后会通知你"
                value={form.contact}
                aria-invalid={Boolean(errors.contact)}
                onChange={(event) => set('contact', event.target.value)}
              />
              {errors.contact && (
                <p className="field__error">
                  <Icon name="alert" size={12} />
                  {errors.contact}
                </p>
              )}
            </div>

            <div className="field">
              <label className="checkbox" id="field-agree">
                <input
                  type="checkbox"
                  checked={form.agree}
                  aria-invalid={Boolean(errors.agree)}
                  onChange={(event) => set('agree', event.target.checked)}
                />
                我承诺所填内容真实，并同意管理员将处理结果公开在设施页面
              </label>
              {errors.agree && (
                <p className="field__error">
                  <Icon name="alert" size={12} />
                  {errors.agree}
                </p>
              )}
            </div>
          </div>

          <div className="form-actions">
            <button type="submit" className="btn btn--primary btn--lg" disabled={submitting}>
              {submitting ? (
                <>
                  <Icon name="refresh" size={16} style={{ animation: 'spin 1s linear infinite' }} />
                  提交中…
                </>
              ) : (
                <>
                  <Icon name="send" size={16} />
                  提交反馈
                </>
              )}
            </button>
            <Link to="/" className="btn btn--lg btn--ghost">
              返回地图
            </Link>
            <span className="spacer" />
            <span className="form-actions__hint">
              <Icon name="shield" size={13} /> 演示环境，提交的数据仅保存在本地浏览器
            </span>
          </div>
        </form>

        <aside className="feedback-aside">
          <div className="card card--pad">
            <h2 className="panel-title">
              <Icon name="refresh" size={15} />
              处理流程
              <span className="panel-title__hint">平均 2.4 天完成</span>
            </h2>
            <ol className="steps">
              {STEPS.map((step, i) => (
                <li key={step.title} className="steps__item">
                  <span className="steps__dot">
                    <Icon name={step.icon} size={13} />
                  </span>
                  <div>
                    <p className="steps__title">
                      {step.title}
                      <span className="steps__idx t-num">0{i + 1}</span>
                    </p>
                    <p className="steps__desc">{step.desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="card card--pad">
            <h2 className="panel-title">
              <Icon name="star" size={15} />
              最近处理完成
            </h2>
            <ul className="resolved-list">
              {resolved.map((item) => {
                const fac = facilities.find((f) => f.id === item.facilityId)
                return (
                  <li key={item.id}>
                    <div className="resolved-list__top">
                      <span className="resolved-list__title">{item.title}</span>
                      <FeedbackStatusBadge status={item.status} />
                    </div>
                    <p className="resolved-list__meta">
                      {fac ? `${fac.building} · ${fac.name}` : item.facilityId}
                      <span className="dot" />
                      {item.createdAt.slice(0, 10)}
                    </p>
                    {item.replies[0] && (
                      <p className="resolved-list__reply">「{item.replies[0].content}」</p>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>

          <div className="callout callout--info">
            <Icon name="help" size={15} />
            <div>
              <strong>遇到紧急情况怎么办？</strong>
              <p>
                设施故障导致人员被困时，请直接联系就近服务台（图书馆 8001 / 体育馆 8012）或拨打校园紧急电话
                8500 1110。
              </p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}
