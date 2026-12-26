import { Spring, chase, clamp, rubber, wrap } from './motion.js'

export const RATIO = 9 / 16
export const CAPTION = 29
const GLIDE = 330 // How long a throw takes to fade, in ms.
const even = value => Math.round(value / 2) * 2

export const cellKey = cell => cell.c + ':' + cell.r

// Where everything hangs, and how the wall moves. It knows nothing about drawing.
export class Wall {
  width = 1
  height = 1
  inset = { top: 84, bottom: 92, side: 24 }
  x = new Spring(0, 0.16)
  y = new Spring(0, 0.16)
  hand = null // Where the hand has the wall, while it does.
  zoom = 1
  throwX = 0
  throwY = 0
  grid = false
  order = []
  stride = 1
  cells = new Map() // Film to cell, when filtered into a grid.
  columns = 1
  gridY = 0
  bottom = 0 // How far the grid can scroll.
  grip = { x: 0, y: 0 }

  measure(width, height) {
    const before = { x: this.stepX, y: this.stepY }
    this.width = width
    this.height = height
    this.fit()
    // Keep looking at the same films when the window changes size.
    for (const [spring, scale] of [[this.x, this.stepX / before.x], [this.y, this.stepY / before.y]]) {
      if (this.grid || !Number.isFinite(scale)) continue
      const target = spring.target * scale
      spring.jump(spring.value * scale)
      spring.target = target
    }
  }

  fit() {
    const phone = this.width < 600
    this.gap = even(phone ? 14 : clamp(this.width * 0.0155, 14, 26))
    this.natural = even(phone ? this.width * 0.66 : clamp(this.width * 0.26, 240, 600))
    if (this.grid) return this.fitGrid(phone)
    this.size(this.natural)
  }

  size(width) {
    this.cardW = width
    this.cardH = even(width * RATIO)
    this.stepX = width + this.gap
    this.stepY = even(this.cardH + CAPTION + this.gap)
  }

  // The number of columns that shows the matches largest, without leaving many holes.
  fitGrid(phone) {
    const total = Math.max(this.order.length, 1)
    const { gap } = this
    const room = this.width - 2 * this.inset.side
    const tall = Math.max(this.height - this.inset.top - this.inset.bottom, 160)
    const widest = phone ? room * 0.86 : Math.min(room * 0.44, 660)
    let best = { columns: 1, width: 0, score: 0 }
    for (let columns = 1; columns <= total; columns++) {
      const rows = Math.ceil(total / columns)
      const width = Math.min(widest, (room - gap * (columns - 1)) / columns, ((tall - gap * (rows - 1)) / rows - CAPTION) / RATIO)
      const holes = (columns * rows - total) / (columns * rows)
      const score = width * (1 - 0.62 * holes)
      if (score > best.score) best = { columns, width, score }
    }
    const smallest = phone ? (room - gap) / 2 : Math.min(216, room / 3)
    if (best.width < smallest) {
      const columns = Math.max(1, Math.floor((room + gap) / (smallest + gap)))
      best = { columns, width: (room - gap * (columns - 1)) / columns }
    }
    this.size(2 * Math.floor(best.width / 2))
    this.columns = best.columns
    const rows = Math.ceil(total / best.columns)
    const used = rows * this.stepY - gap
    this.gridY = Math.round(this.inset.top + Math.max(0, tall - used) / 2 + this.cardH / 2 - this.middleY)
    this.cells = new Map(this.order.map((film, i) => [film, { c: i % best.columns, r: Math.floor(i / best.columns) }]))
    const over = this.gridY + this.middleY + (rows - 1) * this.stepY + this.cardH / 2 + CAPTION + this.inset.bottom - this.height
    this.bottom = over > 10 ? over : 0
  }

  hang(order, { grid }) {
    this.order = order
    this.grid = grid
    this.fit()
    if (!grid) this.findStride()
  }

  // Shift each row so that the same film never hangs close to itself.
  findStride() {
    const total = this.order.length
    let best = 0
    for (let stride = 1; stride < total; stride++) {
      let nearest = (total * this.stepX) / this.width
      for (let row = 1; row <= 10; row++) {
        const across = wrap(-row * stride, total)
        for (const columns of [across, across - total]) {
          const down = Math.max(0, row - (columns & 1 ? 0.5 : 0)) * this.stepY
          nearest = Math.min(nearest, Math.hypot((columns * this.stepX) / this.width, down / this.height))
        }
      }
      if (nearest > best) [best, this.stride] = [nearest, stride]
    }
  }

