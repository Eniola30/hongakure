export const books = []

export const defaultShelves = []

export const sortOptions = [
  { id: 'custom', label: 'Custom Order' },
  { id: 'alphabet', label: 'Alphabet' },
  { id: 'author', label: 'Author' },
  { id: 'lastRead', label: 'Last Read' },
  { id: 'dateAdded', label: 'Date Added' },
  { id: 'progress', label: 'Reading Progress' },
  { id: 'rating', label: 'Rating' },
]

export const views = [
  { id: 'list', label: 'List' },
  { id: 'large', label: 'Large' },
  { id: 'medium', label: 'Medium' },
  { id: 'small', label: 'Small' },
]

export function parseGenres(genre) {
  return (genre || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
}

export function normalizeGenres(genre) {
  return Array.from(new Set(parseGenres(genre))).join(', ')
}

export function shelfLabel(id, shelfList = defaultShelves) {
  if (id === 'all') return 'All books'
  const match = shelfList.find((item) => item.id === id)
  return match ? match.label : 'Unassigned'
}

export function sortBooks(bookList, sortBy, sortDir, customOrder) {
  const dir = sortDir === 'desc' ? -1 : 1
  const orderMap = new Map(customOrder.map((id, idx) => [id, idx]))

  return [...bookList].sort((a, b) => {
    if (sortBy === 'alphabet') {
      return a.title.localeCompare(b.title) * dir
    }

    if (sortBy === 'author') {
      const cmp = (a.author || '').localeCompare(b.author || '') * dir
      return cmp !== 0 ? cmp : a.title.localeCompare(b.title)
    }

    if (sortBy === 'lastRead') {
      const aTime = a.lastRead ? Date.parse(a.lastRead) : null
      const bTime = b.lastRead ? Date.parse(b.lastRead) : null
      if (aTime === null && bTime === null) return 0
      if (aTime === null) return 1
      if (bTime === null) return -1
      return (aTime - bTime) * dir
    }

    if (sortBy === 'dateAdded') {
      return (Date.parse(a.dateAdded) - Date.parse(b.dateAdded)) * dir
    }

    if (sortBy === 'progress') {
      const aProg = parseInt(a.progress, 10) || 0
      const bProg = parseInt(b.progress, 10) || 0
      return (aProg - bProg) * dir
    }

    if (sortBy === 'rating') {
      const aRate = Number.parseFloat(a.rating)
      const bRate = Number.parseFloat(b.rating)
      const aValid = !Number.isNaN(aRate)
      const bValid = !Number.isNaN(bRate)
      if (!aValid && !bValid) return 0
      if (!aValid) return 1
      if (!bValid) return -1
      return (aRate - bRate) * dir
    }

    const aIdx = orderMap.get(a.id) ?? Number.MAX_SAFE_INTEGER
    const bIdx = orderMap.get(b.id) ?? Number.MAX_SAFE_INTEGER
    return (aIdx - bIdx) * dir
  })
}
