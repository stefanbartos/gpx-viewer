import { projectOnSegment } from './geo'
import type { LatLon, PointRef, Track, TrackPoint } from './types'

// Every operation returns new objects and leaves its input untouched, so undo is just keeping old values.

const withSegment = (track: Track, seg: number, points: TrackPoint[]): Track => ({
  ...track,
  segments: points.length
    ? track.segments.with(seg, points)
    : track.segments.filter((_, index) => index !== seg),
})

export const movePoint = (track: Track, { seg, i }: PointRef, to: LatLon): Track =>
  withSegment(track, seg, track.segments[seg].with(i, { ...track.segments[seg][i], ...to }))

export const deletePoint = (track: Track, { seg, i }: PointRef): Track =>
  withSegment(track, seg, track.segments[seg].filter((_, index) => index !== i))

export function appendPoint(track: Track, point: LatLon): Track {
  const last = track.segments.length - 1
  return last < 0
    ? { ...track, segments: [[point]] }
    : withSegment(track, last, [...track.segments[last], point])
}

function interpolate(a: TrackPoint, b: TrackPoint, t: number): TrackPoint {
  const point: TrackPoint = { lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t }
  if (a.ele !== undefined && b.ele !== undefined) {
    point.ele = Math.round((a.ele + (b.ele - a.ele) * t) * 10) / 10
  }
  const start = Date.parse(a.time ?? '')
  const end = Date.parse(b.time ?? '')
  if (Number.isFinite(start) && Number.isFinite(end)) {
    point.time = new Date(start + (end - start) * t).toISOString()
  }
  return point
}

/** Adds a point on the line, at the place nearest to `at`. */
export function insertPoint(track: Track, at: LatLon): { track: Track; ref: PointRef } | null {
  let best: { seg: number; i: number; t: number; dist: number } | null = null
  track.segments.forEach((points, seg) => {
    for (let i = 0; i < points.length - 1; i++) {
      const hit = projectOnSegment(at, points[i], points[i + 1])
      if (!best || hit.dist < best.dist) best = { seg, i, ...hit }
    }
  })
  if (!best) return null
  const { seg, i, t } = best as { seg: number; i: number; t: number }
  const points = track.segments[seg]
  const point = interpolate(points[i], points[i + 1], t)
  return {
    track: withSegment(track, seg, points.toSpliced(i + 1, 0, point)),
    ref: { seg, i: i + 1 },
  }
}

/** Drops everything before the point; the point itself becomes the start. */
export const trimBefore = (track: Track, { seg, i }: PointRef): Track => ({
  ...track,
  segments: [track.segments[seg].slice(i), ...track.segments.slice(seg + 1)],
})

/** Drops everything after the point; the point itself becomes the end. */
export const trimAfter = (track: Track, { seg, i }: PointRef): Track => ({
  ...track,
  segments: [...track.segments.slice(0, seg), track.segments[seg].slice(0, i + 1)],
})

/** Both halves keep the split point, so no distance is lost. Waypoints stay with the first half. */
export function splitTrack(track: Track, ref: PointRef, color: string): [Track, Track] {
  return [
    { ...trimAfter(track, ref), name: `${track.name} (1)` },
    {
      ...trimBefore(track, ref),
      id: crypto.randomUUID(),
      name: `${track.name} (2)`,
      color,
      waypoints: [],
    },
  ]
}

const startTime = (t: Track) => Date.parse(t.segments[0]?.[0]?.time ?? '')

/** Joins `b` into `a` as separate segments, in time order when both have timestamps. */
export function mergeTracks(a: Track, b: Track): Track {
  const [first, second] = startTime(b) < startTime(a) ? [b, a] : [a, b]
  return {
    ...a,
    segments: [...first.segments, ...second.segments],
    waypoints: [...a.waypoints, ...b.waypoints],
  }
}

/** Timestamps would run backwards after reversing, so they are removed. */
export const reverseTrack = (track: Track): Track => ({
  ...track,
  segments: track.segments
    .map((points) => points.map(({ time: _time, ...p }) => p).reverse())
    .reverse(),
})

/** Douglas–Peucker: removes points closer than `tolerance` metres to the simplified line. */
export function simplifyTrack(track: Track, tolerance: number): Track {
  return {
    ...track,
    segments: track.segments.map((points) => {
      if (points.length < 3) return points
      const keep = new Set([0, points.length - 1])
      const stack: [number, number][] = [[0, points.length - 1]]
      while (stack.length) {
        const [from, to] = stack.pop()!
        let farthest = -1
        let max = tolerance
        for (let i = from + 1; i < to; i++) {
          const { dist } = projectOnSegment(points[i], points[from], points[to])
          if (dist > max) {
            max = dist
            farthest = i
          }
        }
        if (farthest > 0) {
          keep.add(farthest)
          stack.push([from, farthest], [farthest, to])
        }
      }
      return points.filter((_, i) => keep.has(i))
    }),
  }
}
