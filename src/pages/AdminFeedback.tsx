import { useMemo, useState } from 'react'
import { Drawer } from '../components/Drawer'
import { Icon } from '../components/Icon'
import {
  CatTag,
  EmptyState,
  FeedbackStatusBadge,
  FeedbackTypeBadge,
  StatusBadge,
} from '../components/ui'
import {
  FEEDBACK_STATUS_META,
  STATUS_META,
  type Feedback,
  type FeedbackEventType,
  type FeedbackStatus,
  type VerificationDecision,
} from '../data/types'
import { useApp } from '../store/AppStore'

const TABS: Array<{ key: 'all' | FeedbackStatus; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'pending', label: '待受理' },
  { key: 'processing', label: '处理中' },
  { key: 'resolved', label: '已解决' },
]

type OperationKind = 'accept' | 'reply' | 'resolve' | 'reopen' | 'review'

const OPERATION_META: Record<
  OperationKind,
  { title: string; label: string; placeholder: string; minLength: number }
> = {
  accept: {
    title: '受理反馈',
    label: '受理说明',
    placeholder: '说明分派部门、核查安排或预计完成时间',
    minLength: 4,
  },
  reply: {
    title: '回复反馈',
    label: '回复内容',
    placeholder: '写明处理措施、替代路线或预计恢复时间',
    minLength: 4,
  },
  resolve: {
    title: '解决反馈',
    label: '处理结论',
    placeholder: '必须填写可核对的处理结论，例如“扶手已加固并现场复查”',
    minLength: 4,
  },
  reopen: {
    title: '重新打开反馈',
    label: '重开原因',
    placeholder: '说明复核未通过、问题复现或需要补充处理的事项',
    minLength: 4,
  },
  review: {
    title: '审核设施信息',
    label: '审核结论',
    placeholder: '写明确认或驳回依据，以及最终核验结论',
    minLength: 4,
  },
}

const EVENT_META: Record<FeedbackEventType, string> = {
  submitted: '提交反馈',
  accepted: '受理反馈',
  replied: '管理员回复',
  resolved: '解决反馈',
  reopened: '重新打开',
  verification_requested: '提交信息纠错',
  verification_confirmed: '核验已确认',
  verification_rejected: '核验已驳回',
}

