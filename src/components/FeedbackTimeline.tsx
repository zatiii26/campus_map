import type { Feedback } from '../data/types'
import { FEEDBACK_STATUS_META } from '../data/types'
import { Icon } from './Icon'

export function FeedbackTimeline({ feedback }: { feedback: Feedback }) {
  const events = feedback.events?.length
    ? feedback.events
    : [
        {
          type: 'submitted' as const,
          actorId: feedback.authorId ?? 'lin-zhiyuan',
          actorName: feedback.author,
          createdAt: feedback.createdAt,
          content: '反馈已提交',
        },
        ...feedback.replies.map((reply) => ({
          type: 'replied' as const,
          actorId: 'admin-office',
          actorName: reply.by,
          createdAt: reply.at,
          content: reply.content,
        })),
      ]

  return (
    <ol className="timeline" aria-label="反馈处理时间线">
      {events.map((event, index) => (
        <li className="timeline__item" key={`${event.createdAt}-${index}`}>
          <span
            className={`timeline__dot${event.type === 'replied' ? ' timeline__dot--reply' : ''}`}
          >
            {event.type === 'submitted' && <Icon name="send" size={8} />}
            {event.type === 'resolved' && <Icon name="check" size={8} />}
          </span>
          <div>
            <p className="timeline__title">
              {event.type === 'submitted'
                ? '已提交'
                : event.type === 'accepted'
                  ? '已受理'
                  : event.type === 'replied'
                    ? '管理员回复'
                    : event.type === 'resolved'
                      ? '已解决'
                      : event.type === 'reopened'
                        ? '重新打开'
                        : (event.type === 'verification_confirmed' || event.type === 'verification_approved') ? '核验通过' : event.type === 'verification_rejected' ? '核验驳回' : '核验请求'}
            </p>
            <p className="timeline__body">{event.content}</p>
            <p className="timeline__meta t-num">
              {event.createdAt} · {event.actorName}
            </p>
          </div>
        </li>
      ))}
      {feedback.status !== 'resolved' && (
        <li className="timeline__item timeline__item--pending">
          <span className="timeline__dot timeline__dot--pending" />
          <div>
            <p className="timeline__title">{FEEDBACK_STATUS_META[feedback.status].label}</p>
            <p className="timeline__meta">{FEEDBACK_STATUS_META[feedback.status].desc}</p>
          </div>
        </li>
      )}
    </ol>
  )
}
