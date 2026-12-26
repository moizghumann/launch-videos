import raw from 'virtual:films'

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
    this.source = id.startsWith('x-') ? 'x' : id.startsWith('yt-') ? 'youtube' : 'creator'
  }

  get key() { return this.id.slice(this.source === 'x' ? 2 : 3) }
  get post() { return this.own?.post }
  get url() {
    if (this.source === 'creator') return this.own.url
    return this.source === 'x' ? `https://x.com/${this.handle}/status/${this.key}` : 'https://www.youtube.com/watch?v=' + this.key
  }

  get play() {
    if (this.own?.file) return { type: 'native', url: this.own.file }
    if (this.source === 'x') return { type: 'embed', url: `https://platform.twitter.com/embed/Tweet.html?id=${this.key}&maxWidth=1920` }
    return { type: 'embed', url: `https://www.youtube-nocookie.com/embed/${this.key}?rel=0&playsinline=1` }
  }

  // Its card, 640 or 960 pixels wide.
  card(size = 's') { return `/pictures/${size}/${this.id}.webp` }
}

export const films = raw.films.map((row, index) => new Film(row, index))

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
