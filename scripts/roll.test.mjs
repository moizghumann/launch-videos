import assert from 'node:assert/strict'
import { test } from 'node:test'
import { plan, strip, turn } from '../app/roll.js'

// Short, so a plan reads like the number it makes: what stays as it is, and [was, is] for each place that turns.
const turned = (from, to) => plan(from, to)?.pieces.map(({ text, was }) => (was === undefined ? text : [was, text]))
const shifts = (from, to) => plan(from, to).pieces.map(({ x }) => Number(x.toFixed(2)))

test('only the digits that changed turn, each in its own place', () => {
  assert.deepEqual(turned('120 films', '130 films'), ['1', ['2', '3'], '0 films'])
  assert.deepEqual(turned('42% of 36', '47% of 58'), ['4', ['2', '7'], '% of ', ['3', '5'], ['6', '8']])
  assert.equal(plan('286 launches', '286 launches'), null)
  assert.equal(plan('', '286 launches'), null)
})

test('places come and go at the end of the number they’re on', () => {
  assert.deepEqual(turned('100%', '42%'), [['1', ''], ['0', '4'], ['0', '2'], '%'])
  assert.deepEqual(turned('8', '1,024'), [['', '1'], ['', ','], ['', '0'], ['', '2'], ['8', '4']])
  assert.deepEqual(turned('1.2M views', '954K views'), [['', '9'], ['', '5'], ['1', '4'], ['.', ''], ['2', ''], ['M', 'K'], ' views'])
})

test('turns up when the number grew, whatever its digits did', () => {
  const up = (from, to) => plan(from, to).pieces.find(({ was }) => was !== undefined).up
  assert.deepEqual([['19', '20'], ['999K', '1.2M'], ['9:59 PM', '10:00 PM']].map(pair => up(...pair)), [true, true, true])
  assert.deepEqual([['20', '19'], ['1.2M', '999K'], ['1,024', '980']].map(pair => up(...pair)), [false, false, false])
})

test('a number turns only if it still says how much of the same thing', () => {
  assert.deepEqual(turned('337 films', '92 of 337 films'), [['3', ''], ['3', '9'], ['7', '2'], ' of 337 films'])
  assert.deepEqual(turned('3rd most seen of 96', '12th most seen of 96'), [['', '1'], ['3', '2'], 'th most seen of 96'])
  // Seconds never turn into minutes.
  assert.deepEqual(turned('1m 20s', '1m 45s'), ['1m ', ['2', '4'], ['0', '5'], 's'])
  for (const [from, to] of [['45s', '1m 20s'], ['next in 5m', 'next in 2h'], ['42% of 36', 'only 3'], ['Most seen of 96', '3rd most seen of 96'], ['4 likes', 'No public numbers']]) assert.equal(plan(from, to), null)
})

test('what’s still there starts from where it was', () => {
  // A digit less in front: everything after it was one digit further along.
  assert.deepEqual(shifts('100%', '42%'), [0, 1, 1, 1])
  assert.equal(plan('100%', '42%').grown, -1)
  // Two more in front, and they come along with the digit that was there.
  assert.deepEqual(shifts('9 films', '120 films'), [-2, -2, -2, -2])
  assert.deepEqual(shifts('42', '47'), [0, 0])
})

test('a place that’s still turning is part of the next plan, even if its digit is the same', () => {
  assert.deepEqual(plan('42', '47', new Set(['0:1'])).pieces.map(({ was, text }) => [was, text]), [['4', '4'], ['2', '7']])
  assert.deepEqual(plan('42', '42', new Set(['0:0'])).pieces.map(({ key }) => key), [undefined, '0:0'])
  // Said again halfway, a number went neither up nor down. Its digits go on the way they were going.
  assert.equal(plan('42', '42', new Set(['0:0'])).pieces[1].up, undefined)
})

test('turns the way the number went, and only goes back when it’s just past', () => {
  assert.deepEqual([turn(3, 7, true), turn(7, 3, true), turn(7, 3, false), turn(9, 0, true), turn(0, 9, false)], [4, 6, -4, 1, -1])
  assert.equal(turn(5, 5, true), 0)
  assert.equal(turn(5.5, 7, true), 1.5)
  assert.equal(turn(5.5, 5, true), -0.5)
  assert.equal(turn(5.5, 6, false), 0.5)
})

test('has every digit it goes past, stacked over it going up and under it going down', () => {
  assert.equal(strip(7, 4), '3\n4\n5\n6')
  assert.equal(strip(1, 3), '8\n9\n0')
  assert.equal(strip(3, -4), '4\n5\n6\n7')
  assert.equal(strip(7, 1.5), '5\n6')
})
