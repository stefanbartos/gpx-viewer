import { expect, it } from 'vitest'
import { isBasemapId, usableBasemap } from './basemaps'

it('falls back to OpenTopoMap only for Mapy.com maps without a key', () => {
  expect(usableBasemap('outdoor', '')).toBe('opentopomap')
  expect(usableBasemap('outdoor', 'key')).toBe('outdoor')
  expect(usableBasemap('osm', '')).toBe('osm')
})

it('rejects unknown stored ids', () => {
  expect(isBasemapId('cyclosm')).toBe(true)
  expect(isBasemapId('toString')).toBe(false)
  expect(isBasemapId(null)).toBe(false)
})
