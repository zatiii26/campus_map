import type { MapPoint } from './campusRoadGraph'
import { routeDestinations, routeNodesById } from './campusRoadGraph'
import { groundCoordinates, pointsAttribute, type Projection } from './roadGeometry'
import type { Endpoint } from './routeAccess'

export interface MapRouteRestriction {
  id: string
  points: readonly MapPoint[]
  status: 'closed' | 'maintenance'
  facility?: boolean
}

export interface MapRouteFocus {
  id: string
  points: readonly MapPoint[]
  label: string
}

export interface MapRoutePoint extends MapPoint {
  elevation?: number
}

export interface MapRouteDisplay {
  selected?: readonly MapRoutePoint[]
  previous?: readonly MapRoutePoint[]
  alternatives: readonly (readonly MapRoutePoint[])[]
  closed: readonly MapRouteRestriction[]
  restricted?: readonly MapRouteFocus[]
  endpoints?: readonly { kind: Endpoint; point: MapRoutePoint }[]
  relevantFacilities: readonly string[]
  focused?: MapRouteFocus
  state: 'browse' | 'planning' | 'guidance' | 'rerouted' | 'unavailable'
}

export interface MapRoutePicking {
  endpoint: Endpoint
  onPick: (nodeId: string) => void
  onCancel: () => void
}

interface ProjectionProps {
  project?: Projection
  markerScale?: number
}

function middleOfPath(points: readonly MapPoint[]) {
  const spans = points.slice(1).map((end, index) => {
    const start = points[index]
    return { start, end, length: Math.hypot(end.x - start.x, end.y - start.y) }
  })
  let remaining = spans.reduce((sum, { length }) => sum + length, 0) / 2
  for (const { start, end, length } of spans) {
    if (length && remaining <= length) return {
      x: start.x + (end.x - start.x) * remaining / length,
      y: start.y + (end.y - start.y) * remaining / length,
    }
    remaining -= length
  }
  return points[0]
}

export function RouteOverlay({ display, markerScale = 1, project = groundCoordinates, layer, flat }: ProjectionProps & {
  display: MapRouteDisplay
  layer: 'surface' | 'signs'
  flat?: boolean
}) {
  const transform = (points: readonly MapRoutePoint[]) =>
    points.map(({ x, y, elevation }) => project(x, y, elevation))
  const selected = transform(display.selected ?? [])
  const previous = transform(display.previous ?? [])
  const focused = display.focused ? transform(display.focused.points) : []
  const endpoints = flat && display.endpoints ? display.endpoints.map(({ kind, point }) => ({
    kind, point: project(point.x, point.y, point.elevation),
  })) : selected.length > 1 ? [
    { kind: 'origin', point: selected[0] },
    { kind: 'destination', point: selected[selected.length - 1] },
  ] : []

  if (layer === 'signs') {
    return (
      <g aria-hidden="true" pointerEvents="none" className="map-route-signs">
        {display.closed.map(({ id, points, status, facility }) => {
          const middle = middleOfPath(points)
          const point = project(middle.x, middle.y)
          const nearEndpoint = endpoints.some(({ point: endpoint }) => Math.hypot(point.x - endpoint.x, point.y - endpoint.y) < 20 * markerScale)
          return (
            <g key={id} className="map-route-closure" data-status={status} data-facility={flat && facility || undefined} transform={`translate(${point.x},${point.y}) scale(${markerScale})`}>
              {nearEndpoint && <path className="map-route-closure__stem" d="M0 0L-14 12" />}
              <g transform={nearEndpoint ? 'translate(-15 13)' : undefined}>
                <circle r="8" />
                <path d={status === 'maintenance' ? 'M0 -4V1M0 4V4.1' : 'M-3 -3L3 3M3 -3L-3 3'} />
              </g>
            </g>
          )
        })}
        {endpoints.map(({ kind, point: { x, y } }) => (
          <g key={kind} className="map-route-pin" data-endpoint={kind} transform={`translate(${x},${y}) scale(${markerScale})`}>
            <ellipse rx="6" ry="3.5" />
            {kind === 'origin'
              ? <><path d="M-1 0L-14 11" /><circle cx="-17" cy="14" r="10" /><text x="-17" y="14">起</text></>
              : <><path d="M1 0L17 -14" /><rect x="9" y="-29" width="22" height="21" rx="6" /><text x="20" y="-18.5">终</text></>}
          </g>
        ))}
      </g>
    )
  }

  return (
    <g aria-hidden="true" pointerEvents="none" data-route-overlay="">
      {flat && display.restricted?.map(({ id, points }) => (
        <polyline key={id} data-preference-edge={id} className="map-route-line map-route-line--limited"
          points={pointsAttribute(transform(points))} />
      ))}
      {previous.length > 1 && (
        <polyline className="map-route-line map-route-line--previous" points={pointsAttribute(previous)} />
      )}
      {display.alternatives.map((points, index) => (
        <polyline className="map-route-line map-route-line--alternate" key={index} points={pointsAttribute(transform(points))} />
      ))}
      {selected.length > 1 && (
        <>
          <polyline className="map-route-line map-route-line--shadow" points={pointsAttribute(selected)} />
          <polyline className="map-route-line map-route-line--halo" points={pointsAttribute(selected)} />
          <polyline className="map-route-line map-route-line--selected" points={pointsAttribute(selected)} />
        </>
      )}
      {focused.length > 1 && (
        <>
          <polyline className="map-route-line map-route-line--focus-halo" points={pointsAttribute(focused)} />
          <polyline className="map-route-line map-route-line--focus" points={pointsAttribute(focused)} />
        </>
      )}
      {display.closed.map(({ id, points, status, facility }) => (
        <g key={id} data-restricted-edge={id} data-status={status} data-flat={flat || undefined}
          data-facility={flat && facility || undefined}>
          <polyline className="map-route-line map-route-line--restriction-base" points={pointsAttribute(transform(points))} />
          <polyline className="map-route-line map-route-line--closed" points={pointsAttribute(transform(points))} />
        </g>
      ))}
    </g>
  )
}

export function RouteMapTargets({ picking, markerScale = 1, project = groundCoordinates, active = true }: ProjectionProps & {
  picking: MapRoutePicking
  active?: boolean
}) {
  return (
    <g aria-hidden={!active}>
      {routeDestinations.map(({ id, label, x, y }) => {
        const projected = project(x, y, routeNodesById.get(id)?.elevation)
        return (
          <g key={id} tabIndex={active ? 0 : -1} role="button" aria-label={`选${label}为${picking.endpoint === 'origin' ? '起点' : '终点'}`}
            className="map-route-target" data-no-drag="true" transform={`translate(${projected.x},${projected.y}) scale(${markerScale})`}
            onClick={() => picking.onPick(id)}
            onDoubleClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return
              event.preventDefault()
              event.stopPropagation()
              picking.onPick(id)
            }}>
            <circle r="17" fill="transparent" />
            <circle className="map-route-target__ring" r="10" />
            <path d="M-4 0H4M0 -4V4" />
          </g>
        )
      })}
    </g>
  )
}