  get middleX() { return Math.round(this.width / 2) }
  get middleY() { return Math.round(this.height / 2) }
  get fits() { return this.grid && this.bottom === 0 }

  place({ c, r }) {
    if (!this.grid) return { x: c * this.stepX, y: (r + (c & 1 ? 0.5 : 0)) * this.stepY - 15 }
    return { x: (c - (Math.min(this.columns, this.order.length) - 1) / 2) * this.stepX, y: this.gridY + r * this.stepY }
  }

  // The film in a cell. -1 is the title, undefined is nothing.
  at({ c, r }) {
    if (!this.grid) return c === 0 && r === 0 ? -1 : this.order[wrap(c - 1 + r * this.stride, this.order.length)]
    return c >= 0 && c < this.columns ? this.order[r * this.columns + c] : undefined
  }

  box(cell) {
    const { x, y } = this.place(cell)
    return {
      x: this.middleX + (x - this.x.value) * this.zoom,
      y: this.middleY + (y - this.y.value) * this.zoom,
      w: this.cardW * this.zoom,
      h: this.cardH * this.zoom,
    }
  }

  get title() {
    return { x: this.middleX - this.x.value * this.zoom, y: this.middleY - this.y.value * this.zoom }
  }

  // Every cell in sight. The lens shows more than the window, so `reach` widens it.
  visible(reach = 1, shift = { x: 0, y: 0 }) {
    if (this.grid) return [...this.cells.values()]
    const [x, y] = [this.x.value + shift.x, this.y.value + shift.y]
    const across = ((this.width / 2) * reach) / this.zoom + this.cardW / 2
    const down = ((this.height / 2) * reach) / this.zoom + this.cardH / 2 + CAPTION * 1.5
    const cells = []
    for (let c = Math.ceil((x - across) / this.stepX); c <= (x + across) / this.stepX; c++) {
      const drop = c & 1 ? 0.5 : 0
      for (let r = Math.ceil((y - down) / this.stepY - drop); r <= (y + down) / this.stepY - drop; r++) cells.push({ c, r })
    }
    return cells
  }

  under(x, y) {
    const hits = cell => {
      const at = this.place(cell)
      return this.at(cell) >= 0 && Math.abs(x - at.x) <= this.cardW / 2 && y - at.y >= -this.cardH / 2 && y - at.y <= this.cardH / 2 + CAPTION
    }
    if (this.grid) return [...this.cells.values()].find(hits) ?? null
    const c = Math.round(x / this.stepX)
    const cell = { c, r: Math.round(y / this.stepY - (c & 1 ? 0.5 : 0)) }
    return hits(cell) ? cell : null
  }

  // The closest place this film hangs.
  nearest(film) {
    if (this.grid) return this.cells.get(film) ?? null
    const total = this.order.length
    const index = this.order.indexOf(film)
    if (index < 0) return null
    const [x, y] = [this.x.value, this.y.value]
    const middle = Math.round(y / this.stepY)
    let found = null
    let least = Infinity
    for (let r = middle - 8; r <= middle + 8; r++) {
      const first = wrap(index + 1 - r * this.stride, total)
      const near = first + total * Math.round((x / this.stepX - first) / total)
      for (const c of [near, near - total, near + total]) {
        if (c === 0 && r === 0) continue
        const at = this.place({ c, r })
        const far = Math.hypot((at.x - x) / this.width, (at.y - y) / this.height)
        if (far < least) [least, found] = [far, { c, r }]
      }
    }
    return found
  }

  // The cell nearest the middle of the window, the title's included.
  central(x = this.x.value, y = this.y.value) {
    const near = Math.round(x / this.stepX)
    const options = this.grid ? [...this.cells.values()] : []
    if (!this.grid) {
      for (let c = near - 1; c <= near + 1; c++) {
        const r = Math.round(y / this.stepY - (c & 1 ? 0.5 : 0))
        options.push({ c, r: r - 1 }, { c, r }, { c, r: r + 1 })
      }
    }
    let found = null
    let least = Infinity
    for (const cell of options) {
      const at = this.at(cell) === -1 ? { x: 0, y: 0 } : this.place(cell)
      const far = Math.hypot(at.x - x, at.y - y)
      if (far < least) [least, found] = [far, cell]
    }
    return found
  }

  beside(cell, across, down) {
    if (!this.grid) return { c: cell.c + across, r: cell.r + down }
    const index = cell.r * this.columns + cell.c + across + down * this.columns
    return this.cells.get(this.order[index]) ?? null
  }

  within(x, y) {
    return this.grid ? { x: 0, y: clamp(y, 0, this.bottom) } : { x, y }
  }

