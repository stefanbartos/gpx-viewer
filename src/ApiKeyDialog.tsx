import { useEffect, useRef } from 'react'

interface Props {
  apiKey: string
  hasBuiltIn: boolean
  onSave: (key: string) => void
  onClose: () => void
}

/** Mounted only while open. */
export function ApiKeyDialog({ apiKey, hasBuiltIn, onSave, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const element = dialog.current!
    if (!element.open) element.showModal()
    input.current?.focus()
  }, [])

  return (
    <dialog ref={dialog} aria-labelledby="key-title" onClose={onClose}>
      <h1 id="key-title">Mapy.com API key</h1>
      <p>
        {hasBuiltIn
          ? 'The map already works with the key built into this site. To use your own instead, sign in'
          : 'The map background needs a free key. Sign in'} at{' '}
        <a href="https://developer.mapy.com/account/" target="_blank" rel="noreferrer">
          developer.mapy.com
        </a>
        , create a project and copy its key here.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onSave(input.current!.value.trim())
          dialog.current!.close()
        }}
      >
        <label htmlFor="key">API key</label>
        <input id="key" ref={input} defaultValue={apiKey} autoComplete="off" spellCheck={false} />
        <p className="muted">Stored only in this browser and sent only to Mapy.com.{hasBuiltIn && ' Leave empty to use the built-in key.'}</p>
        <div className="row end">
          <button type="button" onClick={() => dialog.current!.close()}>
            Cancel
          </button>
          <button type="submit" className="primary">
            Save key
          </button>
        </div>
      </form>
    </dialog>
  )
}
