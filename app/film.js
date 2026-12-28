import raw from 'virtual:films'
import { ASIDES, level, marksOf, reach, short, spread, times, unpack, unpackAside, usual } from './launch.js'
import { cardAt } from './picture.js'

// How the sheet of small pictures is divided, the addresses of its bands, and a tiny blurred copy.
export const { grid, sheet, blur } = raw

// What the short list leaves out can be worked out when it's needed.
class Film {
  constructor([id, name, note, marks, by, handle, day, ratio, own], index) {
    const founder = marks[0] === 'f'
    if (typeof ratio !== 'number') [ratio, own] = [0, ratio]
    Object.assign(this, { index, id, name, note, by, handle, day, founder, own, ratio: ratio || 16 / 9 })
    this.types = [...(founder ? marks.slice(1) : marks)].map(mark => raw.types[mark])
    this.path = '/videos/' + id
    this.slot = raw.films.length - 1 - index // Its place on the sheet.
    this.number = 'N°' + String(this.slot + 1).padStart(3, '0')
    this.month = day.length === 4 ? day + '-00' : day.slice(0, 7)
    this.studio = Boolean(own?.studio)
    this.source = id.startsWith('x-') ? 'x' : id.startsWith('yt-') ? 'youtube' : 'creator'
    if (own?.launch) {
      this.launch = unpack(own.launch, founder)
      this.spread = spread(this.launch)
      this.reach = times(reach(this.launch))
    } else if (own?.aside) {
      this.aside = unpackAside(own.aside)
      this.whose = ASIDES[this.aside.kind]
    }
    // What's shown next to it, whoever's post that is.
    this.numbers = this.launch ?? this.aside
    if (this.numbers) {
      const { views, likes } = this.numbers
      this.power = views ? level(views) : 0
      this.count = [short(views || likes), views ? 'views' : 'likes']
    }
  }

  get key() { return this.id.slice(this.source === 'x' ? 2 : 3) }
  // Who posted the launch on X, and the number of that post. For any other film from X, its own.
  get posted() { return this.own?.post?.split('/') ?? (this.source === 'x' ? [this.handle, this.key] : null) }
  get post() { return this.own?.post && `https://x.com/${this.own.post.replace('/', '/status/')}` }
  get url() {
    if (this.source === 'creator') return this.own.url
    return this.source === 'x' ? `https://x.com/${this.handle}/status/${this.key}` : 'https://www.youtube.com/watch?v=' + this.key
  }

  get play() {
    if (this.own?.file) return { type: 'native', url: this.own.file }
    if (this.source === 'x') return { type: 'embed', url: `https://platform.twitter.com/embed/Tweet.html?id=${this.key}&maxWidth=1920` }
    return { type: 'embed', url: `https://www.youtube-nocookie.com/embed/${this.key}?rel=0&playsinline=1` }
  }

  card(size = 's') { return cardAt(this.id, size, this.own?.card) }
}

export const moved = raw.moved ?? {}
export const films = raw.films.map((row, index) => new Film(row, index))
export const launches = films.flatMap(film => film.launch ?? [])

// What's usual here, and everything each film can be narrowed down by. Worked out the first time someone asks.
let known = null
export function norm() {
  if (known) return known
  known = usual(launches)
  for (const film of films) film.marks = new Set([...film.types, ...(film.founder ? ['Founder-led'] : []), ...(film.launch ? marksOf(film.launch, known) : [])])
  return known
}

let [told, asked] = [null, null]
// How a film was launched: who passed it on, how it began. Until that's here it's a promise. Nothing if it can't be had.
export function breakdown(film) {
  if (told) return told[film.id]
  asked ??= fetch('/launches.json').then(response => response.json()).then(all => { told = all }).catch(() => { asked = null })
  return asked.then(() => told?.[film.id])
}

let list = null
// The address of the large picture at its host, or nothing if there's none.
export async function large(film, width) {
  try {
    list ??= fetch('/pictures/large.json').then(response => response.json())
    const address = (await list)[film.index]
    if (!address || /^(https:|\/)/.test(address)) return address
    return `https://pbs.twimg.com/${address}?format=jpg&name=${width > 1250 ? 'large' : 'medium'}`
  } catch {
    list = null
  }
}
