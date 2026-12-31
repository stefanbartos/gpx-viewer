export interface LatLon {
  lat: number
  lon: number
}

export interface TrackPoint extends LatLon {
  ele?: number
  /** ISO timestamp exactly as it appeared in the file. */
  time?: string
  /** Raw XML of child elements we don't interpret (heart rate, cadence…), kept so export is lossless. */
  extra?: string
}

export interface Waypoint extends LatLon {
  name?: string
  /** Raw XML of all child elements, name included. */
  extra?: string
}

export interface Track {
  id: string
  name: string
  color: string
  visible: boolean
  segments: TrackPoint[][]
  waypoints: Waypoint[]
  extra?: string
}

/** Address of one point inside a track. */
export interface PointRef {
  seg: number
  i: number
}
