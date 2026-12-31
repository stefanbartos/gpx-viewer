import { describe, expect, it } from 'vitest'
import * as edit from './edit'
import { distance, stats } from './geo'
import type { Track, TrackPoint } from './types'

const at = (n: number, ele?: number): TrackPoint => ({
  lat: 50 + n / 1000,
  lon: 15,
  ele,
  time: new Date(Date.UTC(2026, 0, 1, 8, n)).toISOString(),
})
const track = (...segments: TrackPoint[][]): Track => ({
  id: 'a', name: 'A', color: '#000', visible: true, segments, waypoints: [{ lat: 1, lon: 1 }],
})
const lats = (t: Track) => t.segments.map((s) => s.map((p) => Math.round((p.lat - 50) * 1000)))

describe('stats', () => {
  it('measures distance, skipping gaps between segments', () => {
    expect(distance({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })).toBeCloseTo(111_195, -1)
    const s = stats(track([at(0), at(1)], [at(5), at(6)]))
    expect(s.distance).toBeCloseTo(222.4, 0)
    expect(s.duration).toBe(2 * 60_000)
    expect(s.ascent).toBeUndefined()
  })
  it('ignores elevation noise', () => {
    const s = stats(track([at(0, 100), at(1, 102), at(2, 99), at(3, 120), at(4, 90)]))
    expect([s.ascent, s.descent, s.minEle, s.maxEle]).toEqual([20, 30, 90, 120])
  })
})

describe('editing', () => {
  const t = track([at(0, 0), at(1, 10), at(2, 20)], [at(5), at(6)])

  it('moves and deletes points without touching the original', () => {
    expect(edit.movePoint(t, { seg: 0, i: 1 }, { lat: 1, lon: 2 }).segments[0][1]).toMatchObject({ lat: 1, lon: 2, ele: 10 })
    expect(lats(edit.deletePoint(t, { seg: 0, i: 1 }))).toEqual([[0, 2], [5, 6]])
    expect(lats(edit.deletePoint(track([at(0)], [at(1)]), { seg: 0, i: 0 }))).toEqual([[1]])
    expect(lats(t)).toEqual([[0, 1, 2], [5, 6]])
  })
  it('inserts on the nearest stretch with interpolated values', () => {
    const { track: next, ref } = edit.insertPoint(t, { lat: 50.0015, lon: 15.0001 })!
    expect(ref).toEqual({ seg: 0, i: 2 })
    expect(next.segments[0][2]).toMatchObject({ lon: 15, ele: 15, time: '2026-01-01T08:01:30.000Z' })
  })
  it('trims and splits at a point', () => {
    expect(lats(edit.trimBefore(t, { seg: 0, i: 1 }))).toEqual([[1, 2], [5, 6]])
    expect(lats(edit.trimAfter(t, { seg: 0, i: 1 }))).toEqual([[0, 1]])
    const [a, b] = edit.splitTrack(t, { seg: 0, i: 1 }, '#fff')
    expect(lats(a)).toEqual([[0, 1]])
    expect(lats(b)).toEqual([[1, 2], [5, 6]])
    expect(stats(a).distance + stats(b).distance).toBeCloseTo(stats(t).distance)
    expect(a.id).not.toBe(b.id)
  })
  it('merges in time order, keeping the selected track identity', () => {
    const merged = edit.mergeTracks(track([at(5), at(6)]), { ...track([at(0), at(1)]), id: 'b' })
    expect(merged.id).toBe('a')
    expect(lats(merged)).toEqual([[0, 1], [5, 6]])
    expect(merged.waypoints).toHaveLength(2)
  })
  it('reverses and drops timestamps', () => {
    const r = edit.reverseTrack(t)
    expect(lats(r)).toEqual([[6, 5], [2, 1, 0]])
    expect(r.segments.flat().every((p) => !('time' in p))).toBe(true)
  })
  it('simplifies straight stretches but keeps corners', () => {
    const corner = { lat: 50.002, lon: 15.01 }
    const s = edit.simplifyTrack(track([at(0), at(1), at(2), corner]), 5)
    expect(s.segments[0]).toHaveLength(3)
  })
})
