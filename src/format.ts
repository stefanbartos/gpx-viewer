export const formatDistance = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 100_000 ? 2 : 1)} km`)

export const formatMetres = (m?: number) => (m === undefined ? '–' : `${Math.round(m).toLocaleString('en')} m`)

export function formatDuration(ms?: number) {
  if (ms === undefined) return '–'
  const minutes = Math.round(ms / 60_000)
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')} h`
}
