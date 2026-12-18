// CUSTOM ADDITION
import { describe, it, expect } from 'vitest'
import { itemIdsUnder, countChecked } from '@/pages/audits/edit/work-instructions/helpers'

const nodes = [
  { _id: 'h1', type: 'h1', text: 'T' },
  { _id: 'h2a', type: 'h2', text: 'A' },
  { _id: 'i1', type: 'item', text: 'q1', depth: 0 },
  { _id: 'h3', type: 'h3', text: 'sub' },
  { _id: 'i2', type: 'item', text: 'q2', depth: 1 },
  { _id: 't1', type: 'text', text: 'note' },
  { _id: 'h2b', type: 'h2', text: 'B' },
  { _id: 'i3', type: 'item', text: 'q3', depth: 0 }
]

describe('work instruction helpers', () => {
  it('collects the items under a heading up to the next heading of the same or higher level', () => {
    expect(itemIdsUnder(nodes, 1)).toEqual(['i1', 'i2'])
    expect(itemIdsUnder(nodes, 3)).toEqual(['i2'])
    expect(itemIdsUnder(nodes, 0)).toEqual(['i1', 'i2', 'i3'])
    expect(itemIdsUnder(nodes, 6)).toEqual(['i3'])
  })

  it('counts checked items over several work instructions', () => {
    const wis = [
      { nodes: [{ type: 'item', checked: true }, { type: 'item', checked: false }, { type: 'h2' }] },
      { nodes: [{ type: 'item', checked: true }] }
    ]
    expect(countChecked(wis)).toEqual({ checked: 2, total: 3 })
    expect(countChecked([])).toEqual({ checked: 0, total: 0 })
    expect(countChecked(undefined)).toEqual({ checked: 0, total: 0 })
  })
})
