import { describe, expect, it } from 'vitest'
import { layoutTree, type TreeNode } from './FamilyTree'

const n = (id: number, parent: number | null, birth: number): TreeNode =>
  ({ id, parent, birth_tick: birth, death_tick: null, generation: 0, phenotype: { primary_rgb: '#ffffff' } as TreeNode['phenotype'] })

describe('layoutTree', () => {
  it('places children directly under their parent in birth order', () => {
    const rows = layoutTree([n(1, null, 0), n(3, 1, 50), n(2, 1, 20), n(4, 2, 60)])
    expect(rows.map((r) => r.node.id)).toEqual([1, 2, 4, 3])
    expect(rows.map((r) => r.parentRow)).toEqual([null, 0, 1, 0])
    expect(rows.map((r) => r.depth)).toEqual([0, 1, 2, 1])
  })

  it('treats nodes with a missing parent as roots and never drops nodes', () => {
    const rows = layoutTree([n(5, 99, 10), n(6, 5, 20), n(7, null, 0)])
    expect(rows).toHaveLength(3)
    expect(rows.filter((r) => r.parentRow === null).map((r) => r.node.id).sort()).toEqual([5, 7])
  })
})
