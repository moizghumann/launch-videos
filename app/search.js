// Finds films by name, maker, type and words, forgiving small typos. Knows nothing about the page.
const plain = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const wordsOf = text => plain(text).match(/[\p{L}\p{N}]+/gu) ?? []

// How many letters differ, counting two swapped neighbours as one. Gives up above `most`.
export function typos(a, b, most) {
  if (Math.abs(a.length - b.length) > most) return most + 1
  let [older, old] = [[], Array.from({ length: b.length + 1 }, (_, i) => i)]
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(old[j] + 1, row[j - 1] + 1, old[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], older[j - 2] + 1)
    }
    if (Math.min(...row) > most) return most + 1
    ;[older, old] = [old, row]
  }
  return old[b.length]
}

// 1 for the same word, less for a beginning, a part, or a near miss. 0 for no match.
function closeness(term, word) {
  if (word === term) return 1
  if (word.startsWith(term)) return 0.85
  if (term.length >= 3 && word.includes(term)) return 0.5
  const most = term.length >= 8 ? 2 : term.length >= 4 ? 1 : 0
  if (!most || word[0] !== term[0]) return 0
  // Someone still typing has only the start of the word.
  return typos(term, word, most) <= most || typos(term, word.slice(0, term.length), most) <= most ? 0.35 : 0
}

export function indexOf(films) {
  return films.map(film => [
    [10, wordsOf(film.name)],
    [6, wordsOf(film.by + ' ' + film.handle)],
    [5, wordsOf([...film.types, film.founder ? 'Founder-led' : ''].join(' '))],
    [2, wordsOf(film.note)],
  ])
}

// The films that match every word, best first, each with the words to highlight.
export function search(index, query) {
  const terms = wordsOf(query)
  if (!terms.length) return null
  const found = []
  index.forEach((fields, film) => {
    let score = 0
    const hits = new Set()
    for (const term of terms) {
      let best = 0
      for (const [weight, words] of fields) {
        for (const word of words) {
          const near = closeness(term, word)
          if (!near) continue
          hits.add(word)
          best = Math.max(best, near * weight)
        }
      }
      if (!best) return
      score += best
    }
    found.push({ film, score, hits })
  })
  return found.sort((a, b) => b.score - a.score || a.film - b.film)
}

// Splits text into [part, highlighted] pairs.
export function marked(text, hits) {
  if (!hits?.size) return [[text, false]]
  return text.split(/([\p{L}\p{M}\p{N}]+)/u).filter(Boolean).map(part => [part, hits.has(plain(part))])
}
