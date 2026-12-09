import { useState } from 'react'
import type { Facility } from '../data/types'
import { useApp } from '../store/AppStore'
import { Icon } from './Icon'

export function FacilityVerification({ facility }: { facility: Facility }) {
  const { addFeedback, toast } = useApp()
  const [issue, setIssue] = useState('位置错误')
  const [content, setContent] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const submit = () => {
    if (!content.trim()) {
      toast('请填写现场核验说明', 'err')
      return
    }
    setSubmitting(true)
    try {
      addFeedback({
        facilityId: facility.id,
        type: 'info',
        title: `${facility.name}：${issue}`,
        content: content.trim(),
        contact: '',
      })
      setContent('')
      toast('纠错已提交，设施信息进入待核验状态')
    } catch (error) {
      toast(error instanceof Error ? error.message : '纠错提交失败，请重试', 'err')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="facility-verification" aria-label="设施信息纠错与核验">
      <div className="facility-verification__status">
        <span>运行状态：<strong>{facility.status === 'open' ? '开放' : facility.status === 'maintenance' ? '维护中' : '关闭'}</strong></span>
        <span>核验状态：<strong>{facility.verificationStatus ?? 'unverified'}</strong></span>
      </div>
      <label className="field__label" htmlFor={`verification-${facility.id}`}>
        核验问题
      </label>
      <select
        id={`verification-${facility.id}`}
        className="select"
        value={issue}
        onChange={(event) => setIssue(event.target.value)}
      >
        <option>位置错误</option>
        <option>设施属性不符</option>
        <option>现场状态不符</option>
      </select>
      <textarea
        className="textarea"
        placeholder="请描述实际看到的设施位置、状态或通行属性"
        value={content}
        maxLength={300}
        onChange={(event) => setContent(event.target.value)}
      />
      <button
        type="button"
        className="btn btn--primary"
        disabled={submitting}
        onClick={submit}
      >
        <Icon name="send" size={15} />
        提交纠错
      </button>
    </section>
  )
}
