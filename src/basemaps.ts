interface Basemap {
  label: string
  provider: 'Mapy.com' | 'OpenTopoMap' | 'OpenStreetMap' | 'CyclOSM'
  /** Leaflet URL template. `{apikey}` is filled in for Mapy.com maps. */
  url: string
  retinaUrl?: string
  /** Deepest zoom the server has; beyond it tiles are enlarged. */
  maxNativeZoom: number
  attribution: string
}

const link = (href: string, text: string) => `<a href="${href}" target="_blank" rel="noreferrer">${text}</a>`
const OSM = `&copy; ${link('https://www.openstreetmap.org/copyright', 'OpenStreetMap contributors')}`

const mapy = (label: string, mapset: string, retina = false): Basemap => {
  const url = (size: string) => `https://api.mapy.com/v1/maptiles/${mapset}/${size}/{z}/{x}/{y}?apikey={apikey}`
  return {
    label,
    provider: 'Mapy.com',
    url: url('256'),
    retinaUrl: retina ? url('256@2x') : undefined,
    maxNativeZoom: 20,
    attribution: link('https://api.mapy.com/copyright', '&copy; Seznam.cz a.s. and others'),
  }
}

export const BASEMAPS = {
  outdoor: mapy('Outdoor', 'outdoor', true),
  basic: mapy('Basic', 'basic', true),
  aerial: mapy('Aerial', 'aerial'),
  winter: mapy('Winter', 'winter'),
  opentopomap: {
    label: 'OpenTopoMap',
    provider: 'OpenTopoMap',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    maxNativeZoom: 17,
    attribution: `Map data: ${OSM}, SRTM | Map style: &copy; ${link('https://opentopomap.org', 'OpenTopoMap')} (${link('https://creativecommons.org/licenses/by-sa/3.0/', 'CC-BY-SA')})`,
  },
  osm: {
    label: 'OpenStreetMap',
    provider: 'OpenStreetMap',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    maxNativeZoom: 19,
    attribution: OSM,
  },
  cyclosm: {
    label: 'CyclOSM (cycling)',
    provider: 'CyclOSM',
    url: 'https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png',
    maxNativeZoom: 20,
    attribution: `${link('https://www.cyclosm.org', 'CyclOSM')} | Map data: ${OSM}`,
  },
} satisfies Record<string, Basemap>

export type BasemapId = keyof typeof BASEMAPS

export const isBasemapId = (id: string | null): id is BasemapId => id !== null && Object.hasOwn(BASEMAPS, id)

export const getBasemap = (id: BasemapId): Basemap => BASEMAPS[id]

/** The map to show: Mapy.com maps can't load without a key, so OpenTopoMap stands in. */
export const usableBasemap = (id: BasemapId, apiKey: string): BasemapId =>
  getBasemap(id).provider === 'Mapy.com' && !apiKey ? 'opentopomap' : id
