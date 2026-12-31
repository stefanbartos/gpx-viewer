import { useEffect, useMemo, useRef, useState } from 'react'
import { formatDistance, formatMetres } from './format'
import { profile, type ProfilePoint } from './geo'
import type { PointRef, Track } from './types'

const HEIGHT = 150
const PAD = { top: 12, right: 12, bottom: 22, left: 52 }

type ElevatedPoint = ProfilePoint & { ele: number }

function ticks(min: number, max: number, count: number): number[] {
  const raw = (max - min) / count
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((n) => n * magnitude).find((s) => s >= raw)!
  const out: number[] = []
  for (let v = Math.ceil(min / step) * step; v <= max; v += step) out.push(v)
  return out
}

/** First index whose distance is >= d, then whichever neighbour is closer. */
function nearestIndex(points: ProfilePoint[], d: number) {
  let lo = 0
  let hi = points.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (points[mid].dist < d) lo = mid + 1
    else hi = mid
  }
  return lo > 0 && d - points[lo - 1].dist < points[lo].dist - d ? lo - 1 : lo
}

interface Props {
  track: Track
  point: PointRef | null
  onHover: (ref: PointRef | null) => void
  onSelect: (ref: PointRef) => void
}

export function ElevationProfile({ track, point, onHover, onSelect }: Props) {
  const wrap = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [active, setActive] = useState<number | null>(null)

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(wrap.current!)
    return () => observer.disconnect()
  }, [])

  const points = useMemo(
    () => profile(track).filter((p): p is ElevatedPoint => p.ele !== undefined),
    [track],
  )
  // The track may have been edited since the pointer last moved.
  const current = active === null ? undefined : points[active]

  const chart = useMemo(() => {
    const total = points.at(-1)?.dist ?? 0
    if (points.length < 2 || total === 0 || width < 120) return null
    let min = Infinity
    let max = -Infinity
    for (const p of points) {
      min = Math.min(min, p.ele)
      max = Math.max(max, p.ele)
    }
    // Keep at least 50 m of range so flat walks don't look like the Alps.
    const pad = Math.max((max - min) * 0.08, (50 - (max - min)) / 2)
    min -= pad
    max += pad
    const plotWidth = width - PAD.left - PAD.right
    const plotBottom = HEIGHT - PAD.bottom
    const x = (d: number) => PAD.left + (d / total) * plotWidth
    const y = (e: number) => plotBottom - ((e - min) / (max - min)) * (plotBottom - PAD.top)

    // Lowest and highest point per pixel column keeps peaks and caps the path size.
    const columns = new Map<number, [ElevatedPoint, ElevatedPoint]>()
    for (const p of points) {
      const column = Math.round(x(p.dist))
      const range = columns.get(column)
      if (!range) columns.set(column, [p, p])
      else if (p.ele < range[0].ele) range[0] = p
      else if (p.ele > range[1].ele) range[1] = p
    }
    const line = [...columns.values()]
      .flatMap(([low, high]) => (low === high ? [low] : low.dist < high.dist ? [low, high] : [high, low]))
      .map((p) => `${x(p.dist).toFixed(1)},${y(p.ele).toFixed(1)}`)
      .join('L')
    return {
      x,
      y,
      total,
      plotWidth,
      plotBottom,
      line: `M${line}`,
      area: `M${x(points[0].dist)},${plotBottom}L${line}L${x(total)},${plotBottom}Z`,
      xTicks: ticks(0, total, Math.max(2, Math.floor(plotWidth / 90))),
      yTicks: ticks(min, max, 4),
    }
  }, [points, width])

  const activate = (index: number | null) => {
    setActive(index)
    onHover(index === null ? null : points[index].ref)
  }

  const selected = point && points.find((p) => p.ref.seg === point.seg && p.ref.i === point.i)

  return (
    <div className="profile" ref={wrap}>
      {!chart ? (
        <p className="muted">
          {points.length < 2 ? 'No elevation data in this track.' : 'Track is too short for a profile.'}
        </p>
      ) : (
        <>
          <svg
            width={width}
            height={HEIGHT}
            tabIndex={0}
            role="img"
            aria-label="Elevation profile. Use the left and right arrow keys to move along the track, Enter to select a point."
            onPointerMove={(e) => {
              const px = e.clientX - e.currentTarget.getBoundingClientRect().left
              activate(nearestIndex(points, ((px - PAD.left) / chart.plotWidth) * chart.total))
            }}
            onPointerLeave={() => activate(null)}
            onBlur={() => activate(null)}
            onClick={() => current && onSelect(current.ref)}
            onKeyDown={(e) => {
              const step = Math.max(1, Math.round(points.length / 100))
              if (e.key === 'ArrowRight') activate(Math.min(points.length - 1, (active ?? -step) + step))
              else if (e.key === 'ArrowLeft') activate(Math.max(0, (active ?? 0) - step))
              else if (e.key === 'Enter' && current) onSelect(current.ref)
              else return
              e.preventDefault()
            }}
          >
            {chart.yTicks.map((v) => (
              <g key={v}>
                <line className="grid" x1={PAD.left} x2={width - PAD.right} y1={chart.y(v)} y2={chart.y(v)} />
                <text x={PAD.left - 8} y={chart.y(v)} dy="0.35em" textAnchor="end">
                  {formatMetres(v)}
                </text>
              </g>
            ))}
            {chart.xTicks.map((v) => (
              <text key={v} x={chart.x(v)} y={HEIGHT - 6} textAnchor={v === 0 ? 'start' : 'middle'}>
                {chart.total < 1000 ? `${v} m` : `${Number((v / 1000).toFixed(1))} km`}
              </text>
            ))}
            <path className="area" d={chart.area} />
            <path className="line" d={chart.line} />
            {selected && (
              <circle className="selected-dot" cx={chart.x(selected.dist)} cy={chart.y(selected.ele)} r={6} />
            )}
            {current && (
              <>
                <line
                  className="crosshair"
                  x1={chart.x(current.dist)}
                  x2={chart.x(current.dist)}
                  y1={PAD.top}
                  y2={chart.plotBottom}
                />
                <circle className="dot" cx={chart.x(current.dist)} cy={chart.y(current.ele)} r={5} />
              </>
            )}
          </svg>
          {current && (
            <div
              className="tooltip"
              style={{ left: Math.max(70, Math.min(width - 70, chart.x(current.dist))) }}
            >
              <strong>{formatMetres(current.ele)}</strong> at {formatDistance(current.dist)}
            </div>
          )}
        </>
      )}
    </div>
  )
}
