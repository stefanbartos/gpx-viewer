import { useCallback, useEffect, useReducer, useRef } from 'react'
import { loadTracks, saveTracks } from './db'
import type { Track } from './types'

interface History {
  loaded: boolean
  past: Track[][]
  present: Track[]
  future: Track[][]
}

type Action =
  | { type: 'load'; tracks: Track[] }
  | { type: 'change'; update: (tracks: Track[]) => Track[] }
  | { type: 'undo' }
  | { type: 'redo' }

const MAX_UNDO = 100

export function historyReducer(state: History, action: Action): History {
  const { past, present, future } = state
  switch (action.type) {
    case 'load':
      // Anything added while storage was loading goes after the stored tracks.
      return { ...state, loaded: true, past: [], future: [], present: [...action.tracks, ...present] }
    case 'change': {
      const next = action.update(present)
      if (next === present) return state
      return { ...state, past: [...past, present].slice(-MAX_UNDO), present: next, future: [] }
    }
    case 'undo':
      if (!past.length) return state
      return { ...state, past: past.slice(0, -1), present: past[past.length - 1], future: [present, ...future] }
    case 'redo':
      if (!future.length) return state
      return { ...state, past: [...past, present], present: future[0], future: future.slice(1) }
  }
}

/** The track list with undo/redo, mirrored to IndexedDB. */
export function useTracks(onStorageError: (message: string) => void) {
  const [state, dispatch] = useReducer(historyReducer, { loaded: false, past: [], present: [], future: [] })
  const saved = useRef<Track[]>([])
  const reportError = useRef(onStorageError)
  reportError.current = onStorageError

  useEffect(() => {
    let cancelled = false
    loadTracks().then(
      (tracks) => {
        if (cancelled) return
        saved.current = tracks
        dispatch({ type: 'load', tracks })
      },
      () => reportError.current('Browser storage is unavailable. Export your tracks before closing the page.'),
    )
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!state.loaded || saved.current === state.present) return
    const previous = saved.current
    saved.current = state.present
    saveTracks(previous, state.present).catch(() =>
      reportError.current('Could not save to browser storage. Export your tracks before closing the page.'),
    )
  }, [state.loaded, state.present])

  return {
    tracks: state.present,
    loaded: state.loaded,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    change: useCallback((update: (tracks: Track[]) => Track[]) => dispatch({ type: 'change', update }), []),
    undo: useCallback(() => dispatch({ type: 'undo' }), []),
    redo: useCallback(() => dispatch({ type: 'redo' }), []),
  }
}
