import type { Track, TrackPoint, Waypoint } from './types'

const GPX_NS = 'http://www.topografix.com/GPX/1/1'
const COLORS = ['#d6246e', '#1f5fd6', '#7b2fbf', '#c2410c', '#0b7285', '#111827']

export const trackColor = (index: number) => COLORS[index % COLORS.length]

const childrenNamed = (el: Element, name: string) =>
  [...el.children].filter((c) => c.localName === name)

const childText = (el: Element, name: string) =>
  childrenNamed(el, name)[0]?.textContent?.trim() || undefined

/** Serializes children not listed in `skip`; elements from the GPX namespace lose their redundant xmlns. */
function rawChildren(el: Element, skip: string[]): string | undefined {
  const serializer = new XMLSerializer()
  const xml = [...el.children]
    .filter((c) => !skip.includes(c.localName))
    .map((c) => serializer.serializeToString(c))
    .join('')
    .replace(/ xmlns="http:\/\/www\.topografix\.com\/GPX\/1\/[01]"/g, '')
  return xml || undefined
}

function coords(el: Element) {
  const lat = parseFloat(el.getAttribute('lat') ?? '')
  const lon = parseFloat(el.getAttribute('lon') ?? '')
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null
}

function parsePoints(parent: Element, tag: string): TrackPoint[] {
  return childrenNamed(parent, tag).flatMap((el) => {
    const position = coords(el)
    if (!position) return []
    const point: TrackPoint = position
    const ele = parseFloat(childText(el, 'ele') ?? '')
    if (Number.isFinite(ele)) point.ele = ele
    const time = childText(el, 'time')
    if (time) point.time = time
    const extra = rawChildren(el, ['ele', 'time'])
    if (extra) point.extra = extra
    return [point]
  })
}

/** Reads every track and route in a GPX file. File-level waypoints go to the first one. */
export function parseGpx(xml: string, fileName: string, colorOffset = 0): Track[] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  const root = doc.documentElement
  if (doc.getElementsByTagName('parsererror').length) throw new Error('not valid XML')
  if (root.localName !== 'gpx') throw new Error('not a GPX file')

  const metadata = childrenNamed(root, 'metadata')[0] ?? root
  const fallbackName = childText(metadata, 'name') ?? fileName.replace(/\.gpx$/i, '')

  const waypoints: Waypoint[] = childrenNamed(root, 'wpt').flatMap((el) => {
    const position = coords(el)
    return position ? [{ ...position, name: childText(el, 'name'), extra: rawChildren(el, []) }] : []
  })

  const sources = [
    ...childrenNamed(root, 'trk').map((el) => ({
      el,
      segments: childrenNamed(el, 'trkseg').map((seg) => parsePoints(seg, 'trkpt')),
    })),
    ...childrenNamed(root, 'rte').map((el) => ({ el, segments: [parsePoints(el, 'rtept')] })),
  ]

  const tracks = sources
    .map(({ el, segments }) => ({
      name: childText(el, 'name') ?? fallbackName,
      extra: rawChildren(el, ['name', 'trkseg', 'rtept']),
      segments: segments.filter((s) => s.length > 0),
    }))
    .filter((t) => t.segments.length > 0)

  if (!tracks.length) {
    if (!waypoints.length) throw new Error('no tracks, routes or waypoints inside')
    tracks.push({ name: fallbackName, extra: undefined, segments: [] })
  }

  return tracks.map((t, i) => ({
    ...t,
    id: crypto.randomUUID(),
    color: trackColor(colorOffset + i),
    visible: true,
    waypoints: i === 0 ? waypoints : [],
  }))
}

const escapeXml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function serializeGpx(tracks: Track[]): string {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<gpx version="1.1" creator="gpx-viewer" xmlns="${GPX_NS}">`,
  ]
  for (const w of tracks.flatMap((t) => t.waypoints)) {
    lines.push(`  <wpt lat="${w.lat}" lon="${w.lon}">${w.extra ?? ''}</wpt>`)
  }
  for (const t of tracks) {
    if (!t.segments.length) continue
    lines.push('  <trk>', `    <name>${escapeXml(t.name)}</name>${t.extra ?? ''}`)
    for (const segment of t.segments) {
      lines.push('    <trkseg>')
      for (const p of segment) {
        const ele = p.ele === undefined ? '' : `<ele>${p.ele}</ele>`
        const time = p.time ? `<time>${escapeXml(p.time)}</time>` : ''
        lines.push(`      <trkpt lat="${p.lat}" lon="${p.lon}">${ele}${time}${p.extra ?? ''}</trkpt>`)
      }
      lines.push('    </trkseg>')
    }
    lines.push('  </trk>')
  }
  lines.push('</gpx>', '')
  return lines.join('\n')
}

export function downloadGpx(tracks: Track[], name: string) {
  const url = URL.createObjectURL(new Blob([serializeGpx(tracks)], { type: 'application/gpx+xml' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${name.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'track'}.gpx`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
