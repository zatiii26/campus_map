import { useState, useRef } from 'react'
import type { Facility } from '../data/types'
import { useApp } from '../store/AppStore'
import { Icon } from './Icon'

export function FacilityVerification({ facility }: { facility: Facility }) {
  const { submitVerification, toast } = useApp()
  const [error, setError] = useState('')
  const [issue, setIssue] = useState('位置错误')
  const [content, setContent] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const lock = useRef(false)
  const submit = async () => {
    if (lock.current) return
    if (!content.trim()) {
      setError('请填写现场核验说明')
      return
    }
    lock.current = true
    setSubmitting(true)
    try {
      const created = await submitVerification({
        facilityId: facility.id,
        title: `${facility.name}：${issue}`,
        content: content.trim(),
        contact: '',
      })
      setContent('')
      toast(`纠错已提交 · ${created.id} · 待核验`)
    } catch (error) {
      toast(error instanceof Error ? error.message : '纠错提交失败，请重试', 'err')
      lock.current = false
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="facility-verification" aria-label="设施信息纠错与核验">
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
      <label htmlFor="correction-content">现场情况（必填）</label>
      <textarea
        id="correction-content"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? "correction-error" : undefined}
        disabled={submitting}
        className="textarea"
        placeholder="请描述实际看到的设施位置、状态或通行属性"
        value={content}
        maxLength={300}
        onChange={(event) => {setError(''); lock.current=false; setContent(event.target.value)}}
      />
      {error && <p className="field__error" id="correction-error" role="alert">{error}</p>}
      <button
        type="button"
        className="btn btn--primary"
        disabled={submitting}
        onClick={submit}
      >
        <Icon name="send" size={15} />
        {submitting ? '提交中…' : '提交纠错'}
      </button>
    </section>
  )
}
