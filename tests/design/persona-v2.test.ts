import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createPersonaController } from '../../src/shared/ui/persona-v2/controller.ts'
import { personaStateForEvent, personaEvents } from '../../src/shared/ui/persona-v2/events.ts'
import { personaStates } from '../../src/shared/ui/persona-v2/poses.ts'

test('all Persona states have finite frame geometry in motion and reduced motion', () => {
  for (const state of personaStates) {
    const controller = createPersonaController(() => .34)
    controller.setBase(state)
    for (let frame = 0; frame < 110; frame++) {
      const result = controller.advance(16, { still: frame > 100 })
      assert.equal(result.state, state)
      assert.ok([result.lift,result.squash,result.star,...result.mouth,...result.eyes].every(Number.isFinite))
      if (frame > 100) assert.equal(result.lift, 0)
    }
  }
})

test('Persona respects cooldown, priorities, and transient return to base', () => {
  const controller = createPersonaController(() => .5)
  assert.ok(controller.react('celebration'))
  assert.equal(controller.react('tap'), false)
  assert.equal(controller.advance(10).state, 'celebration')
  for (let frame=0; frame<105; frame++) controller.advance(16)
  assert.equal(controller.advance(16).state, 'idle')
  controller.setBase('offline')
  assert.equal(controller.react('celebration'), false)
  assert.equal(controller.advance(16).state, 'offline')
  assert.equal(personaStateForEvent('offline', 'chunkReceived'), 'offline')
  assert.equal(personaStateForEvent('offline', 'online'), 'reconnecting')
  assert.equal(personaEvents.taskCompleted, 'celebration')
})

test('wink is asymmetric and speech boundary changes the mouth while paused speech is still', () => {
  const model = createPersonaController(() => .6)
  model.blink('wink')
  model.advance(45)
  const blink = model.advance(45)
  assert.ok(blink.eyes[0]! < blink.eyes[1]! * .6)
  model.setBase('speaking')
  model.boundary()
  const a = model.advance(50)
  const b = model.advance(50)
  assert.notDeepEqual(a.mouth, b.mouth)
  model.setBase('paused')
  const paused = model.advance(0, {still:true})
  assert.deepEqual(model.advance(10, {still:true}).mouth, paused.mouth)
})
