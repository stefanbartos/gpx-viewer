import { describe, expect, it } from 'vitest'
import { parseGpx, serializeGpx } from './gpx'

const SAMPLE = `<?xml version="1.0"?>
<gpx version="1.1" creator="x" xmlns="http://www.topografix.com/GPX/1/1"
  xmlns:tpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
  <wpt lat="50.1" lon="15.1"><ele>700</ele><name>Hut &amp; beer</name><sym>Lodge</sym></wpt>
  <trk><name>Sněžka &lt;1&gt;</name><type>hiking</type>
    <trkseg>
      <trkpt lat="50.0" lon="15.0"><ele>600.5</ele><time>2026-07-01T08:00:00Z</time>
        <extensions><tpx:TrackPointExtension><tpx:hr>120</tpx:hr></tpx:TrackPointExtension></extensions></trkpt>
      <trkpt lat="bad" lon="15.0"/>
      <trkpt lat="50.001" lon="15.0"/>
    </trkseg>
    <trkseg/>
  </trk>
  <rte><rtept lat="1" lon="2"/><rtept lat="1.1" lon="2"/></rte>
</gpx>`

describe('gpx', () => {
  it('reads tracks, routes and waypoints', () => {
    const [track, route] = parseGpx(SAMPLE, 'trip.gpx')
    expect(track.name).toBe('Sněžka <1>')
    expect(track.segments).toHaveLength(1)
    expect(track.segments[0]).toHaveLength(2)
    expect(track.segments[0][0]).toMatchObject({ lat: 50, lon: 15, ele: 600.5, time: '2026-07-01T08:00:00Z' })
    expect(track.waypoints[0].name).toBe('Hut & beer')
    expect(route.name).toBe('trip')
    expect(route.segments[0]).toHaveLength(2)
  })

  it('round-trips without losing extensions or metadata', () => {
    const strip = (xml: string) => parseGpx(xml, 'trip.gpx').map(({ id: _id, ...t }) => t)
    const xml = serializeGpx(parseGpx(SAMPLE, 'trip.gpx'))
    expect(strip(xml)).toEqual(strip(SAMPLE))
    expect(xml).toContain('<type>hiking</type>')
    expect(xml).toContain('<sym>Lodge</sym>')
    const doc = new DOMParser().parseFromString(xml, 'application/xml')
    const hr = doc.getElementsByTagNameNS('http://www.garmin.com/xmlschemas/TrackPointExtension/v1', 'hr')
    expect(hr[0].textContent).toBe('120')
  })

  it('rejects files that are not usable GPX', () => {
    expect(() => parseGpx('<gpx', 'a.gpx')).toThrow('not valid XML')
    expect(() => parseGpx('<kml/>', 'a.gpx')).toThrow('not a GPX file')
    expect(() => parseGpx('<gpx/>', 'a.gpx')).toThrow('no tracks')
  })
})
