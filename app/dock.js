import { one, root, typing } from './dom.js'
import { Spring, clamp } from './motion.js'

const RADIUS = 8
const calm = matchMedia('(prefers-reduced-motion: reduce)')

// The bar at the bottom. Its glass is a single shape that springs between sizes.
export class Dock {
  el = one('[data-dock]')
  glass = one('[data-glass]')
  bars = { browse: one('[data-bar="browse"]'), stage: one('[data-bar="stage"]') }
  // What opens above each bar, and the button that opens it.
  trays = { browse: one('[data-tray]'), stage: one('[data-breakdown]') }
  buttons = { browse: one('[data-filter]'), stage: one('[data-pulse]') }
  w = new Spring(0, 0.34, 0.88)
  h = new Spring(0, 0.34, 0.95)
  size = { w: 0, h: 0 }
  sizes = new Map() // Of the bars and the tray, as last seen.
  mode = 'browse'
  open = false
  keyboard = 0
  raf = 0

  // `onroom` hears how much of the window's bottom the dock covers, and `onopen` that a tray is about to open.
  constructor({ onroom, onopen }) {
    Object.assign(this, { onroom, onopen })
    for (const button of Object.values(this.buttons)) {
      button.addEventListener('click', event => {
        event.preventDefault()
        this.choose(!this.open)
      })
    }
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !this.open || typing(event.target)) return
      event.stopImmediatePropagation()
      if (this.tray.contains(document.activeElement)) this.buttons[this.mode].focus()
      this.choose(false)
    })
    document.addEventListener('click', event => {
      if (this.open && !event.defaultPrevented && !this.el.contains(event.target)) this.choose(false)
    })
    const watch = new ResizeObserver(entries => {
      for (const { target, borderBoxSize: [{ inlineSize, blockSize }] } of entries) this.sizes.set(target, { w: Math.round(inlineSize), h: Math.round(blockSize) })
      this.shape()
    })
    for (const part of [...Object.values(this.bars), ...Object.values(this.trays)]) watch.observe(part)
    addEventListener('resize', () => {
      this.below = null
      this.shape()
    })

    // Stay above a phone's keyboard.
    const view = window.visualViewport
    const lift = () => {
      const up = view && typing(document.activeElement) ? Math.max(0, Math.round(innerHeight - view.height - view.offsetTop)) : 0
      if (up === this.keyboard) return
      this.keyboard = up
      root.style.setProperty('--keyboard', up + 'px')
      this.shape()
    }
    view?.addEventListener('resize', lift)
    view?.addEventListener('scroll', lift)
    this.el.addEventListener('focusout', () => setTimeout(lift, 60))
  }

  get tray() { return this.trays[this.mode] }

  show(mode) {
    this.choose(false)
    if (mode === this.mode) return
    this.mode = this.el.dataset.mode = mode
    for (const [name, bar] of Object.entries(this.bars)) bar.inert = name !== mode
    this.shape()
  }

  choose(open) {
    if (open === this.open) return
    if (open) this.onopen(this.mode)
    this.open = open
    this.el.toggleAttribute('data-choosing', open)
    this.buttons[this.mode].setAttribute('aria-expanded', String(open))
    this.tray.inert = !open
    if (open && this.mode === 'stage') this.tray.focus({ preventScroll: true })
    this.shape()
  }

  shape() {
    const [bar, tray] = [this.bars[this.mode], this.tray].map(part => this.sizes.get(part) ?? { w: part.offsetWidth, h: part.offsetHeight })
    const { w } = bar
    const h = bar.h + (this.open ? tray.h : 0)
    if (!w || !h) return
    if (w !== this.size.w || h !== this.size.h) {
      const first = !this.size.w
      this.size = { w, h }
      this.glass.style.width = w + 'px'
      this.glass.style.height = h + 'px'
      this.w.target = w
      this.h.target = h
      if (first || calm.matches) {
        this.w.jump(w)
        this.h.jump(h)
      }
      this.draw()
      if (!this.raf) {
        this.last = performance.now()
        this.raf = requestAnimationFrame(now => this.step(now))
      }
    }
    this.below ??= innerHeight - this.el.offsetTop - this.el.offsetHeight
    // The breakdown lies over the film, which stays where it is.
    this.onroom(this.below + (this.mode === 'stage' ? bar.h : h) + 24 + this.keyboard)
  }

  step(now) {
    this.raf = 0
    const elapsed = clamp(now - this.last, 0, 50)
    this.last = now
    let busy = false
    for (const spring of [this.w, this.h]) {
      if (!spring.moving(0.1)) continue
      spring.step(elapsed)
      busy = true
    }
    this.draw()
    if (busy) this.raf = requestAnimationFrame(next => this.step(next))
  }

  // Scaled rather than resized, with the corners corrected so they stay round.
  draw() {
    const [x, y] = [this.w.value / this.size.w, this.h.value / this.size.h]
    const still = Math.abs(x - 1) < 4e-4 && Math.abs(y - 1) < 4e-4
    this.glass.style.transform = still ? '' : `scale(${x.toFixed(4)}, ${y.toFixed(4)})`
    this.glass.style.borderRadius = still ? '' : `${(RADIUS / x).toFixed(2)}px / ${(RADIUS / y).toFixed(2)}px`
  }
}

