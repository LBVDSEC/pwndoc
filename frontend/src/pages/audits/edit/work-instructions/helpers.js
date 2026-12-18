// CUSTOM ADDITION
const LEVEL = { h1: 1, h2: 2, h3: 3 }

// Item ids from the heading at headingIndex up to the next heading of the same or a higher level
export function itemIdsUnder(nodes, headingIndex) {
  const level = LEVEL[nodes[headingIndex].type]
  const ids = []
  for (let i = headingIndex + 1; i < nodes.length; i++) {
    const node = nodes[i]
    if (LEVEL[node.type] && LEVEL[node.type] <= level) break
    if (node.type === 'item') ids.push(node._id)
  }
  return ids
}

export function countChecked(workInstructions) {
  let checked = 0
  let total = 0
  ;(workInstructions || []).forEach(wi => {
    (wi.nodes || []).forEach(node => {
      if (node.type !== 'item') return
      total++
      if (node.checked) checked++
    })
  })
  return { checked, total }
}
