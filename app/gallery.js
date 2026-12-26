import { all, one, plainClick, root } from './dom.js'
import { Spring, boxOf, chase, clamp, ease, mix, mixBox, wrap } from './motion.js'
import { Scene } from './scene.js'
import { CAPTION, RATIO, Wall, cellKey } from './wall.js'

const HOVER = 1.028
const FLIGHT = [['x', 0.1], ['y', 0.1], ['size', 8e-4], ['alpha', 0.004], ['light', 0.004]]
const outward = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const middle = () => ({ x: innerWidth / 2, y: innerHeight / 2 })
const onScreen = c => Math.abs(c.y - innerHeight / 2) < (innerHeight + c.h) / 2 && Math.abs(c.x - innerWidth / 2) < (innerWidth + c.w) / 2

// Directs the wall: what is drawn where in each frame, and how films travel between views.
// A card is { key, film, rank, x, y, w, h, lens, alpha, light, caption, over, bendX, fit, most }.
export class Gallery {
  wall = new Wall()
  stageBox = () => ({})
  onreel = () => {}
  onopen = () => {}

  raf = 0
  last = 0
  tick = 0
  begun = false
  pace = []

  press = new Spring(0, 0.3)
  closeness = new Spring(1, 0.5)
  title = new Spring(1, 0.5)
  rush = 0 // 0 still, 1 flying.
  quiet = 1 // Captions show when it's calm.

  hovers = new Map()
  pointer = { x: 0, y: 0, on: false }
  hovered = null
  held = null
  ringed = null // The cell with keyboard focus.
  placed = null
  links = []

  flights = new Map()
  arrivals = new Set()
  leaving = []
  hanging = []
  lines = null
  landable = true
  nearby = () => this.order // The films whose rows are in or near the window.
  titled = true
  patient = false
  parting = { x: 0, y: 0 }
  before = { x: 0, y: 0 }

  stage = null // { at, cell, closing } while a film is up close.
  u = new Spring(0, 0.8) // 0 on the wall, 1 on the stage.
  reel = new Spring(0, 0.6) // Which film is in the middle, by its place in the order.
  pulled = { x: new Spring(0, 0.45), y: new Spring(0, 0.45) }
  glow = { left: 0, right: 0 }
  pointed = 0
  dimmed = 0
  out = new Set()
  angle = 0

  constructor(films, canvas, view) {
    this.films = films
    this.view = view
    this.order = films.map(film => film.index)
    this.scene = new Scene(canvas, films, () => this.wake())
    this.scene.paused = view === 'list'
    this.wallEl = one('[data-wall]')
    this.intro = one('[data-intro]')
    this.page = one('.page')
    this.hand = one('[data-hand]')
    this.ring = document.createElement('span')
    this.ring.className = 'wall__ring'
    this.ring.hidden = true
    this.wallEl.append(this.ring)

    this.wall.measure(innerWidth, innerHeight)
    this.wall.hang(this.order, { grid: false })
    this.scene.captionWidth = this.wall.cardW
    this.scene.resize(innerWidth, innerHeight)
    addEventListener('resize', () => this.fit())
    document.fonts?.ready.then(() => { this.scene.forgetCaptions(); this.wake() })
    this.listen()
  }

  // The window or the dock changed size.
  fit(inset = this.wall.inset) {
    const { wall, scene } = this
    const resized = scene.resize(innerWidth, innerHeight) || innerWidth !== wall.width || innerHeight !== wall.height
    const moved = ['top', 'bottom', 'side'].some(edge => inset[edge] !== wall.inset[edge])
    if (!resized && !moved) return
    wall.inset = inset
    if (!resized && !wall.grid) return
    const before = this.hanging
    wall.measure(innerWidth, innerHeight)
    root.toggleAttribute('data-fits', wall.fits)
    scene.captionWidth = wall.cardW
    this.lines = null
    if (!resized && this.view === 'gallery' && !this.stage) this.fly(before, { response: 0.6 })
    else if (this.begun) this.draw(performance.now(), 0)
    this.uncover()
    this.wake()
  }

  wake() {
    if (this.raf || this.scene.lost || !this.begun) return
    this.last = performance.now()
    this.raf = requestAnimationFrame(now => this.loop(now))
  }

  loop(now) {
    this.raf = 0
    const elapsed = now - this.last
    this.last = now
    if (this.scene.lost) return
    this.keepUp(elapsed)
    if (this.draw(now, clamp(elapsed, 0, 50))) this.raf ||= requestAnimationFrame(next => this.loop(next))
    else if (!this.raf) {
      this.rest()
      this.lookAround()
    }
  }

  // If most frames are late, draw with fewer pixels.
  keepUp(elapsed) {
    if (elapsed <= 0 || elapsed > 100) return
    this.pace.push(elapsed)
    if (this.pace.length < 40) return
    const late = this.pace.filter(time => time > 24).length
    this.pace = []
    if (late > 22) this.scene.relax()
  }

