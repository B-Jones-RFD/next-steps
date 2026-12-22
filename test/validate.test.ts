import { describe, expect, it } from 'vitest'
import { checkPatch } from '../src/web/validate.js'

const form = (values: Record<string, string>) => {
  const data = new FormData()
  for (const [name, value] of Object.entries(values)) data.set(name, value)
  return data
}

describe('checkPatch', () => {
  it('gives null for a good form', () => {
    expect(
      checkPatch(form({ title: 'Pay rent', due: '', priority: 'normal' }))
    ).toBeNull()
  })

  it('gives every issue for a bad one', () => {
    expect(
      checkPatch(form({ title: ' ', due: '2026-02-30', priority: 'normal' }))
    ).toEqual({
      kind: 'invalid',
      issues: [
        { field: 'title', message: 'Title is required' },
        { field: 'due', message: "Due date isn't a real date" },
      ],
    })
  })
})
