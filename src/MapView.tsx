import L from 'leaflet'
import { useEffect, useRef, useState } from 'react'
import type { LatLon, PointRef, Track } from './types'

export type Mode = 'view' | 'edit' | 'draw'
export type Mapset = 'outdoor' | 'basic' | 'aerial' | 'winter'

/** More draggable handles than this are slow and overlap anyway. */
const MAX_HANDLES = 300

interface Props {
  apiKey: string
  mapset: Mapset
  tracks: Track[]
  selected?: Track
  mode: Mode
  point: PointRef | null
  hover: LatLon | null
  /** Zooms to these tracks each time a new object is passed. */
  fit: { ids: string[] } | null
  onSelectTrack: (id: string) => void
  onSelectPoint: (ref: PointRef) => void
  onMovePoint: (ref: PointRef, to: LatLon) => void
  onInsertPoint: (at: LatLon) => void
  onDrawPoint: (at: LatLon) => void
  onTileError: () => void
}

const toLatLon = ({ lat, lng }: L.LatLng): LatLon => ({
  lat: Number(lat.toFixed(7)),
  lon: Number(lng.toFixed(7)),
})
const toLeaflet = (p: LatLon): L.LatLngTuple => [p.lat, p.lon]

/** Mapy.com's terms require its linked logo on the map. */
const LogoControl = L.Control.extend({
  options: { position: 'bottomleft' },
  onAdd() {
    const link = L.DomUtil.create('a')
    link.href = 'https://mapy.com/'
    link.target = '_blank'
    link.rel = 'noreferrer'
    const img = L.DomUtil.create('img', 'mapy-logo', link)
    img.src = 'https://api.mapy.com/img/api/logo.svg'
    img.alt = 'Mapy.com'
    L.DomEvent.disableClickPropagation(link)
    return link
  },
})