export function AdminFeedback() {
  const {
    feedbacks,
    facilities,
    acceptFeedback,
    replyFeedback,
    resolveFeedback,
    reopenFeedback,
    reviewVerification,
    toast,
  } = useApp()
  const [tab, setTab] = useState<'all' | FeedbackStatus>('all')
  const [query, setQuery] = useState('')
  const [operation, setOperation] = useState<{
    feedbackId: string
    kind: OperationKind
  } | null>(null)
  const [operationText, setOperationText] = useState('')
  const [verificationDecision, setVerificationDecision] =
    useState<VerificationDecision>('confirmed')

  const counts = useMemo(() => {
    const base = { all: feedbacks.length, pending: 0, processing: 0, resolved: 0 }
    feedbacks.forEach((feedback) => {
      base[feedback.status] += 1
    })
    return base
  }, [feedbacks])

  const list = feedbacks.filter((item) => {
    const matchesTab = tab === 'all' || item.status === tab
    const normalizedQuery = query.trim().toLowerCase()
    const facility = facilities.find((entry) => entry.id === item.facilityId)
    const matchesQuery =
      !normalizedQuery ||
      item.title.toLowerCase().includes(normalizedQuery) ||
      item.content.toLowerCase().includes(normalizedQuery) ||
      (facility?.name ?? item.facilitySnapshot?.name ?? '').toLowerCase().includes(normalizedQuery) ||
      item.id.toLowerCase().includes(normalizedQuery)
    return matchesTab && matchesQuery
  })

  const activeFeedback = operation
    ? feedbacks.find((item) => item.id === operation.feedbackId) ?? null
    : null
  const activeFacility = activeFeedback
    ? facilities.find((entry) => entry.id === activeFeedback.facilityId)
    : null
  const isVerificationRequest =
    activeFeedback?.type === 'info' ||
    activeFeedback?.events?.some((event) => event.type === 'verification_requested')

  const openOperation = (feedback: Feedback, kind: OperationKind) => {
    setOperation({ feedbackId: feedback.id, kind })
    setOperationText('')
    setVerificationDecision('confirmed')
  }

  const submitOperation = () => {
    if (!operation || !activeFeedback) return
    const meta = OPERATION_META[operation.kind]
    if (operationText.trim().length < meta.minLength) {
      toast(`${meta.label}至少写 ${meta.minLength} 个字`, 'err')
      return
    }

    const result =
      operation.kind === 'accept'
        ? acceptFeedback(activeFeedback.id, operationText.trim())
        : operation.kind === 'reply'
          ? replyFeedback(activeFeedback.id, operationText.trim())
          : operation.kind === 'resolve'
            ? resolveFeedback(activeFeedback.id, operationText.trim())
            : operation.kind === 'reopen'
              ? reopenFeedback(activeFeedback.id, operationText.trim())
              : reviewVerification(
                  activeFeedback.id,
                  verificationDecision,
                  operationText.trim(),
                )

    if (!result.ok) {
      toast(result.error, 'err')
      return
    }
    toast(
      operation.kind === 'review'
        ? '核验审核已写入记录，设施核验状态已更新'
        : '操作成功，处理事件已写入时间线',
    )
    setOperation(null)
    setOperationText('')
  }

  return (
    <>
      <div className="toolbar-row">
        <div className="search" style={{ maxWidth: 340, flex: 1 }}>
          <Icon name="search" size={15} />
          <input
            className="input"
            type="search"
            placeholder="搜索标题、内容、设施或反馈单号"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="搜索反馈"
          />
        </div>
        <div className="segmented admin-filter-tabs" role="tablist" aria-label="按状态筛选">
          {TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              className="segmented__item"
              data-active={tab === item.key}
              onClick={() => setTab(item.key)}
            >
              {item.label}
              <span className="segmented__count t-num">{counts[item.key]}</span>
            </button>
          ))}
        </div>
        <span className="spacer" />
        <span className="t-muted" style={{ fontSize: 'var(--fs-12)' }}>
          共 {list.length} 条 · 每次处理均写入结构化事件
        </span>
      </div>

      {list.length === 0 ? (
        <div className="card">
          <EmptyState
            icon="check"
            title="当前视图没有反馈"
            desc="调整搜索或状态筛选，也可以查看全部历史反馈。"
            action={
              <button type="button" className="btn btn--sm" onClick={() => setTab('all')}>
                查看全部
              </button>
            }
          />
        </div>
      ) : (
        <div className="admin-feedback-list">
          {list.map((item) => {
            const facility = facilities.find((entry) => entry.id === item.facilityId)
            const facilityName =
              facility?.name ?? item.facilitySnapshot?.name ?? `已归档设施 ${item.facilityId}`
            const verificationPending =
              item.status !== 'resolved' &&
              item.type === 'info' &&
              (facility?.verificationStatus === 'pending' ||
                item.events?.some((event) => event.type === 'verification_requested'))
            return (
              <article className="card card--pad admin-fb" key={item.id}>
                <div className="admin-fb__head">
                  <FeedbackTypeBadge type={item.type} />
                  <h2 className="admin-fb__title">{item.title}</h2>
                  <span className="spacer" />
                  <FeedbackStatusBadge status={item.status} />
                </div>

                <p className="admin-fb__content">{item.content}</p>

                <div className="admin-fb__meta">
                  <span className="t-num">{item.id}</span>
                  <span className="dot" />
                  <span className="t-num">{item.createdAt}</span>
                  <span className="dot" />
                  {item.author}
                  <span className="dot" />
                  <Icon name="mail" size={12} />
                  {item.contact || '未留联系方式'}
                </div>

                <div className="admin-fb__facility">
                  {facility ? (
                    <>
                      <CatTag category={facility.category} short />
                      <strong className="admin-fb__facility-name">{facility.name}</strong>
                      <span>
                        {facility.building} · {facility.floor}
                      </span>
                      <span className="spacer" />
                      <StatusBadge status={facility.status} />
                      <span
                        className={`badge badge--${
                          facility.verificationStatus === 'verified'
                            ? 'ok'
                            : facility.verificationStatus === 'pending'
                              ? 'info'
                              : facility.verificationStatus === 'stale'
                                ? 'warn'
                                : 'neutral'
                        }`}
                      >
                        {facility.verificationStatus === 'verified'
                          ? '已核验'
                          : facility.verificationStatus === 'pending'
                            ? '待审核'
                            : facility.verificationStatus === 'stale'
                              ? '信息过期'
                              : '未核验'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Icon name="pin" size={13} />
                      <span>{facilityName}</span>
                      <span className="badge badge--neutral">历史快照</span>
                    </>
                  )}
                </div>

                {item.events?.length ? (
                  <ol className="admin-event-timeline">
                    {item.events.map((event) => (
                      <li key={event.id}>
                        <span className="admin-event-timeline__dot" />
                        <div>
                          <p>
                            <strong>{EVENT_META[event.type]}</strong>
                            <span className="t-num">{event.createdAt}</span>
                          </p>
                          <span>{event.content}</span>
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : item.replies.length > 0 ? (
                  <ul className="admin-fb__replies">
                    {item.replies.map((reply) => (
                      <li key={`${reply.at}-${reply.by}`}>
                        <span className="admin-fb__reply-author">
                          <Icon name="reply" size={12} />
                          {reply.by}
                        </span>
                        <p>{reply.content}</p>
                        <span className="t-num admin-fb__reply-time">{reply.at}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}

                <div className="admin-fb__actions">
                  {item.status === 'pending' && (
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() => openOperation(item, 'accept')}
                    >
                      <Icon name="check" size={13} />
                      受理
                    </button>
                  )}
                  {verificationPending && (
                    <button
                      type="button"
                      className="btn btn--sm btn--primary"
                      onClick={() => openOperation(item, 'review')}
                    >
                      <Icon name="shield" size={13} />
                      审核核验
                    </button>
                  )}
                  {item.status === 'processing' && (
                    <button
                      type="button"
                      className="btn btn--sm btn--primary"
                      onClick={() => openOperation(item, 'resolve')}
                    >
                      <Icon name="check" size={13} />
                      填写结论并解决
                    </button>
                  )}
                  {item.status === 'resolved' && (
                    <button
                      type="button"
                      className="btn btn--sm btn--ghost"
                      onClick={() => openOperation(item, 'reopen')}
                    >
                      <Icon name="refresh" size={13} />
                      重新打开
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn--sm btn--ghost"
                    onClick={() => openOperation(item, 'reply')}
                  >
                    <Icon name="reply" size={13} />
                    回复
                  </button>
                  <span className="spacer" />
                  <span className="t-muted" style={{ fontSize: 'var(--fs-11)' }}>
                    状态：{FEEDBACK_STATUS_META[item.status].label}
                  </span>
                </div>
              </article>
            )
          })}
        </div>
      )}

      <Drawer
        open={Boolean(operation)}
        onClose={() => setOperation(null)}
        labelledBy="feedback-operation-title"
      >
        {operation && activeFeedback && (
          <>
            <div className="drawer__head">
              <div className="drawer__head-row">
                <FeedbackStatusBadge status={activeFeedback.status} />
                <span className="spacer" />
                <button
                  type="button"
                  className="btn btn--icon btn--sm btn--ghost"
                  onClick={() => setOperation(null)}
                  aria-label="关闭处理面板"
                >
                  <Icon name="close" size={16} />
                </button>
              </div>
              <h2 id="feedback-operation-title" className="drawer__title">
                {OPERATION_META[operation.kind].title}
              </h2>
              <p className="drawer__sub">{activeFeedback.title}</p>
            </div>
            <div className="drawer__body">
              {operation.kind === 'review' && (
                <>
                  <div className="callout callout--info">
                    <Icon name="shield" size={15} />
                    <div>
                      <strong>运行状态与核验状态分别维护</strong>
                      <p>
                        当前运行状态为「
                        {activeFacility ? STATUS_META[activeFacility.status].label : '历史设施'}
                        」；
                        审核结果只更新信息核验状态和核验历史。
                      </p>
                    </div>
                  </div>
                  <div className="field">
                    <span className="field__label">审核结论</span>
                    <div className="choice-row" role="radiogroup" aria-label="核验审核结论">
                      {(
                        [
                          ['confirmed', '确认纠错'],
                          ['rejected', '驳回纠错'],
                        ] as const
                      ).map(([decision, label]) => (
                        <button
                          key={decision}
                          type="button"
                          role="radio"
                          aria-checked={verificationDecision === decision}
                          className="choice"
                          onClick={() => setVerificationDecision(decision)}
                        >
                          <span className="choice__mark" />
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
              <div className="field">
                <label className="field__label" htmlFor="feedback-operation-text">
                  {OPERATION_META[operation.kind].label} <span className="req">*</span>
                </label>
                <textarea
                  id="feedback-operation-text"
                  className="textarea"
                  value={operationText}
                  placeholder={OPERATION_META[operation.kind].placeholder}
                  onChange={(event) => setOperationText(event.target.value)}
                />
                <p className="field__hint">
                  {operationText.trim().length}/{OPERATION_META[operation.kind].minLength} 字起
                </p>
              </div>
              <div className="callout callout--warn">
                <Icon name="info" size={15} />
                <div>
                  <strong>合法状态流转</strong>
                  <p>
                    待受理 → 处理中 → 已解决。解决必须填写处理结论；重新打开后会回到处理中，
                    不允许跳级或静默改状态。
                  </p>
                </div>
              </div>
            </div>
            <div className="drawer__foot">
              <button
                type="button"
                className="btn btn--primary btn--lg btn--block"
                onClick={submitOperation}
              >
                <Icon name="save" size={16} />
                确认并写入事件
              </button>
              <button type="button" className="btn btn--lg" onClick={() => setOperation(null)}>
                取消
              </button>
            </div>
          </>
        )}
      </Drawer>
    </>
  )
}
