// Stands in for the gallery where the wall can't be drawn, or motion isn't wanted. Same calls, no movement.
export class Flat {
  stage = null
  reel = { value: 0, target: 0 }
  stageBox = () => ({})
  onreel = () => {}

  constructor(films, view) {
    this.view = view
    this.order = films.map(film => film.index)
  }

  filmAt(index) {
    const { length } = this.order
    return length >= 5 ? this.order[((index % length) + length) % length] : this.order[index]
  }

  find(order) { this.order = order }

  to(view, apply) {
    apply()
    this.view = view
  }

  open(film) {
    this.stage = { closing: false }
    this.go(Math.max(0, this.order.indexOf(film)))
  }

  go(index) {
    this.reel.value = this.reel.target = index
    this.show()
  }

  show() {
    if (this.stage) this.onreel({ u: 1, reel: this.reel.value, low: 0, centre: { film: this.filmAt(this.reel.value), ...this.stageBox().frame }, resting: true })
  }

  close() {
    this.stage = null
    this.onreel({ u: 0, reel: this.reel.value, low: 0 })
  }

  fit() { this.show() }
  slide() {}
  pull() {}
  unpull() {}
  point() {}
  focus() {}
  unfocus() {}
  toward() { return null }
  goHome() { scrollTo({ top: 0 }) }
  scrolled() {}
  hurry() {}
}
