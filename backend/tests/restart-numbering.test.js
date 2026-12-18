// CUSTOM ADDITION
const { restartOrderedLists } = require('../src/lib/custom/restart-numbering');

module.exports = function() {
  describe('restart-numbering', () => {
    const numbering = '<w:numbering><w:abstractNum w:abstractNumId="7"></w:abstractNum>' +
      '<w:num w:numId="1"><w:abstractNumId w:val="3"/></w:num>' +
      '<w:num w:numId="2"><w:abstractNumId w:val="7"/></w:num>' +
      '<w:num w:numId="40"><w:abstractNumId w:val="9"/></w:num></w:numbering>'
    const li = (id, lvl = 0) => `<w:p><w:pPr><w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="${lvl}"/><w:numId w:val="${id}"/></w:numPr></w:pPr><w:r><w:t>x</w:t></w:r></w:p>`
    const p = '<w:p><w:r><w:t>tekst</w:t></w:r></w:p>'
    const ids = (xml) => [...xml.matchAll(/<w:numId w:val="(\d+)"\/>/g)].map(m => m[1])

    it('gives each ordered list its own num that restarts at 1', () => {
      const doc = `<w:body>${li(2)}${li(2)}${p}${li(2)}${li(2, 1)}${li(2)}</w:body>`
      const r = restartOrderedLists(doc, numbering)
      expect(ids(r.documentXml)).toEqual(['41', '41', '42', '42', '42'])
      expect(r.numberingXml).toContain('<w:num w:numId="41"><w:abstractNumId w:val="7"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/>')
      expect(r.numberingXml).toContain('<w:num w:numId="42"><w:abstractNumId w:val="7"/>')
      expect(r.numberingXml.endsWith('</w:numbering>')).toBe(true)
    })

    it('leaves bullets and template lists alone; bullets inside an ordered list do not split it', () => {
      const doc = `${li(1)}${li(2)}${li(1, 1)}${li(2)}${li(40)}`
      const r = restartOrderedLists(doc, numbering)
      expect(ids(r.documentXml)).toEqual(['1', '41', '1', '41', '40'])
    })

    it('does nothing without ordered lists or without num 2 in the template', () => {
      const doc = `${li(1)}${p}`
      expect(restartOrderedLists(doc, numbering)).toEqual({ documentXml: doc, numberingXml: numbering })
      const noNum2 = numbering.replace('<w:num w:numId="2"><w:abstractNumId w:val="7"/></w:num>', '')
      expect(restartOrderedLists(li(2), noNum2)).toEqual({ documentXml: li(2), numberingXml: noNum2 })
    })
  });
}
