import { useEffect, useRef } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { useApp } from '../store/AppStore'
import '../styles/admin.css'

const LINKS = [
  { to: '/admin', label: '运营概览', icon: 'chart', end: true },
  { to: '/admin/facilities', label: '设施管理', icon: 'building' },
  { to: '/admin/feedback', label: '反馈处理', icon: 'inbox' },
  { to: '/admin/announcements', label: '通行公告', icon: 'bell' },
  { to: '/admin/stats', label: '数据统计', icon: 'layers' },
]

export function AdminLayout() {
  const { role, setRole, toast } = useApp()
  const navRef = useRef<HTMLElement>(null)
  const { pathname } = useLocation()

  useEffect(() => {
    navRef.current
      ?.querySelector<HTMLElement>('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [pathname])

  if (role !== 'admin') {
    return (
      <div className="page">
        <div className="card no-access">
          <span className="no-access__icon">
            <Icon name="lock" size={26} />
          </span>
          <h1 className="no-access__title">没有访问权限</h1>
          <p className="no-access__desc">
            管理后台仅对「无障碍环境建设办公室」的管理员账号开放。当前身份为普通用户，
            可以浏览设施与提交反馈，但无法修改设施信息或处理反馈。
          </p>
          <div className="no-access__actions">
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => {
                setRole('admin')
                toast('已切换为管理员视角')
              }}
            >
              <Icon name="shield" size={15} />
              切换到管理员演示身份
            </button>
            <NavLink to="/" className="btn">
              返回地图
            </NavLink>
          </div>
          <p className="no-access__foot">
            提示：本项目使用前端路由守卫模拟角色权限，真实系统中该判断应发生在服务端。
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="page">
      <div className="admin-bar">
        <div>
          <p className="t-eyebrow">Admin console</p>
          <h1 className="page__title" style={{ marginTop: 4 }}>
            管理后台
          </h1>
        </div>
        <span className="spacer" />
        <nav ref={navRef} className="admin-nav" aria-label="管理后台导航">
          {LINKS.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className="admin-nav__link"
            >
              <Icon name={link.icon} size={15} />
              {link.label}
            </NavLink>
          ))}
        </nav>
      </div>
      <Outlet />
    </div>
  )
}