  // Draws one frame, and says whether another is needed.
  draw(now, elapsed) {
    const { scene, wall } = this
    this.tick++
    this.restless = false
    let busy = false
    const springs = [[this.press, 0.001], [this.closeness, 5e-4], [this.u, 4e-4], [this.reel, 4e-4], [this.pulled.x, 0.1], [this.pulled.y, 0.1], [this.title, 0.004]]
    for (const [spring, close] of springs) {
      if (!spring.moving(close)) continue
      spring.step(elapsed)
      busy = true
    }
    if (wall.moving || this.held) {
      wall.step(elapsed, Boolean(this.held?.moved))
      busy = true
    }
    if (this.stage?.closing && !this.u.moving(4e-4) && !this.reel.moving(4e-4)) this.land()
    if (this.stage) {
      for (const [side, way] of [['left', -1], ['right', 1]]) {
        const goal = this.pointed === way ? 1 : 0
        this.glow[side] = this.settle(this.glow[side], goal, chase(elapsed, 110))
      }
    }

    // Speed in px per ms. It bends the wall, pulls it back and hides the captions.
    const speed = this.stage ? 0 : (wall.speed * wall.zoom) / 1000
    const hurry = clamp(speed / 6)
    this.rush += (hurry - this.rush) * chase(elapsed, hurry > this.rush ? 160 : 320)
    this.quiet += ((speed > 0.7 ? 0 : 1) - this.quiet) * chase(elapsed, speed > 0.7 ? 90 : 200)
    if (this.rush > 0.002 || this.quiet < 0.99) busy = true
    else [this.rush, this.quiet] = [0, 1]
    wall.zoom = this.closeness.value * (1 - 0.03 * this.press.value) * (1 - 0.14 * this.rush)

    const camera = this.camera()
    const corner = Math.hypot(scene.width, scene.height) / 2
    scene.lens = (0.6 * this.rush * (1 - (camera?.u ?? 0))) / corner ** 2
    scene.hurried = this.rush > 0.12 || this.flights.size > 0 || Math.abs(this.reel.velocity) > 1.2 || Boolean(camera && camera.u < 0.9 && this.u.moving(4e-4))
    scene.begin(now)

    // The title steps aside while films fly across it.
    const spot = wall.title
    const crosses = card => Math.abs(card.x - spot.x) < card.w / 2 + 190 && Math.abs(card.y - spot.y) < card.h / 2 + 100
    let crossed = false

    for (const { card, alpha } of this.leaving) {
      alpha.step(elapsed)
      const left = alpha.value
      const size = mix(0.94, 1, left)
      scene.draw({ ...card, w: card.w * size, h: card.h * size, alpha: card.alpha * left, caption: card.caption * left * left })
      if (left > 0.06 && crosses(card)) crossed = true
    }
    this.leaving = this.leaving.filter(({ alpha }) => alpha.moving(0.01))

    this.hovered = this.hit()
    const cards = this.cards(camera, elapsed)
    if (!this.flights.size) this.arrivals.clear()
    for (const card of cards) if (this.arrivals.has(card.key)) card.rank += 0.5
    cards.sort((a, b) => a.rank - b.rank)
    const present = new Set()
    for (const card of cards) {
      present.add(card.key)
      const flight = this.flights.get(card.key)
      if (flight) {
        if (this.advance(flight, elapsed)) this.flights.delete(card.key)
        const far = this.carry(card, flight)
        if (far > 24 && card.alpha > 0.15 && crosses(card)) crossed = true
      }
      scene.draw(card)
    }
    for (const key of this.flights.keys()) if (!present.has(key)) this.flights.delete(key)
    this.hanging = cards

    const flying = this.flights.size > 0 || this.leaving.length > 0
    if (flying) busy = true
    else delete root.dataset.flying
    if (!crossed) this.patient = false
    const showTitle = this.titled && !this.patient ? 1 : 0
    if (showTitle !== this.title.target) {
      this.title.response = showTitle ? 0.7 : 0.17
      this.title.target = showTitle
      busy = true
    }

    if (scene.end()) busy = true
    this.placeTitle(camera)
    this.placeRing()
    this.dimPage(camera)
    this.turnReel(elapsed)
    if (camera) {
      const centre = cards.find(card => card.centre)
      const height = mix(camera.from.w * camera.z, camera.frame.w, camera.line) * RATIO
      this.onreel({ u: camera.u, reel: camera.reel, low: camera.at.y + height / 2 - camera.frame.y - camera.frame.h / 2, centre, resting: !this.u.moving(4e-4) && !this.reel.moving(4e-4) })
    }
    this.wallEl.classList.toggle('is-over', Boolean(this.hovered))
    if (this.placed && (this.stage || flying || Math.hypot(wall.x.value - this.placed.x, wall.y.value - this.placed.y) > 6)) this.uncover()
    return busy || this.restless
  }

  settle(value, goal, step) {
    value += (goal - value) * step
    if (Math.abs(goal - value) <= 0.004) return goal
    this.restless = true
    return value
  }

  advance(flight, elapsed) {
    if (flight.wait > 0) {
      flight.wait -= elapsed
      return false
    }
    let landed = true
    for (const [part, close] of FLIGHT) {
      if (!flight[part].moving(close)) continue
      flight[part].step(elapsed)
      landed = false
    }
    return landed && this.landable
  }

  // Moves a card along its flight. It bows with its speed and rises off the page.
  carry(card, { x, y, size, alpha, light }) {
    const far = Math.hypot(x.value, y.value)
    card.x += x.value
    card.y += y.value
    card.w *= Math.exp(size.value)
    card.h *= Math.exp(size.value)
    card.alpha = clamp(card.alpha + alpha.value)
    card.light = clamp(card.light + light.value)
    card.caption *= (1 - clamp(far / 50)) * (1 - clamp(Math.abs(size.value) * 8))
    const most = Math.min(card.w * 0.05, 24)
    card.bendX = most * Math.tanh(x.velocity / 2600)
    card.bendY = most * Math.tanh(y.velocity / 2600)
    card.lift = 0.4 * clamp(far / 240)
    return far
  }

