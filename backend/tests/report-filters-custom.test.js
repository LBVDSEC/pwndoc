// CUSTOM ADDITION
const filters = require('../src/lib/custom/report-filters-custom.js').expressions.filters;

module.exports = function() {
  describe('report-filters-custom: targets table', () => {
    const affected = '<p><strong>Patch my PC – Intune connection</strong> (Application)</p>' +
      '<ul><li><p>Secret: looptijd 18.262 dagen</p></li></ul>' +
      '<p>Afas &amp; Co</p><p></p>'

    it('extractTargets (lines) strips markup, decodes entities and skips empty lines', () => {
      expect(filters.extractTargets(affected, 'lines')).toEqual([
        'Patch my PC – Intune connection (Application)',
        'Secret: looptijd 18.262 dagen',
        'Afas & Co'
      ])
    })

    it('generateTargetsTable handles characters outside the width table', () => {
      const xml = filters.generateTargetsTable(filters.extractTargets(affected, 'lines'))
      expect(xml.startsWith('<w:tbl>')).toBe(true)
      expect(xml).toContain('Patch my PC – Intune connection (Application)')
      expect(xml).toContain('Afas &amp; Co')
      expect(xml).not.toContain('NaN')
    })

    it('generateTargetsTable handles a very long target and an empty list', () => {
      const long = 'ë'.repeat(400)
      expect(filters.generateTargetsTable([long, 'a.nl'])).toContain(long)
      expect(filters.generateTargetsTable([])).toBe('')
    })
  });
}
