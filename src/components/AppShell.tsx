import { importData, exportData } from '../services/transfer'
import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useApp } from '../store/AppStore'
import { ROLE_META } from '../data/types'
import { Icon } from './Icon'

const NAV = [
  { to: '/', label: '校园地图', icon: 'map', end: true },
  { to: '/facilities', label: '设施查询', icon: 'list' },
  { to: '/feedback', label: '问题反馈', icon: 'message' },
  { to: '/my-feedback', label: '我的反馈', icon: 'inbox' },
  { to: '/admin', label: '管理后台', icon: 'shield' },
]

function SkipLink() {
  return (
    <a className="skip-link" href="#main">
      跳到主要内容
    </a>
  )
}

function RoleSwitch() {
  const { role, demoUserId, setRole, setDemoUser, toast } = useApp()
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const meta = role === 'user' && demoUserId === 'user-zhou' ? {...ROLE_META.user,name:'周与安',initial:'周'} : ROLE_META[role]

  useEffect(() => {
    if (!open) return
    const onDocClick = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); wrapRef.current?.querySelector('button')?.focus() }
    }
    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="role-wrap" ref={wrapRef}>
      <button
        type="button"
        className="role-switch"
        aria-label={`切换演示身份，当前为${meta.initial} ${meta.name} ${meta.label}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="role-switch__badge">{meta.initial}</span>
        <span className="role-switch__label">
          <span className="role-switch__role">{meta.name}</span>
          <span className="role-switch__hint">{meta.label}</span>
        </span>
        <Icon name="chevronDown" size={14} style={{ color: 'var(--ink-4)' }} />
      </button>

      {open && (
        <div className="role-menu" role="group" aria-label="切换演示身份">
          <p className="role-menu__title">演示身份</p>
          {(Object.keys(ROLE_META) as (keyof typeof ROLE_META)[]).map((key) => {
            const item = ROLE_META[key]
            return (
              <button
                key={key}
                type="button"

                aria-pressed={role === key}
                className="role-menu__item"
                onClick={async () => {
                  const result = await setRole(key)
                  if (!result.ok) return toast(result.error,'err')
                  setOpen(false)
                  toast(`已切换为${item.label}视角`)
                }}
              >
                <span className="role-menu__avatar">{item.initial}</span>
                <span className="role-menu__text">
                  <span className="role-menu__name">
                    {item.label}
                    <span className="role-menu__subname">{item.name}</span>
                  </span>
                  <span className="role-menu__desc">{item.sub}</span>
                </span>
                {role === key && <Icon name="check" size={16} style={{ color: 'var(--brand)' }} />}
              </button>
            )
          })}
          {role === 'user' && (
            <>
              <p className="role-menu__title">普通演示用户</p>
              {([
                ['user-lin', '林知远'],
                ['user-zhou', '周与安'],
              ] as const).map(([userId, name]) => (
                <button
                  key={userId}
                  type="button"

                  aria-pressed={demoUserId === userId}
                  className="role-menu__item"
                  onClick={async () => {
                    const result = await setDemoUser(userId)
                    if (!result.ok) return toast(result.error,'err')
                    setOpen(false)
                    toast(`已切换为${name}，反馈记录已隔离`)
                  }}
                >
                  <span className="role-menu__avatar">{name.slice(0, 1)}</span>
                  <span className="role-menu__text">
                    <span className="role-menu__name">{name}</span>
                    <span className="role-menu__desc">普通演示用户</span>
                  </span>
                  {demoUserId === userId && (
                    <Icon name="check" size={16} style={{ color: 'var(--brand)' }} />
                  )}
                </button>
              ))}
            </>
          )}
          <details className="role-menu__foot"><summary>本地备份与恢复</summary>
            <p>备份含联系方式，仅供本人在本地保管。</p>
            <button type="button" className="btn" onClick={()=>{try { exportData() } catch { toast('无法导出本地数据','err') }}}>导出备份</button>
            <label>预览导入<input style={{maxWidth:'100%'}} type="file" accept=".json" onChange={e=>{
              const file=e.target.files?.[0]
              e.target.value=''
              if (file) importData(file).catch(err=>toast(err.message,'err'))
            }}/></label>
          </details>
          <p className="role-menu__foot">
            <Icon name="info" size={12} /> 公测身份仅供演示，非真实登录。数据仅存本机浏览器，不跨设备同步。
          </p>
        </div>
      )}
    </div>
  )
}

function A11yTools() {
  const { textScale, setTextScale, highContrast, setHighContrast, toast } = useApp()
  const order: Array<'md' | 'lg' | 'xl'> = ['md', 'lg', 'xl']
  const next = order[(order.indexOf(textScale) + 1) % order.length]

  return (
    <div className="a11y-tools" role="group" aria-label="无障碍阅读设置">
      <button
        type="button"
        aria-label="切换字号大小"
        title={`字号：${textScale === 'md' ? '标准' : textScale === 'lg' ? '大' : '特大'}，点击切换`}
        onClick={async () => {
          if (!(await setTextScale(next)).ok) return
          toast(`字号已切换为${next === 'md' ? '标准' : next === 'lg' ? '大' : '特大'}`)
        }}
      >
        <Icon name="textSize" size={17} />
      </button>
      <button
        type="button"
        aria-pressed={highContrast}
        aria-label="高对比度模式"
        title="高对比度模式"
        onClick={async () => {
          if (!(await setHighContrast(!highContrast)).ok) return
          toast(highContrast ? '已关闭高对比度' : '已开启高对比度')
        }}
      >
        <Icon name="contrast" size={17} />
      </button>
      <span className="divider" />
      <button
        type="button"
        aria-label="阅读帮助"
        title="阅读帮助"
        onClick={() =>
          toast('Tab 浏览设施 · 方向键平移地图 · +/- 缩放 · 回车查看详情')
        }
      >
        <Icon name="help" size={17} />
      </button>
    </div>
  )
}

function ToastHost() {
  const { toasts } = useApp()
  return (
    <div className="toast-host" role="status" aria-live="polite">
      {toasts.map((item) => (
        <div key={item.id} className={`toast${item.tone === 'err' ? ' toast--err' : ''}`}>
          <Icon name={item.tone === 'err' ? 'alert' : 'check'} size={15} />
          {item.message}
        </div>
      ))}
    </div>
  )
}

export function AppShell() {
  const { role, demoUserId } = useApp()
  const { pathname, search } = useLocation()
  const review = pathname === '/admin/feedback' && new URLSearchParams(search).has('review')
  useEffect(() => {
    const title = [...NAV, { to: '/admin/facilities', label: '设施管理' },
      { to: '/admin/feedback', label: '反馈处理' }, { to: '/admin/stats', label: '数据统计' },
      { to: '/admin/announcements', label: '通行公告' }]
      .find(item => item.to === pathname)?.label ?? '页面未找到'
    document.title = (review ? '信息核验' : title) + ' · 无碍校园 V1.0-RC3'
    window.scrollTo(0, 0)
    if (!document.querySelector('.drawer')) document.getElementById('main')?.focus({preventScroll:true})
  }, [pathname, review])

  return (
    <>
      <SkipLink />
      <div className="app" data-admin={pathname.startsWith('/admin') && role === 'admin'}>
        <header className="app-header">
          <div className="app-header__inner">
            <Link to="/" className="brand" aria-label="无碍校园 云谷校区 · V1.0-RC3，返回地图首页">
              <span className="brand__mark">
                <svg viewBox="0 0 40 40" width="34" height="34" fill="none" aria-hidden="true">
                  <path d="M20 36C15 30 6 22 6 15a14 14 0 0 1 28 0c0 7-9 15-14 21Z" stroke="currentColor" strokeWidth="2.3"/>
                  <circle cx="20" cy="9" r="2.4" fill="#ffe198"/>
                  <path d="m12 13 8 2 8-2M20 15v5m-5 6 5-6 5 6" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
                </svg>
              </span>
              <span className="brand__text">
                <span className="brand__name">无碍校园</span>
                <span className="brand__sub">云谷校区 · V1.0-RC3</span>
              </span>
            </Link>

            <nav className="nav" aria-label="主导航">
              {NAV.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className="nav__link"
                  aria-current={item.to === '/' ? (pathname === '/' ? 'page' : undefined) : undefined}
                >
                  <Icon name={item.icon} size={15} />
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </nav>

            <div className="header-actions">
              <A11yTools />
              <RoleSwitch />
            </div>
          </div>
        </header>

        <main id="main" tabIndex={-1} onKeyDown={event => {
          const target = event.target
          if (!(target instanceof HTMLButtonElement) || target.getAttribute('role') !== 'radio') return
          const group = target.closest('[role="radiogroup"]')
          if (!group || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return
          const options = Array.from(group.querySelectorAll<HTMLButtonElement>('button[role="radio"]:enabled'))
          const direction = ['ArrowUp', 'ArrowLeft'].includes(event.key) ? -1 : 1
          const next = options[(options.indexOf(target) + direction + options.length) % options.length]
          event.preventDefault()
          next?.focus()
          next?.click()
        }}>
          <Outlet key={pathname === '/feedback' || pathname === '/my-feedback' ? role+demoUserId : 'shared'} />
        </main>

        <footer className="footer">
          <div className="footer__inner">
            <span>校园无障碍出行辅助与设施可信管理系统</span>
            <span className="footer__badge">
              <Icon name="sparkle" size={12} /> 演示数据
            </span>
            <span className="spacer" />
            <span>设施信息为虚构演示数据，不构成真实出行建议</span>
            <Link to="/facilities">设施查询</Link>
          </div>
        </footer>

        {/* 移动端底部导航 */}
        <nav className={`tabbar${role === 'admin' ? ' tabbar--admin' : ''}`} aria-label="移动端导航">
          {NAV.filter((n) => n.to !== '/admin' || role === 'admin').map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className="tabbar__item">
              <Icon name={item.icon} size={20} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
      </div>
      <ToastHost />
    </>
  )
}