  cards(camera, elapsed = 0) {
    if (this.view === 'gallery') return this.onWall(camera, elapsed)
    if (camera) return this.onReel(camera)
    return this.flights.size ? this.inLines() : []
  }

  onWall(camera, elapsed) {
    const { wall, scene, stage } = this
    const over = this.hovered ?? (stage ? null : this.ringed)
    const active = over ? cellKey(over) : ''
    const corner = Math.hypot(scene.width, scene.height) / 2
    const reach = 1 / Math.sqrt(1 - Math.min(0.75, scene.lens * corner ** 2))
    const along = camera ? this.onReel(camera) : []
    const onStage = new Set(along.map(card => card.film))
    const cards = []

    for (const cell of camera && camera.u > 0.7 ? [] : wall.visible(reach, camera?.shift)) {
      const film = wall.at(cell)
      if (film === -1 || film === undefined) continue
      if (camera && (wall.grid ? onStage.has(film) : cell.r === stage.cell.r)) continue
      const key = cellKey(cell)
      const hover = this.hovers.get(key) ?? { over: 0 }
      this.hovers.set(key, hover)
      hover.seen = this.tick
      hover.over = this.settle(hover.over, key === active ? 1 : 0, chase(elapsed, key === active ? 120 : 180))

      const box = wall.box(cell)
      let alpha = 1
      if (camera) {
        const { z, from, at, u, line, shift } = camera
        box.x = at.x + (box.x - shift.x * wall.zoom - from.x) * z
        box.y = at.y + (box.y - shift.y * wall.zoom - from.y) * z
        box.w *= z
        box.h *= z
        alpha = 1 - ease(0.08, 0.62, u)
        if (!wall.grid) {
          // Neighbouring rows straighten as the row up close does, and part to make room.
          box.y -= (this.drop(cell.c - stage.cell.c) - this.drop(camera.reel - stage.at)) * wall.zoom * z * line
          box.y += Math.sign(cell.r - stage.cell.r) * 90 * u
        }
      }
      const size = 1 + (HOVER - 1) * hover.over
      cards.push({
        key, film, rank: hover.over, x: box.x, y: box.y, w: box.w * size, h: box.h * size, lens: 1, alpha, light: 1,
        caption: this.quiet * (camera ? 1 - ease(0, 0.22, camera.u) : 1), over: hover.over,
        most: camera ? scene.levelFor(wall.cardW) : undefined,
      })
    }
    for (const [key, { seen }] of this.hovers) if (seen < this.tick - 2) this.hovers.delete(key)
    return [...cards, ...along]
  }

  // The films side by side: the one on the stage, and those on their way.
  onReel(camera) {
    const { wall, stage } = this
    const { u, z, line, from, at, frame, wing, reel } = camera
    const list = this.view === 'list'
    const endless = !list && !wall.grid
    const step = wing.x - frame.x
    const gap = step - (frame.w + wing.w) / 2
    const reach = Math.ceil(endless ? Math.max(from.x, innerWidth - from.x) / (wall.stepX * wall.zoom) : innerWidth / 2 / wing.w) + 1
    const most = endless ? reach : Math.min(reach, Math.max(1, Math.floor((this.order.length - 1) / 2)))
    const bend = clamp(this.reel.velocity * -6, -30, 30) * (frame.w / 900) * line
    const nearest = Math.round(reel)
    const seen = new Set()
    const cards = []

    for (let i = 0; i <= most; i++) {
      for (const index of i ? [nearest - i, nearest + i] : [nearest]) {
        const film = this.filmAt(index)
        if (film === undefined || (!endless && seen.has(film))) continue
        seen.add(film)
        const away = index - reel
        const aside = clamp(Math.abs(away))
        const offset = Math.sign(away) * (aside < 1 ? aside * step : step + (Math.abs(away) - 1) * (wing.w + gap))
        let cell = null
        let home
        let alpha = 1
        if (endless) {
          cell = { c: stage.cell.c + index - stage.at, r: stage.cell.r }
          const rise = this.drop(index - stage.at) - this.drop(reel - stage.at)
          home = { x: from.x + away * wall.stepX * wall.zoom, y: from.y + rise * wall.zoom, w: from.w }
          if (wall.at(cell) === -1) alpha = ease(0.25, 0.7, u)
        } else {
          home = this.homeOf(index)
          if (list && (home.y < -home.h / 2 || home.y > innerHeight + home.h / 2)) alpha = ease(0.2, 0.7, u)
        }
        const w = mix(home.w * z, mix(frame.w, wing.w, aside), line)
        const glow = away < 0 ? this.glow.left : this.glow.right
        cards.push({
          key: list ? 'line:' + film : cellKey(cell ?? wall.nearest(film) ?? { c: index, r: 0 }),
          film,
          centre: index === nearest,
          rank: 10 - Math.abs(away),
          x: at.x + mix((home.x - from.x) * z, offset, line),
          y: at.y + mix((home.y - from.y) * z, 0, line),
          w, h: w * RATIO,
          lens: list ? 0 : 1 - u,
          alpha,
          light: mix(1, mix(1, 0.62 + 0.38 * glow, aside), line),
          caption: list ? 0 : this.quiet * (1 - ease(0, 0.22, u)),
          over: 0,
          bendX: bend,
          fit: line * (1 - aside),
          most: aside > 0.5 ? 2 : undefined,
        })
      }
    }
    return cards
  }

