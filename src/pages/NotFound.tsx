import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'

export function NotFound() {
  return (
    <div className="page">
      <div className="card no-access">
        <span className="no-access__icon">
          <Icon name="compass" size={26} />
        </span>
        <h1 className="no-access__title">页面走丢了</h1>
        <p className="no-access__desc">
          你访问的页面不存在，可能链接已经变更。可以回到地图重新开始。
        </p>
        <div className="no-access__actions">
          <Link to="/" className="btn btn--primary">
            <Icon name="map" size={15} />
            返回设施地图
          </Link>
          <Link to="/facilities" className="btn">
            浏览设施清单
          </Link>
        </div>
      </div>
    </div>
  )
}