  grab() {
    this.throwX = this.throwY = 0
    this.grip = { x: this.x.value, y: this.y.value }
    this.hand = { ...this.grip }
  }

  drag(dx, dy) {
    const to = { x: this.grip.x - dx / this.zoom, y: this.grip.y - dy / this.zoom }
    const edge = this.within(to.x, to.y)
    this.hand = { x: edge.x + rubber(to.x - edge.x, this.width * 0.3), y: edge.y + rubber(to.y - edge.y, this.height * 0.3) }
  }

  // Speeds in px per ms. `land` aims the throw so that it ends on a card.
  release(speedX, speedY, land) {
    if (this.hand) {
      this.x.jump(this.hand.x)
      this.y.jump(this.hand.y)
      this.hand = null
    }
    this.throwX = -speedX / this.zoom
    this.throwY = -speedY / this.zoom
    if (!land || this.grid) return
    const cell = this.central(this.x.target + this.throwX * GLIDE, this.y.target + this.throwY * GLIDE)
    const end = this.at(cell) === -1 ? { x: 0, y: 0 } : this.place(cell)
    this.throwX = (end.x - this.x.target) / GLIDE
    this.throwY = (end.y - this.y.target) / GLIDE
  }

  nudge(dx, dy) {
    // A trackpad is smooth by itself. A mouse wheel jumps, so those jumps are rounded off.
    this.glide(this.x.target + dx / this.zoom, this.y.target + dy / this.zoom, Math.hypot(dx, dy) < 60 ? 0.07 : 0.2)
  }

  glide(x, y, response = 0.85) {
    this.throwX = this.throwY = 0
    const to = this.within(x, y)
    this.x.response = this.y.response = response
    this.x.target = to.x
    this.y.target = to.y
  }

  look(x, y) {
    this.throwX = this.throwY = 0
    this.hand = null
    this.x.jump(Math.round(x))
    this.y.jump(Math.round(y))
  }

  halt() { this.look(this.x.value, this.y.value) }

  // Bring a grid cell into view at once.
  reveal(cell) {
    const { y } = this.place(cell)
    const half = this.height / 2
    const to = clamp(this.y.value, y + this.cardH / 2 + CAPTION + this.inset.bottom - half, y - this.cardH / 2 - this.inset.top + half)
    this.look(0, this.within(0, to).y)
  }

  step(elapsed) {
    if (this.hand) {
      // No spring in between: the wall is wherever the finger is.
      for (const [spring, to] of [[this.x, this.hand.x], [this.y, this.hand.y]]) {
        const speed = elapsed ? ((to - spring.value) / elapsed) * 1000 : spring.velocity
        const calmer = spring.velocity + (speed - spring.velocity) * chase(elapsed, 40)
        spring.jump(to)
        spring.velocity = Math.abs(calmer) < 1 ? 0 : calmer
      }
      return
    }
    if (this.throwX || this.throwY) {
      const fade = Math.exp(-elapsed / GLIDE)
      this.x.jump(this.x.value + this.throwX * GLIDE * (1 - fade))
      this.y.jump(this.y.value + this.throwY * GLIDE * (1 - fade))
      this.throwX *= fade
      this.throwY *= fade
      this.x.velocity = this.throwX * 1000
      this.y.velocity = this.throwY * 1000
      if (Math.hypot(this.throwX, this.throwY) < 0.012) {
        // The last few pixels, to exactly where it was going.
        const [x, y] = [this.x.value + this.throwX * GLIDE, this.y.value + this.throwY * GLIDE]
        const speeds = [this.x.velocity, this.y.velocity]
        this.glide(x, y, 0.4)
        ;[this.x.velocity, this.y.velocity] = speeds
      }
      if (!this.grid) return
    } else if (Math.hypot(this.x.velocity, this.y.velocity) < 24) {
      // Rest on whole pixels, so pictures and type are sharp.
      this.x.target = Math.round(this.x.target)
      this.y.target = Math.round(this.y.target)
    }
    if (this.grid) {
      const edge = this.within(this.x.target, this.y.target)
      if (edge.x !== this.x.target || edge.y !== this.y.target) this.glide(edge.x, edge.y, 0.36)
      else if (this.throwX || this.throwY) return
    }
    this.x.step(elapsed)
    this.y.step(elapsed)
  }

  get moving() {
    if (this.hand) return this.hand.x !== this.x.value || this.hand.y !== this.y.value || this.speed > 0
    if (this.throwX || this.throwY) return true
    const [x, y] = [this.x.moving(0.05), this.y.moving(0.05)]
    return x || y
  }

  get speed() { return Math.hypot(this.x.velocity, this.y.velocity) }
}
