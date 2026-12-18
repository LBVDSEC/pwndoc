// CUSTOM ADDITION
const { parseWorkInstruction, inlineToText } = require('../src/lib/custom/work-instruction-parser');

module.exports = function() {
  describe('work-instruction-parser', () => {
    const types = (r) => r.nodes.map(n => n.type)
    const thrown = (fn) => { try { fn() } catch (e) { return e } return null }

    it('Parses headings and checklist items', () => {
      const r = parseWorkInstruction('# Demo\n## 1. Part\n### Sub\n- [x] Q one\n- [ ] Q two')
      expect(r.title).toBe('Demo')
      expect(types(r)).toEqual(['h1', 'h2', 'h3', 'item', 'item'])
      expect(r.nodes[3]).toEqual({type: 'item', text: 'Q one', depth: 0})
      expect(r.itemCount).toBe(2)
    })

    it('Ignores the checked state in the source', () => {
      const r = parseWorkInstruction('# D\n- [x] a\n- [X] b')
      r.nodes.forEach(n => expect(n.checked).toBeUndefined())
    })

    it('Derives depth from indentation and caps it at 3', () => {
      const r = parseWorkInstruction('# D\n- [ ] top\n    - [x] child\n\t- [ ] tab\n                - [ ] deep\n  - [ ] two spaces')
      expect(r.nodes.slice(1).map(n => n.depth)).toEqual([0, 1, 1, 3, 0])
    })

    it('Treats deeper headings as h3', () => {
      expect(types(parseWorkInstruction('# D\n#### Deep\n- [ ] a'))).toEqual(['h1', 'h3', 'item'])
    })

    it('Keeps plain lines as text nodes and skips blank lines and rules', () => {
      const r = parseWorkInstruction('# D\n\n- plain\nLoose text\n---\n- [ ] a\n')
      expect(r.nodes).toEqual([
        {type: 'h1', text: 'D', depth: 0},
        {type: 'text', text: 'plain', depth: 0},
        {type: 'text', text: 'Loose text', depth: 0},
        {type: 'item', text: 'a', depth: 0}
      ])
    })

    it('Accepts * and + as list markers and CRLF line endings', () => {
      expect(types(parseWorkInstruction('# D\r\n*   [ ] star\r\n+ [ ] plus'))).toEqual(['h1', 'item', 'item'])
    })

    it('Keeps all h1 headings and uses the first as title', () => {
      const r = parseWorkInstruction('# First\n- [ ] a\n# Second\n- [ ] b')
      expect(r.title).toBe('First')
      expect(types(r)).toEqual(['h1', 'item', 'h1', 'item'])
    })

    it('Falls back to the given title when there is no h1', () => {
      expect(parseWorkInstruction('## Part\n- [ ] a', 'demo').title).toBe('demo')
    })

    it('Rejects a document without checklist items', () => {
      expect(thrown(() => parseWorkInstruction('# Only title\ntext'))).toMatchObject({fn: 'BadParameters'})
    })

    it('Rejects non-string input', () => {
      expect(thrown(() => parseWorkInstruction(undefined))).toMatchObject({fn: 'BadParameters'})
    })

    it('Converts inline markdown to plain text', () => {
      expect(inlineToText('Via [myaccount.example.com?](http://myaccount.example.com/)')).toBe('Via myaccount.example.com? (http://myaccount.example.com/)')
      expect(inlineToText('[https://a.b/c](https://a.b/c)')).toBe('https://a.b/c')
      expect(inlineToText('See [https://a.b/c and more](https://a.b/c)')).toBe('See https://a.b/c and more')
      expect(inlineToText('`X-Frame-Options: SAMEORIGIN` **bold** __u__ *i*')).toBe('X-Frame-Options: SAMEORIGIN bold u i')
      expect(inlineToText('  many   spaces ')).toBe('many spaces')
    })

    it('Leaves HTML as literal text', () => {
      expect(inlineToText('<b>x</b>')).toBe('<b>x</b>')
    })

    it('Applies inline conversion to headings and items', () => {
      const r = parseWorkInstruction('# **Demo**\n- [ ] Check `nosniff` header')
      expect(r.title).toBe('Demo')
      expect(r.nodes[1].text).toBe('Check nosniff header')
    })
  })
}
