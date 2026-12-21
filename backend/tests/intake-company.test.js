// CUSTOM ADDITION
const { companySuggestions } = require('../src/lib/custom/intake-company')

module.exports = function() {
  describe('intake-company', () => {
    const list = [
      { _id: 'a', name: 'Stichting Noordelijke Centrum VoorbeeldKeuze' },
      { _id: 'b', name: 'Stichting Voorbeeldkeuze123' },
      { _id: 'c', name: 'Gemeente Ergenshoven' },
      { _id: 'd', name: 'Gemeente Nergensdorp-Oost' },
      { _id: 'e', name: 'Testklant B.V.' },
    ]

    it('suggestsNearIdenticalNameFirst', () => {
      const s = companySuggestions('Noordelijk Centrum Voorbeeldkeuze', list)
      expect(s[0]).toEqual(expect.objectContaining({ _id: 'a', name: 'Stichting Noordelijke Centrum VoorbeeldKeuze' }))
      expect(s[0].exact).toBe(false)
    })

    it('ignoresLegalFormForExactMatch', () => {
      const s = companySuggestions('Testklant', list)
      expect(s[0]).toEqual(expect.objectContaining({ _id: 'e', exact: true }))
    })

    it('doesNotSuggestOtherMunicipality', () => {
      const s = companySuggestions('Gemeente Ergenshoven', list)
      expect(s.map(x => x._id)).toEqual(['c'])
      expect(s[0].exact).toBe(true)
    })

    it('handlesVeryLongNameQuickly', () => {
      const start = Date.now()
      const many = Array.from({ length: 300 }, (_, i) => ({ _id: String(i), name: 'Bedrijf ' + i }))
      expect(Array.isArray(companySuggestions('x'.repeat(200000), many))).toBe(true)
      expect(Date.now() - start).toBeLessThan(1000)
    })

    it('keepsArticlesInTheName', () => {
      // "De Voorbeeldbank" is not the same company as "Voorbeeldbank"
      const s = companySuggestions('Voorbeeldbank', [{ _id: 'x', name: 'De Voorbeeldbank' }])
      expect(s.length ? s[0].exact : false).toBe(false)
    })

    it('suggestsNothingForUnrelatedName', () => {
      expect(companySuggestions('Waterschap Fictiefland', list)).toEqual([])
      expect(companySuggestions('', list)).toEqual([])
    })
  })
}
