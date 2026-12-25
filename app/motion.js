// Small maths shared by everything that moves.
export const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value))
export const mix = (from, to, amount) => from + (to - from) * amount
export const wrap = (value, length) => ((value % length) + length) % length

export function ease(from, to, value) {
  const x = clamp((value - from) / (to - from))
  return x * x * (3 - 2 * x)
}

// How far to move towards a goal in this much time, whatever the frame rate.
export const chase = (elapsed, time) => 1 - Math.exp(-elapsed / time)

// Past an edge, the further you pull the less it gives.
export const rubber = (distance, limit) =>
  distance === 0 ? 0 : Math.sign(distance) * limit * (1 - 1 / ((Math.abs(distance) * 0.55) / limit + 1))

// `response` is roughly how long it takes, in seconds. Damping 1 never overshoots.
export class Spring {
  constructor(value = 0, response = 0.5, damping = 1) {
    this.value = this.target = value
    this.response = response
    this.damping = damping
    this.velocity = 0
  }

  jump(value) {
    this.value = this.target = value
    this.velocity = 0
  }

  step(elapsed) {
    const time = elapsed / 1000
    const omega = (2 * Math.PI) / this.response
    const offset = this.value - this.target
    if (this.damping >= 1) {
      const drive = this.velocity + omega * offset
      const decay = Math.exp(-omega * time)
      this.value = this.target + (offset + drive * time) * decay
      this.velocity = (this.velocity - omega * drive * time) * decay
      return
    }
    const fade = this.damping * omega
    const swing = omega * Math.sqrt(1 - this.damping ** 2)
    const lead = (this.velocity + fade * offset) / swing
    const decay = Math.exp(-fade * time)
    const [cos, sin] = [Math.cos(swing * time), Math.sin(swing * time)]
    this.value = this.target + decay * (offset * cos + lead * sin)
    this.velocity = decay * ((lead * swing - fade * offset) * cos - (offset * swing + fade * lead) * sin)
  }

  // Close enough counts as there.
  moving(close = 0.001) {
    if (Math.abs(this.value - this.target) > close || Math.abs(this.velocity) > close * 8) return true
    this.value = this.target
    this.velocity = 0
    return false
  }
}

// A box is described by its middle, so scaling and flying stay simple.
export function boxOf(element) {
  const { left, top, width, height } = element.getBoundingClientRect()
  return { x: left + width / 2, y: top + height / 2, w: width, h: height }
}

export const mixBox = (a, b, t) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), w: mix(a.w, b.w, t), h: mix(a.h, b.h, t) })