// The scale under the stage. Its needle is the film you're on, and dragging it scrubs.
export class Ruler {
  el = one('[data-ruler]')
  needle = document.createElement('b')
  marks = []
  raised = []
  total = 0
  at = 0

  constructor({ slide, go }) {
    let dragging = false
    const indexAt = event => {
      const { left, width } = this.el.getBoundingClientRect()
      return clamp((event.clientX - left - 8) / (width - 16)) * (this.total - 1)
    }
    this.el.addEventListener('pointerdown', event => {
      if (event.button !== 0 || this.total < 2) return
      dragging = true
      this.el.setPointerCapture(event.pointerId)
      slide(indexAt(event))
    })
    this.el.addEventListener('pointermove', event => dragging && slide(indexAt(event)))
    const drop = event => {
      if (!dragging) return
      dragging = false
      go(Math.round(indexAt(event)))
    }
    this.el.addEventListener('pointerup', drop)
    this.el.addEventListener('pointercancel', drop)
  }

  measure(total) {
    this.total = total
    this.marks = Array.from({ length: Math.min(total, 60) }, () => document.createElement('i'))
    this.raised = []
    this.el.replaceChildren(...this.marks, this.needle)
    this.el.setAttribute('aria-valuemax', String(Math.max(total, 1)))
    this.follow(this.at)
  }

  // `index` may lie between films, or between the last and the first.
  follow(index) {
    this.at = index
    const { total, marks } = this
    if (!total) return
    const place = ((index % total) + total) % total
    const past = Math.max(0, place - (total - 1))
    const x = total > 1 ? (past ? Number(past < 0.5) : place / (total - 1)) : 0.5
    this.needle.style.transform = `translateX(${(x * 100).toFixed(3)}%)`
    this.needle.style.opacity = String(past ? Math.abs(1 - 2 * past) : 1)
    const mark = x * (marks.length - 1)
    const near = []
    for (let i = Math.max(0, Math.floor(mark) - 3); i <= Math.min(marks.length - 1, Math.ceil(mark) + 3); i++) {
      marks[i].style.transform = `scaleY(${(1 + 1.1 * Math.exp(-((i - mark) ** 2) / 1.6)).toFixed(3)})`
      near.push(i)
    }
    for (const i of this.raised) if (!near.includes(i) && marks[i]) marks[i].style.transform = ''
    this.raised = near
  }

  say(index, name) {
    this.el.setAttribute('aria-valuenow', String(index + 1))
    this.el.setAttribute('aria-valuetext', `${name}, ${index + 1} of ${this.total}`)
  }
}