export function MapView(props: Props) {
  const { apiKey, mapset, tracks, selected, mode, point, hover, fit } = props
  const container = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<L.Map | null>(null)
  const [tooManyHandles, setTooManyHandles] = useState(false)
  // Leaflet listeners outlive a render, so they read current props from here.
  const latest = useRef(props)
  latest.current = props

  useEffect(() => {
    const m = L.map(container.current!, { preferCanvas: true, maxZoom: 20 }).setView([49.82, 15.47], 8)
    m.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noreferrer">Leaflet</a>')
    L.control.scale({ imperial: false, position: 'bottomright' }).addTo(m)
    m.on('click', (e) => {
      if (latest.current.mode === 'draw') latest.current.onDrawPoint(toLatLon(e.latlng))
    })
    const resize = new ResizeObserver(() => m.invalidateSize())
    resize.observe(container.current!)
    setMap(m)
    return () => {
      resize.disconnect()
      m.remove()
      setMap(null)
    }
  }, [])

  useEffect(() => {
    if (!map || !apiKey) return
    // Only these two mapsets are published in high resolution.
    const retina = L.Browser.retina && (mapset === 'basic' || mapset === 'outdoor')
    const tiles = L.tileLayer(
      `https://api.mapy.com/v1/maptiles/${mapset}/${retina ? '256@2x' : '256'}/{z}/{x}/{y}?apikey={apikey}`,
      {
        apikey: encodeURIComponent(apiKey),
        maxZoom: 20,
        attribution:
          '<a href="https://api.mapy.com/copyright" target="_blank" rel="noreferrer">&copy; Seznam.cz a.s. and others</a>',
      } as L.TileLayerOptions,
    )
    tiles.once('tileerror', () => latest.current.onTileError())
    tiles.addTo(map)
    const logo = new LogoControl().addTo(map)
    return () => {
      tiles.remove()
      logo.remove()
    }
  }, [map, apiKey, mapset])

  // Track lines. Only tracks whose data or selection changed are redrawn.
  const drawn = useRef(new Map<string, { track: Track; active: boolean; layer: L.LayerGroup }>())
  useEffect(() => {
    if (!map) return
    const cache = drawn.current
    const wanted = new Set(tracks.filter((t) => t.visible).map((t) => t.id))
    for (const [id, entry] of cache) {
      if (!wanted.has(id)) {
        entry.layer.remove()
        cache.delete(id)
      }
    }
    for (const track of tracks) {
      if (!track.visible) continue
      const active = track.id === selected?.id
      const old = cache.get(track.id)
      if (old?.track === track && old.active === active) continue
      old?.layer.remove()

      const line = track.segments.map((s) => s.map(toLeaflet))
      const layer = L.layerGroup([
        L.polyline(line, { color: '#fff', weight: active ? 8 : 5, opacity: 0.8, interactive: false }),
        L.polyline(line, { color: track.color, weight: active ? 4 : 3 }).on('click', (e) => {
          if (latest.current.mode === 'view') latest.current.onSelectTrack(track.id)
          else if (latest.current.mode === 'edit' && active) latest.current.onInsertPoint(toLatLon(e.latlng))
        }),
        ...track.waypoints.map((w) => {
          const marker = L.circleMarker(toLeaflet(w), {
            radius: 6,
            color: '#fff',
            weight: 2,
            fillColor: track.color,
            fillOpacity: 1,
          })
          if (w.name) {
            // An element, not a string: Leaflet would render a string from the file as HTML.
            const label = document.createElement('span')
            label.textContent = w.name
            marker.bindTooltip(label)
          }
          return marker
        }),
      ]).addTo(map)
      cache.set(track.id, { track, active, layer })
    }
  }, [map, tracks, selected?.id])

  useEffect(() => {
    const cache = drawn.current
    return () => cache.clear()
  }, [map])

  // Draggable handles for the points currently in view.
  useEffect(() => {
    if (!map || !selected?.visible || mode === 'view') return
    const handles = L.layerGroup().addTo(map)
    const render = () => {
      handles.clearLayers()
      const bounds = map.getBounds().pad(0.05)
      const inView: PointRef[] = []
      selected.segments.forEach((points, seg) =>
        points.forEach((p, i) => {
          if (bounds.contains(toLeaflet(p))) inView.push({ seg, i })
        }),
      )
      const isSelected = (r: PointRef) => r.seg === point?.seg && r.i === point.i
      const tooMany = inView.length > MAX_HANDLES
      setTooManyHandles(tooMany)
      for (const ref of tooMany ? inView.filter(isSelected) : inView) {
        const points = selected.segments[ref.seg]
        const active = isSelected(ref)
        const marker = L.marker(toLeaflet(points[ref.i]), {
          draggable: true,
          keyboard: false,
          zIndexOffset: active ? 1000 : 0,
          icon: L.divIcon({ className: `handle${active ? ' active' : ''}`, iconSize: [24, 24] }),
        })
        let preview: L.Polyline | undefined
        marker
          .on('click', () => latest.current.onSelectPoint(ref))
          .on('dragstart', () => {
            preview = L.polyline([], { color: selected.color, weight: 3, dashArray: '5 6' }).addTo(handles)
          })
          .on('drag', () =>
            preview?.setLatLngs([
              ...points.slice(Math.max(0, ref.i - 1), ref.i).map(toLeaflet),
              marker.getLatLng(),
              ...points.slice(ref.i + 1, ref.i + 2).map(toLeaflet),
            ]),
          )
          .on('dragend', () => latest.current.onMovePoint(ref, toLatLon(marker.getLatLng())))
          .addTo(handles)
      }
    }
    render()
    map.on('moveend', render)
    return () => {
      map.off('moveend', render)
      handles.remove()
      setTooManyHandles(false)
    }
  }, [map, selected, mode, point])

  useEffect(() => {
    if (!map || mode !== 'draw') return
    map.doubleClickZoom.disable()
    map.getContainer().classList.add('drawing')
    return () => {
      map.doubleClickZoom.enable()
      map.getContainer().classList.remove('drawing')
    }
  }, [map, mode])

  useEffect(() => {
    if (!map || !hover) return
    const marker = L.circleMarker(toLeaflet(hover), {
      radius: 7,
      color: '#fff',
      weight: 3,
      fillColor: '#111',
      fillOpacity: 1,
      interactive: false,
    }).addTo(map)
    return () => {
      marker.remove()
    }
  }, [map, hover])

  useEffect(() => {
    if (!map || !fit) return
    const bounds = L.latLngBounds([])
    for (const t of latest.current.tracks) {
      if (!fit.ids.includes(t.id)) continue
      for (const p of [...t.segments.flat(), ...t.waypoints]) bounds.extend(toLeaflet(p))
    }
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 })
  }, [map, fit])

  return (
    <div className="map-wrap">
      <div ref={container} className="map" />
      {tooManyHandles && (
        <p className="map-hint">Zoom in to drag points, or pick one in the elevation profile</p>
      )}
      {mode === 'draw' && !tooManyHandles && (
        <p className="map-hint">Click the map to add points at the end of the track</p>
      )}
    </div>
  )
}
