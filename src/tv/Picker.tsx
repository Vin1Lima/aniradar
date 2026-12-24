import { useCallback, useEffect, useState } from 'react'
import { useTv } from './tv'

const labelOf = (el: HTMLSelectElement) => el.getAttribute('aria-label') ?? 'Escolher'

/** A lista grande que abre no lugar da lista do <select>. */
export default function Picker() {
  const { focus, keys } = useTv()
  const [select, setSelect] = useState<HTMLSelectElement | null>(null)

  useEffect(() => {
    focus.onSelect = setSelect
  }, [focus])

  const close = useCallback(() => {
    select?.focus()
    setSelect(null)
  }, [select])

  useEffect(() => {
    if (!select) return
    focus.ensure()
    return keys.push((key) => {
      if (key !== 'back') return false
      close()
      return true
    })
  }, [select, keys, focus, close])

  if (!select) return null
  const options = Array.prototype.slice.call(select.options) as HTMLOptionElement[]
  const choose = (value: string) => {
    close()
    if (value === select.value) return
    select.value = value
    // o React ouve o "change" que sobe pela página
    select.dispatchEvent(new Event('change', { bubbles: true }))
  }
  return (
    <div className="tv-dim">
      <div className="tv-picker" role="dialog" aria-label={labelOf(select)} data-scope>
        <h2>{labelOf(select)}</h2>
        <div className="tv-picker-list" data-scroll>
          {options.map((o) => (
            <button key={o.value} aria-pressed={o.selected} {...(o.selected ? { 'data-focus': true } : {})} onClick={() => choose(o.value)}>
              {o.text}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
