
import test from 'node:test'
import assert from 'node:assert/strict'
import { artCoat, artEye, artEyeCurvature, artEyes, artMotion, artMouth, artMouths, reviewStates } from '../../src/shared/ui/persona-v2/art.ts'
import { createPersonaController } from '../../src/shared/ui/persona-v2/controller.ts'

test('authored silhouette keeps matching, finite cubic handles at both limits', () => {
  for (const direction of ['heritage', 'soft'] as const) {
    for (const step of [-1, -.5, 0, .5, 1]) {
      const curve = artCoat(direction, step * .17, step * .14, step * 8, step * .65)
      assert.doesNotMatch(curve, /NaN|Infinity/)
      assert.equal(curve.match(/C/g)?.length, 10)
      const points = curve.match(/-?\d+(?:\.\d+)?/g)!.map(Number)
      assert.ok(points.every((value, i) => value > (i % 2 === 0 ? 8 : 6) && value < (i % 2 === 0 ? 144 : 119)))
    }
  }
})

test('articulated face and body remain finite through every review track', () => {
  for (const state of reviewStates) {
    const controller = createPersonaController(() => .5)
    controller.setBase(state)
    for (let time = 0; time <= 1600; time += 16) {
      const frame = controller.advance(16, { art: true })
      const track = artMotion(state, frame.age)!
      assert.ok(Object.values(track).every(Number.isFinite))
      assert.doesNotMatch(artMouth(frame.mouth), /NaN|Infinity/)
      assert.doesNotMatch(artEye(frame.eyes[0]!, artEyeCurvature(state)), /NaN|Infinity/)
    }
  }
  assert.ok(Object.values(artEyes).every(([left, right, bend]) => artEye(left, bend) !== '' && artEye(right, bend) !== ''))
  assert.equal(new Set(Object.values(artMouths).map(artMouth)).size, 13)
})
