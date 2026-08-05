import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import type { LocationSuggestion, PlaceQuery } from '../types/restaurant'
import { fetchLocationSuggestions } from '../services/places'

interface SearchBarProps {
  suggestions: string[]
  loading: boolean
  onSearch: (query: PlaceQuery) => void
  initialQuery?: string
  activeQuery?: string | null
}

export function SearchBar({
  suggestions,
  loading,
  onSearch,
  initialQuery = '',
  activeQuery = null,
}: SearchBarProps) {
  const [query, setQuery] = useState(initialQuery)
  const [predictions, setPredictions] = useState<LocationSuggestion[]>([])
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(-1)
  const [suggesting, setSuggesting] = useState(false)
  const [resolving, setResolving] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const listId = useId()
  const busy = loading || resolving

  useEffect(() => {
    if (activeQuery) setQuery(activeQuery)
  }, [activeQuery])

  useEffect(() => {
    const trimmed = query.trim()
    if (trimmed.length < 2) {
      setPredictions([])
      setSuggesting(false)
      return
    }

    let cancelled = false
    const timer = window.setTimeout(() => {
      setSuggesting(true)
      void fetchLocationSuggestions(trimmed)
        .then((items) => {
          if (cancelled) return
          setPredictions(items)
          setHighlight(-1)
        })
        .catch(() => {
          if (!cancelled) setPredictions([])
        })
        .finally(() => {
          if (!cancelled) setSuggesting(false)
        })
    }, 280)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [query])

  useEffect(() => {
    function handlePointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [])

  async function resolveAndSearch(rawQuery: string, preferred?: LocationSuggestion) {
    const trimmed = rawQuery.trim()
    if (!trimmed) return

    setOpen(false)
    setResolving(true)
    try {
      if (preferred?.placeId) {
        setQuery(preferred.primaryText)
        onSearch({
          query: trimmed,
          placeId: preferred.placeId,
          locationName: preferred.primaryText,
        })
        return
      }

      // Always refresh autocomplete on submit so arbitrary addresses get a placeId.
      const fresh = await fetchLocationSuggestions(trimmed)
      const best = fresh[0]
      if (best?.placeId) {
        setQuery(best.primaryText)
        setPredictions(fresh)
        onSearch({
          query: trimmed,
          placeId: best.placeId,
          locationName: best.primaryText,
        })
        return
      }

      onSearch({ query: trimmed, locationName: trimmed })
    } finally {
      setResolving(false)
    }
  }

  function selectPrediction(item: LocationSuggestion) {
    void resolveAndSearch(item.primaryText, item)
  }

  function selectChip(label: string) {
    setQuery(label)
    void resolveAndSearch(label)
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (highlight >= 0 && predictions[highlight]) {
      selectPrediction(predictions[highlight])
      return
    }
    void resolveAndSearch(query)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!open || predictions.length === 0) return

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setHighlight((current) => (current + 1) % predictions.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setHighlight((current) =>
        current <= 0 ? predictions.length - 1 : current - 1,
      )
    } else if (event.key === 'Escape') {
      setOpen(false)
    }
  }

  const showDropdown = open && (predictions.length > 0 || suggesting)

  return (
    <div className="search-panel" ref={rootRef}>
      <form className="search-bar" onSubmit={handleSubmit} role="search">
        <label className="sr-only" htmlFor="location-search">
          搜尋地點
        </label>
        <div className="search-bar__field">
          <svg
            className="search-bar__icon"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden
          >
            <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
            <path
              d="M20 20l-3.5-3.5"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
          <input
            id="location-search"
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setOpen(true)
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={handleKeyDown}
            placeholder="輸入任意地址，例如：員林火車站"
            autoComplete="off"
            disabled={busy}
            role="combobox"
            aria-expanded={showDropdown}
            aria-controls={listId}
            aria-autocomplete="list"
          />
          {showDropdown && (
            <ul id={listId} className="search-suggestions" role="listbox">
              {suggesting && predictions.length === 0 && (
                <li className="search-suggestions__status">搜尋地點中…</li>
              )}
              {predictions.map((item, index) => (
                <li key={item.id} role="option" aria-selected={highlight === index}>
                  <button
                    type="button"
                    className={`search-suggestions__item${highlight === index ? ' is-active' : ''}`}
                    onMouseEnter={() => setHighlight(index)}
                    onClick={() => selectPrediction(item)}
                  >
                    <span className="search-suggestions__primary">{item.primaryText}</span>
                    {item.secondaryText && (
                      <span className="search-suggestions__secondary">
                        {item.secondaryText}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button
          type="submit"
          className="search-bar__submit"
          disabled={busy || !query.trim()}
        >
          {busy ? '搜尋中…' : '找餐廳'}
        </button>
      </form>

      <div className="search-chips" aria-label="熱門地點">
        {suggestions.map((label) => (
          <button
            key={label}
            type="button"
            className={`search-chip${activeQuery === label ? ' is-active' : ''}`}
            onClick={() => selectChip(label)}
            disabled={busy}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}
