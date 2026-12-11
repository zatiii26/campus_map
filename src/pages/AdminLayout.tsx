import { useEffect, useRef } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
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
  const { pathname, search } = useLocation()

  useEffect(() => {
    navRef.current
      ?.querySelector<HTMLElement>('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [pathname, search])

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
              onClick={async () => {
                if (!(await setRole('admin')).ok) return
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

  const review = pathname === '/admin/feedback' && new URLSearchParams(search).has('review')
  const title = review ? '信息核验' : LINKS.find(item => item.to === pathname)?.label ?? '运营概览'
  return (
    <div className="page console">
      <aside className="console-rail">
        <strong><Icon name="shield" size={18}/> 管理工作台</strong>
        <nav ref={navRef} aria-label="管理后台导航">
          {LINKS.flatMap(item => item.to === '/admin/feedback'
            ? [item, { ...item, to: '/admin/feedback?review=1', label: '信息核验', icon: 'check' }]
            : [item]).map(item => (
              <Link key={item.to} to={item.to} aria-current={item.label === title ? 'page' : undefined}>
                <Icon name={item.icon} size={17}/>{item.label}
              </Link>
            ))}
        </nav>
        <Link to="/"><Icon name="map" size={16}/> 返回校园地图</Link>
      </aside>
      <div className="console-body">
        <header className="console-head">
          <h1>{title}</h1><span>云谷校区 / 管理员</span>
        </header>
        <Outlet key={search}/>
      </div>
    </div>
  )
}
