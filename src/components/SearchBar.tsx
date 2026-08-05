import { useId, useState } from 'react'
import type { FormEvent } from 'react'

interface SearchBarProps {
  suggestions: string[]
  loading: boolean
  onSearch: (query: string) => void
  initialQuery?: string
}

export function SearchBar({
  suggestions,
  loading,
  onSearch,
  initialQuery = '',
}: SearchBarProps) {
  const [query, setQuery] = useState(initialQuery)
  const listId = useId()

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    onSearch(query)
  }

  return (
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
          onChange={(e) => setQuery(e.target.value)}
          placeholder="輸入地點，例如：西門町、信義區"
          list={listId}
          autoComplete="off"
          disabled={loading}
        />
        <datalist id={listId}>
          {suggestions.map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>
      </div>
      <button type="submit" className="search-bar__submit" disabled={loading || !query.trim()}>
        {loading ? '搜尋中…' : '找餐廳'}
      </button>
    </form>
  )
}