  // The thumbnails in the list, where flights begin and end. Those far out of sight never fly.
  inLines() {
    // Read once: asking the page where it is, for every row, is slow.
    const top = scrollY
    const height = innerHeight
    this.lines ??= this.nearby().map(film => ({ film, box: boxOf(this.films[film].thumb), at: top })).filter(({ box }) => box.w > 0)
    return this.lines.map(({ film, box, at }) => ({
      key: 'line:' + film, film, rank: 0, ...box,
      y: clamp(box.y + at - top, -box.h * 2, height + box.h * 2),
      lens: 0, alpha: 1, light: 1, caption: 0, over: 0,
    }))
  }

  // Where a point ends up once the lens has bent it.
  bent(box) {
    const { x, y } = middle()
    const [dx, dy] = [box.x - x, box.y - y]
    const shrink = 1 / Math.sqrt(1 + this.scene.lens * (dx * dx + dy * dy))
    return { x: x + dx * shrink, y: y + dy * shrink, w: box.w * shrink, h: box.h * shrink }
  }

  hit(point) {
    if (this.view !== 'gallery') return null
    if (!point && (!this.pointer.on || this.held || this.stage || this.rush > 0.2)) return null
    const { x, y } = middle()
    const at = point ?? this.pointer
    const [dx, dy] = [at.x - x, at.y - y]
    const grow = 1 / Math.sqrt(Math.max(0.05, 1 - this.scene.lens * (dx * dx + dy * dy)))
    const { wall } = this
    const cell = wall.under(wall.x.value + (dx * grow) / wall.zoom, wall.y.value + (dy * grow) / wall.zoom)
    return cell && !this.flights.has(cellKey(cell)) ? cell : null
  }

  asItIs() {
    if (this.view === 'list' && !this.flights.size) {
      this.lines = null
      if (!this.stage) return this.inLines()
      const up = new Set(this.hanging.map(card => card.film))
      const alpha = 1 - ease(0.02, 0.5, this.u.value)
      return [...this.inLines().filter(card => !up.has(card.film)).map(card => ({ ...card, alpha })), ...this.hanging].filter(card => card.alpha > 0.05)
    }
    return (this.hanging.length ? this.hanging : this.onWall(null, 0)).filter(card => card.alpha > 0.05)
  }

  // Sends every card from where it was to where it now belongs.
  fly(from, { response, delay = () => 0, seen = false }) {
    this.lines = null
    if (!this.begun) return
    const to = this.view === 'gallery' ? this.onWall(null, 0) : this.inLines()
    const before = this.flights
    const left = new Set(from)
    const centre = middle()
    this.flights = new Map()
    this.arrivals.clear()
    to.sort((a, b) => onScreen(b) - onScreen(a) || (this.view === 'list' ? a.y - b.y : outward(a, centre) - outward(b, centre)))
    to.forEach((card, i) => {
      if (seen && !onScreen(card)) return
      let match = null
      let least = Infinity
      for (const old of left) {
        if (old.film !== card.film || (seen && !onScreen(old))) continue
        const far = outward(old, card)
        if (far < least) [least, match] = [far, old]
      }
      if (match) {
        left.delete(match)
        this.arrivals.add(card.key)
      } else if (!onScreen(card)) return
      const start = match ?? { ...card, w: card.w * (seen ? 0.86 : 0.92), alpha: 0 }
      const running = match && before.get(match.key)
      const spring = (part, offset, time) => {
        const s = new Spring(offset, time)
        s.target = 0
        if (running) s.velocity = running[part].velocity
        return s
      }
      this.flights.set(card.key, {
        // Slightly different times across and down, so the paths curve.
        x: spring('x', start.x - card.x, response * 0.92),
        y: spring('y', start.y - card.y, response * 1.06),
        size: spring('size', Math.log(start.w / card.w), response),
        alpha: spring('alpha', start.alpha - card.alpha, match ? 0.3 : 0.55),
        light: spring('light', start.light - card.light, 0.5),
        wait: running ? 0 : (match ? 0 : seen ? 230 : 90) + delay(card, i),
      })
    })
    for (const card of left) {
      const alpha = new Spring(1, 0.34)
      alpha.target = 0
      this.leaving.push({ card, alpha })
    }
    this.awaitThumbs(to)
    root.dataset.flying = 'true'
    this.wake()
  }

  // Cards hand over to the list's own thumbnails only once those are ready to be seen.
  awaitThumbs(cards) {
    this.landable = this.view === 'gallery'
    if (this.landable) return
    const near = cards.filter(card => card.y > -card.h && card.y < innerHeight + card.h)
    const ready = Promise.allSettled(near.map(card => one('img', this.films[card.film].thumb)?.decode()))
    Promise.race([ready, new Promise(done => setTimeout(done, 2500))]).then(() => {
      this.landable = true
      this.wake()
    })
  }

