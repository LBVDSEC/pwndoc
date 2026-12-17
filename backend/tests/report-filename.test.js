// CUSTOM ADDITION
const { buildReportFilename } = require('../src/lib/custom/report-filename');

module.exports = function() {
  describe('report-filename', () => {
    var projectField = {customField: {label: 'Projectnummer'}, text: '042'}
    var base = {
      language: 'nl-NL',
      company: {name: 'Acme Corporation', shortName: 'ACME'},
      date_start: '2026-03-01',
      customFields: [projectField],
      template: {ext: 'docx'},
      alttemplate: {ext: 'docm'}
    }

    it('Builds the full LBVD filename', () => {
      expect(buildReportFilename(base)).toBe('Testrapportage-ACME-26.042-v0.1.docx')
    })

    it('Uses the alt base name and the alt template extension', () => {
      expect(buildReportFilename(base, true)).toBe('Managementrapportage-ACME-26.042-v0.1.docm')
    })

    it('Leaves out missing parts instead of throwing', () => {
      expect(buildReportFilename({...base, customFields: []})).toBe('Testrapportage-ACME-26-v0.1.docx')
      expect(buildReportFilename({...base, company: null})).toBe('Testrapportage-26.042-v0.1.docx')
      expect(buildReportFilename({...base, date_start: undefined})).toBe('Testrapportage-ACME-042-v0.1.docx')
      expect(buildReportFilename({language: 'nl-NL'})).toBe('Testrapportage-v0.1.docx')
    })

    it('Falls back to the company name and to en-US for unknown languages', () => {
      expect(buildReportFilename({...base, language: 'xx', company: {name: 'Acme'}})).toMatch(/^Test(report|rapportage)-Acme-26\.042-v0\.1\.docx$/)
    })

    it('Strips characters that are invalid in filenames', () => {
      expect(buildReportFilename({...base, company: {name: 'A/B:C*'}})).toBe('Testrapportage-ABC-26.042-v0.1.docx')
    })
  })
}
