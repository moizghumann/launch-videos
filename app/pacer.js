const ENOUGH = 24 // Frames to judge by.
const LATE = 21 // A usual frame longer than this, in ms, looks slow.
const WORTH = 0.85 // A step down has to make frames at least this much shorter.

// Watches how long frames take and says how many steps to ease off by, 0 being the full picture.
// If easing off doesn't help, the pictures weren't to blame (a phone saving its battery, say),
// so it goes back and leaves it at that.
export class Pacer {
  times = []
  tried = null

  constructor(step, most, done = false) {
    Object.assign(this, { step, most, done })
  }

  // Returns the new step, or null to stay.
  hear(elapsed) {
    if (this.done || elapsed <= 0 || elapsed > 100) return null
    this.times.push(elapsed)
    if (this.times.length < ENOUGH) return null
    const usual = this.times.sort((a, b) => a - b)[ENOUGH / 2]
    this.times = []
    const { tried } = this
    this.tried = null
    if (tried && usual > tried.usual * WORTH) {
      this.done = true
      return (this.step = tried.step)
    }
    if (usual <= LATE || this.step >= this.most) return null
    this.tried = { usual, step: this.step }
    return ++this.step
  }
}
