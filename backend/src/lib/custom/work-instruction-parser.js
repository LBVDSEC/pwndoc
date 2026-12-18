// CUSTOM ADDITION
// Parses a work instruction (Markdown checklist) into a flat list of nodes.
// Source checkbox states are ignored: every item starts unchecked.

const ITEM_RE = /^(\s*)[-*+]\s+\[[ xX]\]\s+(.*)$/
const LIST_RE = /^(\s*)[-*+]\s+(.*)$/
const HEADING_RE = /^(#{1,6})\s+(.*)$/
const RULE_RE = /^\s*([-*_])(\s*\1){2,}\s*$/

function badParameters(message) {
    return {fn: 'BadParameters', message}
}

function indentDepth(indent) {
    const width = indent.replace(/\t/g, '    ').length
    return Math.min(3, Math.floor(width / 4))
}

function inlineToText(s) {
    let text = String(s)
    text = text.replace(/\[([^\]]*)\]\(([^)\s]*)\)/g, (m, label, url) => {
        label = label.trim()
        if (!label || label === url || label.includes(url)) return label || url
        return `${label} (${url})`
    })
    text = text.replace(/`([^`]*)`/g, '$1')
    text = text.replace(/(\*\*|__)(.+?)\1/g, '$2')
    text = text.replace(/(^|[^\w*])\*([^*\s][^*]*?)\*(?=[^\w*]|$)/g, '$1$2')
    return text.replace(/\s+/g, ' ').trim()
}

function parseWorkInstruction(markdown, fallbackTitle) {
    if (typeof markdown !== 'string')
        throw badParameters('Work instruction must be Markdown text')

    const nodes = []
    let title = null
    let itemCount = 0

    for (const line of markdown.replace(/\r\n?/g, '\n').split('\n')) {
        if (!line.trim() || RULE_RE.test(line)) continue

        let m
        if ((m = line.match(HEADING_RE))) {
            const level = Math.min(3, m[1].length)
            const text = inlineToText(m[2].replace(/\s#+\s*$/, ''))
            if (!text) continue
            if (level === 1 && title === null) title = text
            nodes.push({type: `h${level}`, text, depth: 0})
        }
        else if ((m = line.match(ITEM_RE))) {
            const text = inlineToText(m[2])
            if (!text) continue
            nodes.push({type: 'item', text, depth: indentDepth(m[1])})
            itemCount++
        }
        else if ((m = line.match(LIST_RE))) {
            const text = inlineToText(m[2])
            if (text) nodes.push({type: 'text', text, depth: indentDepth(m[1])})
        }
        else {
            const text = inlineToText(line)
            if (text) nodes.push({type: 'text', text, depth: 0})
        }
    }

    if (itemCount === 0)
        throw badParameters('Work instruction contains no checklist items (- [ ] ...)')

    return {title: title || fallbackTitle || 'Work instruction', nodes, itemCount}
}

module.exports = { parseWorkInstruction, inlineToText }
