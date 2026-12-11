import { useEffect, useState } from 'react'
import type { Facility } from '../data/types'
import { Icon } from './Icon'

export function FacilityQr({ facility }: { facility: Facility }) {
  const [dataUrl, setDataUrl] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    const base = import.meta.env.BASE_URL.replace(/\/$/, '')
    const target = `${window.location.origin}${base}/feedback?facility=${encodeURIComponent(facility.id)}`
    setDataUrl('')
    setError('')
    import('qrcode').then(({ default: QRCode }) => QRCode.toDataURL(target, {
      width: 220,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#18352d', light: '#ffffff' },
    }))
      .then((url) => {
        if (!cancelled) setDataUrl(url)
      })
      .catch(() => {
        if (!cancelled) setError('二维码生成失败，请重试')
      })
    return () => {
      cancelled = true
    }
  }, [facility.id])

  const download = () => {
    if (!dataUrl) return
    const link = document.createElement('a')
    link.href = dataUrl
    link.download = `${facility.id}-${facility.name}-feedback.png`
    link.click()
  }

  return (
    <section className="facility-qr" aria-label="设施反馈二维码">
      <div className="facility-qr__preview">
        {dataUrl ? (
          <img src={dataUrl} alt={`${facility.name}反馈二维码`} width={220} height={220} />
        ) : (
          <div className="facility-qr__empty">{error || '正在生成二维码…'}</div>
        )}
      </div>
      <div className="facility-qr__info">
        <strong>{facility.name}</strong>
        <p>扫码后将打开反馈页并自动选择该设施。</p>
        <button
          type="button"
          className="btn btn--primary"
          disabled={!dataUrl}
          onClick={download}
        >
          <Icon name="download" size={15} />
          下载 PNG
        </button>
      </div>
    </section>
  )
}
