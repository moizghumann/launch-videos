import { one, plainClick, root, toast } from './dom.js'
import { velocity, wheelUnit } from './gallery.js'
import { clamp, ease, rubber } from './motion.js'
import { Player } from './player.js'

const WHEEL = 460 // How far the wheel turns for one film.
const PAUSE = 120 // The wheel has stopped after this many ms.
const SLIDE = 90 // How far the words slide between films.
const RISE = 28
const day = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' })

// One film up close: its player, its words, and every way to move along or leave.
export class Stage {
  el = one('#stage')
  floor = one('[data-floor]')
  shot = one('[data-shot]')
  picture = one('[data-shot] > img')
  beside = [one('[data-beside="-1"]'), one('[data-beside="1"]')]
  parts = [one('[data-lead]'), one('.stage__facts'), one('.stage__actions')]
  visit = one('[data-visit]')
  player = new Player()
  frame = { x: 0, y: 0, w: 1, h: 1 }
  wing = { x: 0, y: 0, w: 1 }
  film = null
  open = false

  // `follow(reel)` hears where we are, `close()` is asked to leave, `go(index)` to move along.
  constructor(films, gallery, { follow, close, go }) {
    Object.assign(this, { films, gallery, follow, close, go })
    this.el.inert = true
    gallery.stageBox = () => ({ frame: this.frame, wing: this.wing })
    gallery.onreel = state => this.draw(state)
    this.listen()
  }

  // Where the film goes: 70% of the window, less where the words need the height.
  measure() {
    const [width, height] = [innerWidth, innerHeight]
    const phone = width < 860
    const low = height < 560 && width >= 560
    // Kept free above the film, below it for the words, and under those for the dock.
    const [top, words, dock] = low ? [56, 60, 76] : phone ? [72, 178, 88] : [84, 128, 92]
    const tall = height - top - words - dock
    const w = Math.round(Math.max(phone ? 200 : 240, Math.min(phone ? width - 48 : width * 0.7, 1480, tall * 16 / 9)))
    const h = w * 9 / 16
    const y = Math.round(top + Math.max(0, tall - h) / 2 + h / 2)
    const gap = phone ? 12 : 28
    const side = 2 * clamp(width * 0.028, 16, 40)
    this.frame = { x: width / 2, y, w, h }
    this.wing = { x: width / 2 + (w + w * 0.9) / 2 + gap, y, w: w * 0.9 }
    const { style } = this.el
    const set = (name, value) => style.setProperty(name, value + 'px')
    set('--frame-x', width / 2 - w / 2)
    set('--frame-y', y - h / 2)
    set('--frame-w', w)
    set('--frame-h', h)
    set('--wing-w', w * 0.9)
    set('--wing-off', this.wing.x - width / 2)
    // On a very wide or short window the words still need some width.
    set('--words-w', low ? Math.min(width - side, 760) : phone ? width - 48 : Math.max(w, Math.min(width - side, 880)))
  }

  show() {
    this.open = true
    this.el.inert = false
    root.dataset.stage = 'open'
  }

  hide() {
    this.open = false
    this.el.inert = true
    root.dataset.stage = 'closing'
    clearTimeout(this.waiting)
    this.waiting = 0
  }

  // One frame of the camera, from the gallery.
  draw({ u, reel, low, centre, resting }) {
    if (!centre) {
      this.player.unload()
      this.film = null
      if (!this.open) delete root.dataset.stage
      return
    }
    this.follow(reel)
    if (this.film !== centre.film) this.describe(centre.film, reel)
    const aside = reel - Math.round(reel)
    const away = clamp(1 - Math.abs(aside) * 2.4)
    this.parts.forEach((part, i) => {
      const from = 0.52 + i * 0.05
      const shown = ease(from, from + 0.33, u)
      part.style.opacity = (shown * away).toFixed(3)
      part.style.transform = `translate3d(${(-aside * 2 * SLIDE).toFixed(2)}px, ${(low + (1 - shown) * RISE).toFixed(2)}px, 0)`
    })
    this.floor.style.setProperty('--shown', (ease(0.7, 1, u) * away).toFixed(3))
    this.player.follow(centre, this.frame, Math.max(Math.abs(aside), 1 - u))
    const settled = resting && this.open && u > 0.99
    if (!settled) {
      clearTimeout(this.waiting)
      this.waiting = 0
    } else if (this.player.film !== this.films[centre.film] && !this.waiting) {
      // Flicking past a film shouldn't load its player.
      this.waiting = setTimeout(() => {
        this.waiting = 0
        if (this.open && this.film !== null) this.player.load(this.films[this.film])
      }, 90)
    }
  }

  describe(index, reel) {
    const film = this.films[index]
    this.film = index
    this.player.unload()
    one('[data-name]').textContent = /[.!?…]$/.test(film.name) ? film.name : film.name + '.'
    one('[data-note]').textContent = film.note
    const letters = film.name.length + film.note.length
    one('[data-lead]').dataset.size = letters > 260 ? 's' : letters > 190 ? 'm' : letters > 112 ? 'l' : 'xl'
    one('[data-types]').replaceChildren(...[film.founder && 'Founder-led', ...film.types].filter(Boolean).map(type => {
      const item = document.createElement('li')
      const tag = document.createElement('button')
      tag.type = 'button'
      tag.className = type === 'Founder-led' ? 'tag badge' : 'tag'
      tag.textContent = type
      tag.addEventListener('click', () => this.ontype(type))
      item.append(tag)
      return item
    }))
    const date = film.month.endsWith('-00') ? film.month.slice(0, 4) : day.format(new Date(film.date))
    one('[data-added]').textContent = [film.by && 'By ' + film.by, date].filter(Boolean).join(' · ')
    this.visit.href = film.post || film.url
    this.visit.textContent = film.source === 'youtube' ? 'Watch on YouTube' : film.source === 'x' || film.post ? 'View on X' : 'Visit ' + new URL(film.url).hostname.replace(/^www\./, '')

    const at = Math.round(reel)
    this.beside.forEach((link, side) => {
      const other = this.films[this.gallery.filmAt(at + (side ? 1 : -1))]
      link.hidden = !other || other === film
      if (link.hidden) return
      link.href = other.path
      link.lastElementChild.textContent = other.name
      this.fill(link.firstElementChild, other)
    })
    this.fill(this.picture, film)
  }

