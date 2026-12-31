import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiKeyDialog } from './ApiKeyDialog'
import { BASEMAPS, getBasemap, isBasemapId, usableBasemap, type BasemapId } from './basemaps'
import * as edit from './edit'
import { ElevationProfile } from './ElevationProfile'
import { formatDistance, formatDuration, formatMetres } from './format'
import { stats } from './geo'
import { downloadGpx, parseGpx, trackColor } from './gpx'
import { MapView, type Mode } from './MapView'
import type { PointRef, Track } from './types'
import { useTracks } from './useTracks'

const KEY_STORAGE = 'mapy-api-key'
/** Key shipped with the build. A key the user enters in the app takes precedence. */
const BUILT_IN_KEY: string = import.meta.env.VITE_MAPY_API_KEY || ''
const SIMPLIFY_TOLERANCE = 5

const BASEMAP_STORAGE = 'basemap'

function readStorage(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

const basemapOptions = (mapy: boolean) =>
  (Object.keys(BASEMAPS) as BasemapId[])
    .filter((id) => (getBasemap(id).provider === 'Mapy.com') === mapy)
    .map((id) => (
      <option key={id} value={id}>
        {getBasemap(id).label}
      </option>
    ))

/** Commits once, when the picker closes. React's onChange fires on every drag inside the picker. */
function ColorInput({ color, onCommit }: { color: string; onCommit: (color: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const commit = useRef(onCommit)
  commit.current = onCommit
  useEffect(() => {
    const element = input.current!
    const listener = () => commit.current(element.value)
    element.addEventListener('change', listener)
    return () => element.removeEventListener('change', listener)
  }, [])
  return <input ref={input} type="color" aria-label="Track color" defaultValue={color} />
}

export function App() {
  const [message, setMessage] = useState<string | null>(null)
  const { tracks, loaded, canUndo, canRedo, change, undo, redo } = useTracks(setMessage)
  const [ownKey, setOwnKey] = useState(() => readStorage(KEY_STORAGE) ?? '')
  const apiKey = ownKey || BUILT_IN_KEY
  const [keyDialog, setKeyDialog] = useState(false)
  const [chosenBasemap, setChosenBasemap] = useState<BasemapId>(() => {
    const stored = readStorage(BASEMAP_STORAGE)
    return isBasemapId(stored) ? stored : 'outdoor'
  })
  const basemap = usableBasemap(chosenBasemap, apiKey)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>('view')
  const [pointState, setPoint] = useState<PointRef | null>(null)
  const [hoverRef, setHoverRef] = useState<PointRef | null>(null)
  const [fit, setFit] = useState<{ ids: string[] } | null>(null)
  const [dragging, setDragging] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const selected = tracks.find((t) => t.id === selectedId)
  // Undo and other edits can remove the point a ref addresses.
  const resolve = (ref: PointRef | null) => (ref && selected?.segments[ref.seg]?.[ref.i]) ?? null
  const point = resolve(pointState) ? pointState : null
  const hover = resolve(hoverRef)
  const allStats = useMemo(() => new Map(tracks.map((t) => [t.id, stats(t)])), [tracks])
  const selectedStats = selected && allStats.get(selected.id)

  const select = useCallback((id: string | null, nextMode: Mode = 'view') => {
    setSelectedId(id)
    setMode(nextMode)
    setPoint(null)
    setHoverRef(null)
  }, [])

  const update = (next: Track) => change((all) => all.map((t) => (t.id === next.id ? next : t)))

  // Show everything once, when the stored tracks arrive.
  const shown = useRef(false)
  useEffect(() => {
    if (!loaded || shown.current) return
    shown.current = true
    if (tracks.length) setFit({ ids: tracks.map((t) => t.id) })
  }, [loaded, tracks])

  async function importFiles(files: Iterable<File>) {
    const imported: Track[] = []
    const errors: string[] = []
    for (const file of files) {
      try {
        imported.push(...parseGpx(await file.text(), file.name, tracks.length + imported.length))
      } catch (error) {
        errors.push(`${file.name}: ${error instanceof Error ? error.message : 'could not be read'}`)
      }
    }
    setMessage(errors.length ? `Not imported. ${errors.join('; ')}` : null)
    if (!imported.length) return
    change((all) => [...all, ...imported])
    select(imported[0].id)
    setFit({ ids: imported.map((t) => t.id) })
  }

  function newTrack() {
    const track: Track = {
      id: crypto.randomUUID(),
      name: 'New track',
      color: trackColor(tracks.length),
      visible: true,
      segments: [],
      waypoints: [],
    }
    change((all) => [...all, track])
    select(track.id, 'draw')
  }

  function removePoint() {
    if (!selected || !point) return
    update(edit.deletePoint(selected, point))
    setPoint(null)
  }

  function split() {
    if (!selected || !point) return
    const [first, second] = edit.splitTrack(selected, point, trackColor(tracks.length))
    change((all) => all.flatMap((t) => (t.id === selected.id ? [first, second] : [t])))
    setPoint(null)
  }

  function merge(otherId: string) {
    const other = tracks.find((t) => t.id === otherId)
    if (!selected || !other) return
    const merged = edit.mergeTracks(selected, other)
    change((all) => all.filter((t) => t.id !== otherId).map((t) => (t.id === merged.id ? merged : t)))
    setPoint(null)
  }

  function simplify() {
    if (!selected || !selectedStats) return
    const next = edit.simplifyTrack(selected, SIMPLIFY_TOLERANCE)
    const count = next.segments.reduce((n, s) => n + s.length, 0)
    const removed = selectedStats.points - count
    if (removed) update(next)
    setPoint(null)
    setMessage(
      removed
        ? `Removed ${removed.toLocaleString('en')} of ${selectedStats.points.toLocaleString('en')} points. The line moved by at most ${SIMPLIFY_TOLERANCE} m.`
        : 'Nothing to simplify.',
    )
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLElement && e.target.closest('input, select, dialog')) return
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      if (e.shiftKey) redo()
      else undo()
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && point && mode !== 'view') {
      e.preventDefault()
      removePoint()
    } else if (e.key === 'Escape') {
      setMode('view')
      setPoint(null)
    }
  }
  const keyHandler = useRef(onKeyDown)
  keyHandler.current = onKeyDown
  useEffect(() => {
    const listener = (e: KeyboardEvent) => keyHandler.current(e)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  const toggleMode = (next: Mode) => {
    setMode(mode === next ? 'view' : next)
    setPoint(null)
  }

  return (
    <div
      className="app"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        void importFiles([...e.dataTransfer.files])
      }}
    >
      <aside>
        <header>
          <h1>GPX viewer</h1>
          <div className="row">
            <button className="primary" onClick={() => fileInput.current!.click()}>
              Import GPX
            </button>
            <button onClick={newTrack}>Draw new</button>
            <button disabled={!tracks.length} onClick={() => downloadGpx(tracks, 'all-tracks')}>
              Export all
            </button>
          </div>
          <div className="row">
            <button disabled={!canUndo} onClick={undo}>
              Undo
            </button>
            <button disabled={!canRedo} onClick={redo}>
              Redo
            </button>
            <button onClick={() => setKeyDialog(true)}>API key</button>
          </div>
          <input
            ref={fileInput}
            type="file"
            accept=".gpx,application/gpx+xml"
            multiple
            hidden
            onChange={(e) => {
              const files = [...(e.target.files ?? [])]
              e.target.value = '' // lets the same file be picked again
              void importFiles(files)
            }}
          />
        </header>
        {loaded && !tracks.length && (
          <p className="muted empty">No tracks yet. Import GPX files or drop them anywhere on this page.</p>
        )}
        <ul className="tracks">
          {tracks.map((t) => (
            <li key={t.id} className={t.id === selectedId ? 'current' : undefined}>
              <input
                type="checkbox"
                checked={t.visible}
                aria-label={`Show ${t.name}`}
                onChange={(e) => update({ ...t, visible: e.target.checked })}
              />
              <button
                className="track"
                aria-pressed={t.id === selectedId}
                onClick={() => {
                  select(t.id)
                  setFit({ ids: [t.id] })
                }}
              >
                <span className="swatch" style={{ background: t.color }} />
                <span className="name">{t.name}</span>
                <span className="muted">{formatDistance(allStats.get(t.id)!.distance)}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <main>
        {message && (
          <div className="message" role="status">
            <span>{message}</span>
            <button onClick={() => setMessage(null)}>Dismiss</button>
          </div>
        )}
        <div className="map-area">
          <MapView
            apiKey={apiKey}
            basemap={basemap}
            tracks={tracks}
            selected={selected}
            mode={mode}
            point={point}
            hover={hover}
            fit={fit}
            onSelectTrack={select}
            onSelectPoint={setPoint}
            onMovePoint={(ref, to) => {
              if (!selected) return
              update(edit.movePoint(selected, ref, to))
              setPoint(ref)
            }}
            onInsertPoint={(at) => {
              const result = selected && edit.insertPoint(selected, at)
              if (!result) return
              update(result.track)
              setPoint(result.ref)
            }}
            onDrawPoint={(at) => selected && update(edit.appendPoint(selected, at))}
            onTileError={() => {
              const { provider } = getBasemap(basemap)
              setMessage(
                `Some ${provider} tiles did not load. Check your connection${provider === 'Mapy.com' ? ' and the API key' : ' or try another map'}.`,
              )
            }}
          />
          <select
            className="basemap"
            aria-label="Base map"
            value={basemap}
            onChange={(e) => {
              const id = e.target.value as BasemapId
              setChosenBasemap(id)
              setMessage(null)
              try {
                localStorage.setItem(BASEMAP_STORAGE, id)
              } catch {
                // The choice just won't be remembered.
              }
            }}
          >
            <optgroup label={apiKey ? 'Mapy.com' : 'Mapy.com (needs API key)'} disabled={!apiKey}>
              {basemapOptions(true)}
            </optgroup>
            <optgroup label="Other maps">{basemapOptions(false)}</optgroup>
          </select>
        </div>

        {selected && selectedStats && (
          <section className="details" aria-label="Selected track">
            <div className="row">
              <ColorInput
                key={`color-${selected.id}-${selected.color}`}
                color={selected.color}
                onCommit={(color) => update({ ...selected, color })}
              />
              <input
                className="name-input"
                aria-label="Track name"
                key={`name-${selected.id}-${selected.name}`}
                defaultValue={selected.name}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                onBlur={(e) => {
                  const name = e.target.value.trim()
                  if (!name) e.target.value = selected.name
                  else if (name !== selected.name) update({ ...selected, name })
                }}
              />
              <button aria-pressed={mode === 'edit'} onClick={() => toggleMode('edit')}>
                Edit points
              </button>
              <button aria-pressed={mode === 'draw'} onClick={() => toggleMode('draw')}>
                Extend
              </button>
              <button onClick={() => update(edit.reverseTrack(selected))} title="Also removes timestamps">
                Reverse
              </button>
              <button onClick={simplify}>Simplify</button>
              {tracks.length > 1 && (
                <select aria-label="Merge with another track" value="" onChange={(e) => merge(e.target.value)}>
                  <option value="" disabled>
                    Merge with…
                  </option>
                  {tracks
                    .filter((t) => t.id !== selected.id)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </select>
              )}
              <button onClick={() => downloadGpx([selected], selected.name)}>Export GPX</button>
              <button
                className="danger"
                onClick={() => {
                  change((all) => all.filter((t) => t.id !== selected.id))
                  select(null)
                }}
              >
                Delete
              </button>
            </div>

            {mode === 'edit' && (
              <div className="row point-tools">
                {point ? (
                  <>
                    <span className="muted">Selected point:</span>
                    <button onClick={removePoint}>Delete point</button>
                    <button onClick={split}>Split here</button>
                    <button
                      onClick={() => {
                        update(edit.trimBefore(selected, point))
                        setPoint(null)
                      }}
                    >
                      Cut everything before
                    </button>
                    <button
                      onClick={() => {
                        update(edit.trimAfter(selected, point))
                        setPoint(null)
                      }}
                    >
                      Cut everything after
                    </button>
                  </>
                ) : (
                  <span className="muted">
                    Drag a point to move it, click the line to add one, or select one on the map or profile.
                  </span>
                )}
              </div>
            )}

            <dl className="stats">
              {(
                [
                  ['Distance', formatDistance(selectedStats.distance)],
                  ['Ascent', formatMetres(selectedStats.ascent)],
                  ['Descent', formatMetres(selectedStats.descent)],
                  ['Lowest', formatMetres(selectedStats.minEle)],
                  ['Highest', formatMetres(selectedStats.maxEle)],
                  ['Elapsed', formatDuration(selectedStats.duration)],
                  ['Points', selectedStats.points.toLocaleString('en')],
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>

            <ElevationProfile
              key={selected.id}
              track={selected}
              point={point}
              onHover={setHoverRef}
              onSelect={(ref) => {
                if (mode !== 'edit') setMode('edit')
                setPoint(ref)
              }}
            />
          </section>
        )}
      </main>

      {dragging && <div className="drop">Drop GPX files to import</div>}
      {keyDialog && (
        <ApiKeyDialog
          apiKey={ownKey}
          hasBuiltIn={BUILT_IN_KEY !== ''}
          onClose={() => setKeyDialog(false)}
          onSave={(key) => {
            setOwnKey(key)
            setMessage(null)
            try {
              if (key) localStorage.setItem(KEY_STORAGE, key)
              else localStorage.removeItem(KEY_STORAGE)
            } catch {
              setMessage('The key works for this visit only, because browser storage is unavailable.')
            }
          }}
        />
      )}
    </div>
  )
}