  // Changes view. `apply` changes the page itself.
  to(view, apply) {
    this.begun = true
    const from = this.asItIs()
    const lines = all('[data-intro-part]', this.intro)
    const start = lines.map(line => line.getBoundingClientRect())
    const visible = this.titled && start[0].width > 0 && start.at(-1).bottom > 0 && start[0].top < innerHeight && start.some(({ left, right }) => right > 0 && left < innerWidth)
    this.ringed = null
    this.letGo()
    this.leaveStage()
    if (view === 'gallery') this.wall.halt()
    // The title may be far off to the side. Left there, it would make a phone zoom the page out for a moment.
    else this.freeTitle()
    apply()
    this.view = view
    this.scene.paused = view === 'list'
    this.pointer.on = false
    this.placeTitle(null)
    this.fly(from, {
      response: 0.82,
      seen: true,
      delay: (card, i) => (view === 'list' ? Math.min(i, 14) * 20 : 260 * Math.hypot(card.x / innerWidth - 0.5, card.y / innerHeight - 0.5)),
    })
    for (const line of lines) for (const animation of line.getAnimations()) animation.cancel()
    if (!visible) {
      if (view === 'gallery') {
        this.title.jump(0)
        this.patient = true
      }
      return
    }
    const end = lines.map(line => line.getBoundingClientRect())
    const down = end[1].top > start[1].top
    lines.forEach((line, i) => {
      const scale = end[i].width ? start[i].width / end[i].width : 1
      line.animate(
        [{ transform: `translate(${start[i].left - end[i].left}px, ${start[i].top - end[i].top}px) scale(${scale})` }, { transform: 'none' }],
        { duration: 860, delay: (down ? lines.length - 1 - i : i) * 36, easing: 'cubic-bezier(0.6, 0, 0.1, 1)', fill: 'backwards' },
      )
    })
  }

  // Shows only these films, in a grid that fits them, or every film again.
  find(order, { grid }) {
    const from = this.view === 'gallery' ? this.asItIs() : []
    if (grid && !this.wall.grid) {
      this.before = { x: this.wall.x.value, y: this.wall.y.value }
      this.parting = this.wall.title
    }
    if (this.stage && this.u.value > 0.1) this.title.jump(0)
    const back = !grid && this.wall.grid
    this.order = order
    this.leaveStage()
    this.wall.hang(order, { grid })
    root.toggleAttribute('data-fits', this.wall.fits)
    this.scene.captionWidth = this.wall.cardW
    if (grid) this.wall.look(0, 0)
    else if (back) this.wall.look(this.before.x, this.before.y)
    this.ringed = null
    this.titled = this.patient = !grid
    if (this.view === 'gallery') this.fly(from, { response: 0.62, delay: (_, i) => Math.min(i, 12) * 10 })
    else this.lines = null
  }

  // The first look: cards spread out from the middle, ring by ring.
  arrive() {
    this.begun = true
    const { x, y } = middle()
    const to = (from, response) => {
      const spring = new Spring(from, response)
      spring.target = 0
      return spring
    }
    this.flights.clear()
    for (const card of this.onWall(null, 0)) {
      this.flights.set(card.key, {
        x: to((x - card.x) * 0.42, 1.1),
        y: to((y - card.y) * 0.42, 1.2),
        size: to(Math.log(0.58), 1.15),
        alpha: to(0, 1),
        light: to(-1, 1.05),
        wait: Math.hypot((card.x - x) / innerWidth, (card.y - y) / innerHeight) * 420,
      })
    }
    root.dataset.flying = 'true'
    this.closeness.jump(1.08)
    this.closeness.response = 1.6
    this.closeness.target = 1
    this.wake()
  }

  // Waits a moment for the pictures nearest the middle.
  async warm(patience) {
    const { wall, scene } = this
    const level = scene.levelFor(wall.cardW)
    const far = cell => outward(wall.place(cell), { x: wall.x.value, y: wall.y.value })
    const films = [...new Set(wall.visible().filter(cell => wall.at(cell) >= 0).sort((a, b) => far(a) - far(b)).map(cell => wall.at(cell)))]
    films.forEach(film => scene.want(film, 0))
    films.forEach(film => scene.want(film, Math.min(level, scene.levelFor(1e4, film))))
    scene.fetchMore()
    this.stock()
    const until = performance.now() + patience
    while (performance.now() < until && !films.every(film => scene.settled(film, 0))) await new Promise(done => setTimeout(done, 30))
  }

  // Gets every film's tiny picture ready, nearest first.
  stock() {
    const { wall } = this
    const { c, r } = wall.central() ?? { c: 0, r: 0 }
    const films = new Set()
    if (!wall.grid) for (let ring = 0; ring < 12; ring++) for (let x = -ring; x <= ring; x++) for (let y = -ring; y <= ring; y++) if (Math.max(Math.abs(x), Math.abs(y)) === ring) films.add(wall.at({ c: c + x, r: r + y }))
    this.scene.stock([...new Set([...films, ...this.films.keys()])].filter(film => film >= 0))
  }

  // Once the wall rests, the sharp pictures just out of sight get ready too.
  lookAround() {
    const { wall, scene } = this
    if (this.view !== 'gallery' || this.stage || wall.grid || navigator.connection?.saveData) return
    const level = scene.levelFor(wall.cardW)
    const cells = wall.visible(1.5)
    if (level === 0 || cells.length > scene.room(level)) return
    for (const cell of cells) {
      const film = wall.at(cell)
      if (film >= 0) scene.want(film, Math.min(level, scene.levelFor(1e4, film)))
    }
    scene.fetchMore()
  }

