import type { LatLon, PointRef, Track } from './types'

const EARTH_RADIUS = 6_371_008.8
const rad = (deg: number) => (deg * Math.PI) / 180

/** Great-circle distance in metres. */
export function distance(a: LatLon, b: LatLon): number {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)))
}

/**
 * Position of `p` along the segment a→b (t in 0..1) and its distance in metres,
 * on a local flat projection, which is accurate at track-point spacing.
 */
export function projectOnSegment(p: LatLon, a: LatLon, b: LatLon) {
  const k = rad(1) * EARTH_RADIUS
  const kx = k * Math.cos(rad(p.lat))
  const ax = (a.lon - p.lon) * kx
  const ay = (a.lat - p.lat) * k
  const dx = (b.lon - a.lon) * kx
  const dy = (b.lat - a.lat) * k
  const len2 = dx * dx + dy * dy
  const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0
  return { t, dist: Math.hypot(ax + t * dx, ay + t * dy) }
}

export interface ProfilePoint {
  ref: PointRef
  /** Metres from the start; gaps between segments are not counted. */
  dist: number
  ele?: number
}

export function profile(track: Track): ProfilePoint[] {
  const out: ProfilePoint[] = []
  let dist = 0
  track.segments.forEach((points, seg) =>
    points.forEach((p, i) => {
      if (i > 0) dist += distance(points[i - 1], p)
      out.push({ ref: { seg, i }, dist, ele: p.ele })
    }),
  )
  return out
}

export interface Stats {
  distance: number
  ascent?: number
  descent?: number
  minEle?: number
  maxEle?: number
  /** Elapsed milliseconds, summed over segments. */
  duration?: number
  points: number
}

/** Climbs smaller than this are treated as GPS/barometer noise. */
const ELEVATION_NOISE = 5

export function stats(track: Track): Stats {
  const result: Stats = { distance: 0, points: 0 }
  let ascent = 0
  let descent = 0
  let duration = 0

  for (const points of track.segments) {
    result.points += points.length
    let reference: number | undefined
    points.forEach((p, i) => {
      if (i > 0) result.distance += distance(points[i - 1], p)
      if (p.ele === undefined) return
      result.minEle = Math.min(result.minEle ?? Infinity, p.ele)
      result.maxEle = Math.max(result.maxEle ?? -Infinity, p.ele)
      reference ??= p.ele
      const change = p.ele - reference
      if (Math.abs(change) >= ELEVATION_NOISE) {
        if (change > 0) ascent += change
        else descent -= change
        reference = p.ele
      }
    })
    const times = points.map((p) => Date.parse(p.time ?? '')).filter(Number.isFinite)
    if (times.length > 1) duration += Math.max(0, times[times.length - 1] - times[0])
  }

  if (result.minEle !== undefined) Object.assign(result, { ascent, descent })
  if (duration > 0) result.duration = duration
  return result
}