  // Only the plain version needs real images. The wall draws its own.
  fill(image, film) {
    if (root.dataset.scene) return
    image.hidden = false
    image.src = film.shots.at(-1)
  }

  // Stays within the order when it's too short to go round.
  bound(index) {
    const { length } = this.gallery.order
    return length >= 5 ? index : clamp(index, 0, length - 1)
  }

  step(by) { this.go(this.bound(Math.round(this.gallery.reel.target) + by)) }

  async copy() {
    const film = this.films[this.film]
    if (!film) return
    try {
      await navigator.clipboard.writeText(location.origin + film.path)
      toast('Link copied')
    } catch { toast('Couldn’t copy the link. It’s in the address bar.') }
  }

  listen() {
    const { gallery, floor } = this
    one('[data-copy]').addEventListener('click', () => this.copy())

    // The wheel scrubs, then settles on a film.
    let from = null
    let turned = 0
    let stopped = 0
    this.el.addEventListener('wheel', event => {
      if (event.ctrlKey) return
      event.preventDefault()
      if (!this.open) return
      const unit = wheelUnit(event)
      const delta = (Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY) * unit
      if (from === null) [from, turned] = [Math.round(gallery.reel.target), 0]
      turned += delta / WHEEL
      gallery.slide(this.bound(from + turned))
      clearTimeout(stopped)
      stopped = setTimeout(() => {
        const whole = Math.trunc(turned)
        const rest = turned - whole
        const to = from + whole + (Math.abs(rest) >= 0.07 ? Math.sign(rest) : 0)
        from = null
        if (this.open) this.go(this.bound(to))
      }, PAUSE)
    }, { passive: false })

    let held = null
    let ignoreClick = false
    floor.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !event.isPrimary || !this.open) return
      const { pointerId: id, clientX: x, clientY: y, timeStamp: t } = event
      held = { id, x, y, way: null, from: Math.round(gallery.reel.target), slack: event.pointerType === 'mouse' ? 4 : 7, path: [{ t, x, y }] }
    })
    floor.addEventListener('pointermove', event => {
      const { clientX: x, clientY: y, timeStamp: t } = event
      if (!held) {
        if (event.pointerType === 'mouse') gallery.point(Number(event.target.closest('[data-beside]')?.dataset.beside ?? 0))
        return
      }
      if (event.pointerId !== held.id) return
      const [dx, dy] = [x - held.x, y - held.y]
      if (!held.way) {
        if (Math.hypot(dx, dy) < held.slack) return
        held.way = Math.abs(dy) > Math.abs(dx) ? 'down' : 'across'
        floor.setPointerCapture(held.id)
        root.dataset.dragging = 'true'
        gallery.point(0)
      }
      held.path.push({ t, x, y })
      if (held.path.length > 12) held.path.shift()
      if (held.way === 'across') {
        const to = held.from - dx / (this.wing.x - this.frame.x)
        const edge = this.bound(to)
        gallery.slide(edge + rubber(to - edge, 0.3))
      } else gallery.pull(dx * 0.6, dy > 0 ? dy : rubber(dy, 60))
    })
    const release = event => {
      if (!held || event.pointerId !== held.id) return
      const { way, path, from: start, y } = held
      held = null
      if (!way) return
      delete root.dataset.dragging
      ignoreClick = true
      setTimeout(() => { ignoreClick = false }, 60)
      const [vx, vy] = event.type === 'pointercancel' ? [0, 0] : velocity(path, event)
      if (way === 'down') {
        const far = event.clientY - y
        if (event.type !== 'pointercancel' && (far > innerHeight * 0.15 || (vy > 0.5 && far > 20))) this.close()
        else gallery.unpull()
        return
      }
      const step = this.wing.x - this.frame.x
      const at = start - (event.clientX - path[0].x) / step
      // A flick moves one film, a hard one up to three.
      const flick = Math.abs(vx) > 0.3 ? -Math.sign(vx) * clamp(Math.round(Math.abs(vx) / 1.4), 1, 3) : 0
      const to = flick ? start + flick : Math.round(gallery.reel.target)
      this.go(this.bound(clamp(to, Math.floor(at) - 3, Math.ceil(at) + 3)), (-vx * 1000) / step)
    }
    floor.addEventListener('pointerup', release)
    floor.addEventListener('pointercancel', release)
    floor.addEventListener('pointerleave', () => gallery.point(0))

    floor.addEventListener('click', event => {
      if (ignoreClick) return event.preventDefault()
      if (!this.open || !plainClick(event)) return
      const side = event.target.closest('[data-beside]')
      if (side) {
        event.preventDefault()
        this.step(Number(side.dataset.beside))
      } else if (event.target.closest('[data-shot]')) this.player.press()
      else this.close()
    })
  }
}