  filmAt(index) {
    return this.order.length >= 5 ? this.order[wrap(index, this.order.length)] : this.order[index]
  }

  // How much lower a column hangs than the one on the stage.
  drop(columns) {
    const step = this.stage?.cell && this.stage.cell.c & 1 ? -0.5 : 0.5
    return (1 - Math.abs(wrap(columns, 2) - 1)) * step * this.wall.stepY
  }

  homeOf(index) {
    const film = this.filmAt(index)
    if (this.view === 'list') {
      const box = film === undefined ? null : boxOf(this.films[film].thumb)
      return box?.w ? box : { x: innerWidth / 2, y: innerHeight * 1.2, w: 176, h: 99 }
    }
    const cell = film === undefined ? null : this.wall.nearest(film)
    return cell ? this.wall.box(cell) : { x: innerWidth / 2, y: innerHeight * 1.5, w: this.wall.cardW, h: this.wall.cardH }
  }

  // Opening a film moves the camera towards its card until the card fills the stage.
  camera() {
    const { stage, wall } = this
    if (!stage) return null
    const u = this.u.value
    const reel = this.reel.value
    const { frame, wing } = this.stageBox()
    const endless = this.view === 'gallery' && !wall.grid
    const low = Math.floor(reel)
    const from = endless ? wall.box(stage.cell) : reel === low ? this.homeOf(low) : mixBox(this.homeOf(low), this.homeOf(low + 1), reel - low)
    const closer = frame.w / from.w
    const z = Math.exp(Math.log(closer) * u)
    const travelled = this.view === 'list' || Math.abs(closer - 1) < 0.02 ? u : (z - 1) / (closer - 1)
    const moved = reel - stage.at
    return {
      u, z, from, frame, wing, reel,
      line: ease(0.12, 1, u),
      at: { x: mix(from.x, frame.x + this.pulled.x.value, travelled), y: mix(from.y, frame.y + this.pulled.y.value, travelled) },
      shift: endless ? { x: moved * wall.stepX, y: this.drop(moved) } : { x: 0, y: 0 },
    }
  }

  open(film, { instant = false } = {}) {
    this.begun = true
    if (this.stage) this.leaveStage(true)
    const at = Math.max(0, this.order.indexOf(film))
    const known = [this.opening, this.ringed].find(cell => cell && this.wall.at(cell) === film)
    const cell = this.view === 'gallery' ? known ?? this.wall.nearest(film) : null
    this.letGo()
    this.ringed = null
    this.pointed = 0
    if (!instant) this.wall.halt()
    this.stage = { at, cell, closing: false }
    this.reel.jump(at)
    this.pulled.x.jump(0)
    this.pulled.y.jump(0)
    this.u.response = 0.82
    this.u.target = 1
    if (instant) this.u.jump(1)
    this.prepare(film)
    for (const index of [at + 1, at - 1]) {
      const other = this.filmAt(index)
      if (other !== undefined) this.scene.want(other, Math.min(2, this.scene.levelFor(1e4, other)))
    }
    this.scene.fetchMore()
    this.wake()
  }

  prepare(film) {
    this.scene.want(film, this.scene.levelFor(this.stageBox().frame.w, film))
    this.scene.fetchMore()
  }

  go(index, velocity) {
    this.reel.response = 0.62
    this.reel.target = index
    if (velocity !== undefined) this.reel.velocity = velocity
    this.wake()
  }

  slide(index) {
    this.reel.response = 0.22
    this.reel.target = index
    this.wake()
  }

  // Pulls the film down with the pointer, letting the wall show through again.
  pull(dx, dy) {
    if (!this.stage || this.stage.closing) return
    this.u.jump(1 - 0.72 * clamp(dy / (innerHeight * 0.8)))
    this.pulled.x.jump(0)
    this.pulled.y.jump(0)
    const { from, at, frame } = this.camera()
    const done = Math.abs(from.x - frame.x) > 1 ? (at.x - from.x) / (frame.x - from.x) : Math.abs(from.y - frame.y) > 1 ? (at.y - from.y) / (frame.y - from.y) : 1
    this.pulled.x.jump((frame.x + dx - at.x) / Math.max(done, 0.15))
    this.pulled.y.jump((frame.y + dy - at.y) / Math.max(done, 0.15))
    this.wake()
  }

  unpull() {
    if (!this.stage || this.stage.closing) return
    this.u.response = 0.6
    this.u.target = 1
    this.pulled.x.target = this.pulled.y.target = 0
    this.wake()
  }

  point(way) {
    if (way === this.pointed) return
    this.pointed = way
    this.wake()
  }

  close() {
    const { stage, wall } = this
    if (!stage || stage.closing) return
    stage.closing = true
    this.pointed = 0
    this.reel.response = Math.min(this.reel.response, 0.5)
    this.reel.target = Math.round(this.reel.target)
    this.pulled.x.target = this.pulled.y.target = 0
    this.u.response = 0.76
    this.u.target = 0
    if (this.view === 'gallery') {
      const index = this.reel.target
      if (wall.grid) {
        const cell = wall.nearest(this.filmAt(index))
        if (cell) wall.reveal(cell)
      } else if (wall.at({ c: stage.cell.c + index - stage.at, r: stage.cell.r }) === -1) {
        // The title hangs there, so this film goes back to its next nearest place.
        const cell = wall.nearest(this.filmAt(index))
        const [old, next] = [wall.place(stage.cell), wall.place(cell)]
        wall.look(wall.x.value + next.x - old.x, wall.y.value + next.y - old.y)
        stage.cell = cell
        stage.at = index
      }
    }
    this.wake()
  }

