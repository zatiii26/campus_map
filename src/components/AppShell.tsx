import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useApp } from '../store/AppStore'
import { ROLE_META } from '../data/types'
import { Icon } from './Icon'

const NAV = [
  { to: '/', label: '设施地图', icon: 'map', end: true },
  { to: '/facilities', label: '设施清单', icon: 'list' },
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
  const { role, demoUserId, setRole, setDemoUser, toast, resetDemo } = useApp()
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const meta = ROLE_META[role]

  useEffect(() => {
    if (!open) return
    const onDocClick = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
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
        aria-haspopup="menu"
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
        <div className="role-menu" role="menu" aria-label="切换演示身份">
          <p className="role-menu__title">演示身份</p>
          {(Object.keys(ROLE_META) as (keyof typeof ROLE_META)[]).map((key) => {
            const item = ROLE_META[key]
            return (
              <button
                key={key}
                type="button"
                role="menuitemradio"
                aria-checked={role === key}
                className="role-menu__item"
                onClick={() => {
                  setRole(key)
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
                ['lin-zhiyuan', '林知远'],
                ['zhou-yuan', '周与安'],
              ] as const).map(([userId, name]) => (
                <button
                  key={userId}
                  type="button"
                  role="menuitemradio"
                  aria-checked={demoUserId === userId}
                  className="role-menu__item"
                  onClick={() => {
                    setDemoUser(userId)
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
          <p className="role-menu__foot">
            <Icon name="info" size={12} /> 切换身份用于演示权限控制，数据保存在本地浏览器。
          </p>
          <button type="button" className="role-menu__reset" onClick={resetDemo}>
            <Icon name="refresh" size={12} />
            重置演示数据
          </button>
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
        onClick={() => {
          setTextScale(next)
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
        onClick={() => {
          setHighContrast(!highContrast)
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
  const { role } = useApp()
  const { pathname } = useLocation()

  return (
    <>
      <SkipLink />
      <div className="app">
        <header className="app-header">
          <div className="app-header__inner">
            <Link to="/" className="brand" aria-label="无碍地图首页">
              <span className="brand__mark">
                <Icon name="accessibility" size={21} strokeWidth={1.9} />
              </span>
              <span className="brand__text">
                <span className="brand__name">无碍地图</span>
                <span className="brand__sub">青松大学 · 云谷校区</span>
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

        <main id="main" tabIndex={-1}>
          <Outlet />
        </main>

        <footer className="footer">
          <div className="footer__inner">
            <span>© 2026 无碍地图 · Web 前端开发技术与 UI 设计课程项目</span>
            <span className="footer__badge">
              <Icon name="sparkle" size={12} /> 演示数据
            </span>
            <span className="spacer" />
            <span>设施信息为虚构演示数据，不构成真实出行建议</span>
            <Link to="/facilities">设施清单</Link>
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
