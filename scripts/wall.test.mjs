import assert from 'node:assert/strict'
import { test } from 'node:test'
import { swiped } from '../app/motion.js'
import { Pacer } from '../app/pacer.js'
import { Wall } from '../app/wall.js'

const wallOf = (width = 390, height = 844) => {
  const wall = new Wall()
  wall.measure(width, height)
  wall.hang(Array.from({ length: 40 }, (_, i) => i), { grid: false })
  return wall
}

test('the wall is exactly where the finger is', () => {
  const wall = wallOf()
  wall.grab()
  wall.drag(-37, 81)
  wall.step(16)
  assert.deepEqual([wall.x.value, wall.y.value], [37, -81])
})

test('a throw ends on a card, whatever the frame rate', () => {
  const ends = [8, 16, 33].map(frame => {
    const wall = wallOf()
    wall.grab()
    wall.drag(-20, -30)
    wall.step(frame)
    wall.release(-1.4, -0.9, true)
    for (let i = 0; i < 1000 && wall.moving; i++) wall.step(frame)
    assert.equal(wall.moving, false)
    const { x, y } = wall.place(wall.central())
    assert.deepEqual([wall.x.value, wall.y.value], [Math.round(x), Math.round(y)])
    return [wall.x.value, wall.y.value].join()
  })
  assert.equal(new Set(ends).size, 1)
})

test('swipes move one film, slow or quick, and can be taken back', () => {
  assert.equal(swiped(0.25, 0.05), 1)
  assert.equal(swiped(-0.25, 0), -1)
  assert.equal(swiped(0.1, 0.1), 0)
  assert.equal(swiped(0.1, 0.6), 1)
  assert.equal(swiped(-0.3, -4.5), -3)
  assert.equal(swiped(0.3, -0.6), 0)
  assert.equal(swiped(1.7, 0), 2)
})

const listen = (pacer, frame, count = 24) => Array.from({ length: count }, () => pacer.hear(frame(pacer.step))).filter(step => step !== null)

test('draws less on a slow machine, as far as it helps', () => {
  const pacer = new Pacer(0, 3)
  const heard = listen(pacer, step => [40, 30, 18, 12][step], 240)
  assert.deepEqual(heard, [1, 2])
  assert.equal(pacer.step, 2)
})

test('keeps the full picture where drawing less changes nothing', () => {
  const pacer = new Pacer(0, 3)
  assert.deepEqual(listen(pacer, () => 33, 240), [1, 0])
  assert.equal(pacer.done, true)
  assert.deepEqual(listen(new Pacer(0, 3, true), () => 33, 240), [])
  assert.deepEqual(listen(new Pacer(0, 3), () => 16.7, 240), [])
})