  land() {
    const { stage, wall } = this
    if (stage?.cell && !wall.grid) {
      const moved = this.reel.value - stage.at
      wall.look(wall.x.value + moved * wall.stepX, wall.y.value + this.drop(moved))
    }
    this.stage = null
    this.u.jump(0)
    this.dimPage(null)
    this.onreel({ u: 0, reel: this.reel.value, low: 0 })
  }

  leaveStage(fly = false) {
    if (!this.stage) return
    const from = this.asItIs()
    this.reel.jump(Math.round(this.reel.target))
    this.land()
    if (fly && this.view === 'gallery') this.fly(from, { response: 0.6 })
  }

  // In the list, the page fades behind the stage, and thumbnails that are out leave a space.
  dimPage(camera) {
    const dim = this.view === 'list' && camera ? camera.u : 0
    if (dim !== this.dimmed) {
      this.dimmed = dim
      this.page.style.opacity = dim ? (1 - ease(0.02, 0.5, dim)).toFixed(3) : ''
    }
    const out = new Set(dim ? this.hanging.map(card => card.film) : [])
    for (const film of this.out) if (!out.has(film)) this.films[film].row.classList.remove('is-out')
    for (const film of out) if (!this.out.has(film)) this.films[film].row.classList.add('is-out')
    this.out = out
  }

  freeTitle() {
    const { style } = this.intro
    if (style.transform) style.transform = style.opacity = style.visibility = ''
  }

  placeTitle(camera) {
    if (this.view !== 'gallery') return this.freeTitle()
    const { style } = this.intro
    const { wall } = this
    const { x, y } = wall.grid ? this.parting : wall.title
    let box = { x, y, w: wall.zoom / this.closeness.value, h: 1 }
    if (camera) {
      const { at, from, z, shift } = camera
      box = { x: at.x + (x - shift.x * wall.zoom - from.x) * z, y: at.y + (y - shift.y * wall.zoom - from.y) * z, w: box.w * z, h: 1 }
    }
    const spot = this.bent(box)
    const [dx, dy] = [spot.x - innerWidth / 2, spot.y - innerHeight / 2]
    const opacity = this.title.value * (1 - ease(0, 0.3, camera?.u ?? 0))
    style.visibility = opacity < 0.004 || Math.abs(dx) > innerWidth || Math.abs(dy) > innerHeight ? 'hidden' : ''
    style.transform = `translate(-50%, -50%) translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) scale(${spot.w.toFixed(4)})`
    style.opacity = opacity.toFixed(3)
  }

  placeRing() {
    this.ring.hidden = !this.ringed || this.view !== 'gallery' || Boolean(this.stage)
    if (this.ring.hidden) return
    const box = this.bent(this.wall.box(this.ringed))
    const [w, h] = [box.w * HOVER, box.h * HOVER]
    Object.assign(this.ring.style, { width: w + 'px', height: h + 'px', transform: `translate3d(${box.x - w / 2}px, ${box.y - h / 2}px, 0)` })
  }

  // The reel in the dock winds as you travel.
  turnReel(elapsed) {
    const { wall } = this
    const far = this.view === 'gallery' ? Math.hypot(wall.x.value / wall.stepX, wall.y.value / wall.stepY) : scrollY / 96
    this.angle += (-30 * far - this.angle) * chase(elapsed || 16, 90)
    this.hand.style.transform = `rotate(${this.angle.toFixed(1)}deg)`
  }

  // Someone scrolls the list while films are still landing.
  hurry() {
    if (this.view !== 'list') return
    for (const flight of this.flights.values()) {
      flight.wait = 0
      for (const [part] of FLIGHT) flight[part].response = Math.min(flight[part].response, 0.3)
    }
    if (this.stage?.closing) this.u.response = Math.min(this.u.response, 0.34)
  }

  scrolled() {
    if (this.view === 'list' && !this.raf) this.turnReel(16)
  }

  uncover() {
    this.wallEl.classList.add('is-moving')
    this.placed = null
  }

  // Once still, real links lie over the cards, so they can be opened in a tab or copied.
  rest() {
    if (this.view === 'list' && !this.stage) this.scene.clear()
    if (this.view !== 'gallery' || this.stage || this.placed) return
    const { wall } = this
    this.placed = { x: wall.x.value, y: wall.y.value }
    this.wallEl.classList.remove('is-moving')
    let used = 0
    for (const cell of wall.visible()) {
      const film = this.films[wall.at(cell)]
      if (!film) continue
      const box = wall.box(cell)
      let link = this.links[used]
      if (!link) {
        link = document.createElement('a')
        link.className = 'wall__link'
        link.tabIndex = -1
        link.draggable = false
        this.links.push(link)
        this.wallEl.append(link)
      }
      link.hidden = false
      link.href = film.path
      Object.assign(link.style, { width: box.w + 'px', height: box.h + CAPTION + 'px', transform: `translate(${box.x - box.w / 2}px, ${box.y - box.h / 2}px)` })
      used++
    }
    for (const link of this.links.slice(used)) link.hidden = true
  }

  letGo() {
    this.press.target = 0
    if (this.held?.moved) delete root.dataset.dragging
    this.held = null
  }

  listen() {
    const { wallEl: el, wall } = this
    let ignoreClick = false

    el.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !event.isPrimary || this.view !== 'gallery') return
      const { pointerId: id, clientX: x, clientY: y, timeStamp: t } = event
      const caught = wall.speed > 260
      this.held = { id, x, y, moved: false, caught, slack: event.pointerType === 'mouse' ? 4 : 7, path: [{ t, x, y }] }
      if (caught) wall.halt()
      this.press.target = 1
      const cell = this.hit({ x, y })
      if (cell) this.prepare(wall.at(cell))
      this.wake()
    })

    el.addEventListener('pointermove', event => {
      const { clientX: x, clientY: y, timeStamp: t } = event
      if (event.pointerType === 'mouse') this.pointer = { x, y, on: true }
      const { held } = this
      if (!held || event.pointerId !== held.id) {
        const [now, was] = [this.hit(), this.hovered]
        if ((now ? cellKey(now) : '') !== (was ? cellKey(was) : '')) this.wake()
        return
      }
      const far = Math.hypot(x - held.x, y - held.y)
      if (!held.moved && far > held.slack) {
        held.moved = true
        // Start from where the slack ran out, so the wall doesn't jump.
        held.x += ((x - held.x) * held.slack) / far
        held.y += ((y - held.y) * held.slack) / far
        wall.grab()
        this.ringed = null
        el.setPointerCapture(held.id)
        root.dataset.dragging = 'true'
      }
      if (held.moved) wall.drag(x - held.x, y - held.y)
      held.path.push({ t, x, y })
      if (held.path.length > 12) held.path.shift()
      this.wake()
    })

    const release = event => {
      const { held } = this
      if (!held || event.pointerId !== held.id) return
      this.press.target = 0
      if (held.moved) {
        const [vx, vy] = velocity(held.path, event)
        wall.release(clamp(vx, -7, 7), clamp(vy, -7, 7), innerWidth < 600)
        delete root.dataset.dragging
      }
      this.held = null
      if (held.moved || held.caught) {
        ignoreClick = true
        setTimeout(() => { ignoreClick = false }, 60)
      }
      this.wake()
    }
    el.addEventListener('pointerup', release)
    el.addEventListener('pointercancel', release)
    el.addEventListener('pointerleave', event => {
      if (event.pointerType !== 'mouse' || this.held) return
      this.pointer.on = false
      this.wake()
    })

    el.addEventListener('click', event => {
      if (ignoreClick) return event.preventDefault()
      if (!plainClick(event)) return
      if (this.stage) this.leaveStage(true)
      const point = { x: event.clientX, y: event.clientY }
      const cell = this.hit(point) ?? this.arriving(point)
      if (!cell) return
      event.preventDefault()
      this.opening = cell
      this.onopen(wall.at(cell))
      this.opening = null
    })

    el.addEventListener('wheel', event => {
      if (event.ctrlKey) return
      event.preventDefault()
      if (this.stage && !this.stage.closing) return
      const unit = wheelUnit(event)
      wall.nudge(event.deltaX * unit, event.deltaY * unit)
      this.ringed = null
      this.wake()
    }, { passive: false })
  }

  // A card still in flight can be caught too.
  arriving({ x, y }) {
    const card = this.hanging.filter(c => this.flights.has(c.key) && c.alpha > 0.2 && Math.abs(c.x - x) < c.w / 2 && Math.abs(c.y - y) < c.h / 2).at(-1)
    if (!card) return null
    const [c, r] = card.key.split(':').map(Number)
    return { c, r }
  }

  // Keyboard: the wall follows the focus.
  focus(film) {
    if (this.view !== 'gallery') return
    if (this.stage) {
      if (this.stage.closing) this.ringed = this.wall.grid ? this.wall.nearest(film) : { c: this.stage.cell.c + this.reel.target - this.stage.at, r: this.stage.cell.r }
      return
    }
    const cell = this.stepping && this.wall.at(this.stepping) === film ? this.stepping : this.wall.nearest(film)
    if (!cell) return
    this.ringed = cell
    const { x, y } = this.wall.place(cell)
    this.wall.glide(x, y, 0.7)
    this.wake()
  }

  unfocus() {
    this.ringed = null
    this.wake()
  }

  // The film one step away, -1 for the title, null for nothing.
  toward(across, down) {
    const cell = this.wall.beside(this.ringed ?? this.wall.central() ?? { c: 0, r: 0 }, across, down)
    if (!cell) return null
    const film = this.wall.at(cell)
    if (film === -1) this.goHome()
    else this.stepping = cell
    return film
  }

  goHome() {
    this.ringed = null
    this.wall.glide(0, 0, 1)
    this.wake()
  }
}

// Speed over the last tenth of a second, in px per ms.
export function velocity(path, event) {
  const start = path.find(point => event.timeStamp - point.t < 100)
  if (!start) return [0, 0]
  const time = Math.max(event.timeStamp - start.t, 8)
  return [(event.clientX - start.x) / time, (event.clientY - start.y) / time]
}

export const wheelUnit = event => (event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? innerHeight * 0.8 : 1)
