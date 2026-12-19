// CUSTOM ADDITION
const { parseIntake, suggestedName } = require('../src/lib/custom/intake-parser')
const { buildFakeIntake, buildOtherDocx } = require('./helpers/fake-intake')

module.exports = function() {
  describe('intake-parser', () => {
    it('parsesNlForm', () => {
      const p = parseIntake(buildFakeIntake({locale: 'nl-NL'}))
      expect(p.formLocale).toBe('nl-NL')
      expect(p.language).toBe('nl-NL')
      expect(p.projectNumber).toBe('0001')
      expect(p.companyName).toBe('Testklant')
      expect(p.contactName).toBe('K. Test')
      expect(p.contactEmail).toBe('k.test@example.org')
      expect(p.reviewerNames).toEqual(['A. Leider'])
      expect(p.pentesterNames).toEqual(['P. Tester'])
      expect(p.dateStart).toBe('2026-11-30')
      expect(p.dateEnd).toBe('2026-12-02')
      expect(p.waar).toEqual(['Kantoor'])
      expect(p.answers.transparency).toMatch(/white-box/)
      expect(p.answers.credentials).toMatch(/privileged/)
      expect(p.questions).toHaveLength(2)
      expect(suggestedName(p)).toBe('Testklant - 0001')
    })

    it('parsesEnForm', () => {
      const p = parseIntake(buildFakeIntake({locale: 'en-US', lang: 1, dates: ['30 November 2026', '2 December 2026', '-', '-']}))
      expect(p.formLocale).toBe('en-US')
      expect(p.language).toBe('en-US')
      expect(p.projectNumber).toBe('0001')
      expect(p.companyName).toBe('Testklant')
      expect(p.dateStart).toBe('2026-11-30')
      expect(p.dateEnd).toBe('2026-12-02')
      expect(p.waar).toEqual(['Kantoor'])
      expect(p.pentesterNames).toEqual(['P. Tester'])
    })

    it('tablesAsHtml', () => {
      const p = parseIntake(buildFakeIntake({locale: 'nl-NL'}))
      const r = p.tables.reikwijdte
      expect(r).toMatch(/^<table/)
      expect(r).toMatch(/colspan="3"/)
      expect(r).toMatch(/colspan="5"/)
      expect(r).toMatch(/☒\s*Nederlands/)
      expect(r).toMatch(/☐\s*Engels/)
      expect(r).not.toMatch(/[¨þ\uF0A8\uF0FE]/)
      expect(r).toMatch(/<th[^>]*>/)
      expect(p.tables.projectinformatie).toMatch(/rowspan="2"/)
      expect(p.tables.doelobjecten.match(/<tr>/g)).toHaveLength(3)
      expect(p.tables.doelobjecten).toMatch(/app\.example\.test/)
    })

    it('raggedRowIsStretchedToFullWidth', () => {
      const p = parseIntake(buildFakeIntake({locale: 'nl-NL', raggedDays: true}))
      const row = p.tables.reikwijdte.match(/<tr>(?:(?!<\/tr>).)*30 november 2026(?:(?!<\/tr>).)*<\/tr>/)[0]
      const spans = (row.match(/<td[^>]*>/g)).map(td => parseInt((td.match(/colspan="(\d+)"/) || [0, 1])[1], 10))
      expect(spans.reduce((a, b) => a + b, 0)).toBe(6)
    })

    it('escapesHtmlInCells', () => {
      const p = parseIntake(buildFakeIntake({locale: 'nl-NL', template: true}))
      expect(p.tables.reikwijdte).not.toMatch(/<Datum>/)
      expect(p.tables.reikwijdte).toMatch(/&lt;Datum&gt;/)
    })

    it('skipsPlaceholders', () => {
      const p = parseIntake(buildFakeIntake({locale: 'nl-NL', template: true}))
      expect(p.companyName).toBeNull()
      expect(p.contactName).toBeNull()
      expect(p.contactEmail).toBeNull()
      expect(p.projectNumber).toBeNull()
      expect(p.dateStart).toBeNull()
      expect(p.dateEnd).toBeNull()
      expect(p.pentesterNames).toEqual([])
      expect(p.warnings.length).toBeGreaterThan(0)
      expect(suggestedName(p)).toBeNull()
    })

    it('skipsEnPlaceholders', () => {
      const p = parseIntake(buildFakeIntake({locale: 'en-US', template: true}))
      expect(p.companyName).toBeNull()
      expect(p.contactName).toBeNull()
      expect(p.projectNumber).toBeNull()
    })

    it('rejectsNonIntake', () => {
      expect(() => parseIntake(buildOtherDocx())).toThrow(expect.objectContaining({fn: 'BadParameters'}))
      expect(() => parseIntake(Buffer.from('geen zip'))).toThrow(expect.objectContaining({fn: 'BadParameters'}))
    })

    it('ignoresPrototypeMonthNames', () => {
      const p = parseIntake(buildFakeIntake({locale: 'nl-NL', dates: ['1 constructor 2026', '2 tostring 2026', '-', '-']}))
      expect(p.dateStart).toBeNull()
      expect(p.dateEnd).toBeNull()
    })

    it('rejectsDeeplyNestedXml', () => {
      const PizZip = require('pizzip')
      const zip = new PizZip(buildFakeIntake({locale: 'nl-NL'}))
      const xml = zip.file('word/document.xml').asText()
      const deep = '<w:sdt><w:sdtContent>'.repeat(20000) + '</w:sdtContent></w:sdt>'.repeat(20000)
      zip.file('word/document.xml', xml.replace('<w:body>', '<w:body>' + deep))
      expect(() => parseIntake(zip.generate({type: 'nodebuffer'}))).toThrow(expect.objectContaining({fn: 'BadParameters'}))
    })

    it('rejectsZipBombWithLyingSize', () => {
      const PizZip = require('pizzip')
      const zip = new PizZip(buildFakeIntake({locale: 'nl-NL'}))
      const xml = zip.file('word/document.xml').asText()
      zip.file('word/document.xml', xml.replace('<w:body>', '<w:body>' + ' '.repeat(60 * 1024 * 1024)))
      const buf = zip.generate({type: 'nodebuffer', compression: 'DEFLATE'})
      // patch the declared uncompressed size of word/document.xml in local and central headers to 1000
      const name = Buffer.from('word/document.xml')
      for (const [sig, off, nameOff] of [[0x04034b50, 22, 30], [0x02014b50, 24, 46]]) {
        for (let i = 0; i < buf.length - 4; i++) {
          if (buf.readUInt32LE(i) === sig && buf.slice(i + nameOff, i + nameOff + name.length).equals(name)) buf.writeUInt32LE(1000, i + off)
        }
      }
      expect(() => parseIntake(buf)).toThrow(expect.objectContaining({fn: 'BadParameters', message: expect.stringMatching(/te groot/i)}))
    })

    it('stripsSalutationFromContactName', () => {
      const p = parseIntake(buildFakeIntake({locale: 'nl-NL', titleContact: 'Dhr. K. Test'}))
      expect(p.contactName).toBe('K. Test')
      expect(p.contactEmail).toBe('k.test@example.org')
    })

    it('ignoresEmailOfOtherCoordinator', () => {
      const p = parseIntake(buildFakeIntake({locale: 'nl-NL', titleContact: 'A. Directeur', coordinator: 'B. Ict', coordinatorEmail: 'b.ict@example.org'}))
      expect(p.contactName).toBe('A. Directeur')
      expect(p.contactEmail).toBeNull()
      expect(p.warnings.join('\n')).toMatch(/B\. Ict/)
    })

    it('keepsSubNumberOfProjectNumber', () => {
      // only the year in front is dropped: 26.0002.2 is project 0002, part 2
      const p = parseIntake(buildFakeIntake({locale: 'nl-NL', project: '26.0002.2'}))
      expect(p.projectNumber).toBe('0002.2')
      expect(suggestedName(p)).toBe('Testklant - 0002.2')
    })

    it('readsCoordinatorWithCommaAfterInitial', () => {
      // seen in a real form: "Mevr. K, Test, tijdens uitvoering bereikbaar via ..."
      const p = parseIntake(buildFakeIntake({locale: 'nl-NL', coordinator: 'K, Test'}))
      expect(p.contactEmail).toBe('k.test@example.org')
      expect(p.warnings.join('\n')).not.toMatch(/niet overgenomen/)
    })

    it('rejectsXmlOverTenMegabytes', () => {
      expect(() => parseIntake(buildFakeIntake({locale: 'nl-NL', bigXml: 11 * 1024 * 1024}))).toThrow(expect.objectContaining({fn: 'BadParameters', message: expect.stringMatching(/te groot/i)}))
    })

    it('languageFallsBackToFormLocale', () => {
      const p = parseIntake(buildFakeIntake({locale: 'en-US', lang: -1}))
      expect(p.language).toBe('en-US')
    })

    it('bothSidesWaar', () => {
      const p = parseIntake(buildFakeIntake({locale: 'nl-NL', where: 2}))
      expect(p.waar.sort()).toEqual(['Kantoor', 'Op locatie'])
      const p2 = parseIntake(buildFakeIntake({locale: 'nl-NL', where: 0}))
      expect(p2.waar).toEqual(['Op locatie'])
    })

    it('noAnswerCheckedLeavesAnswerNull', () => {
      const p = parseIntake(buildFakeIntake({locale: 'nl-NL', transp: -1, creds: -1, where: -1}))
      expect(p.answers.transparency).toBeNull()
      expect(p.answers.credentials).toBeNull()
      expect(p.waar).toEqual([])
      expect(p.testFields).toEqual({})
    })

    it('externAtLbvdIsIntrusiveAndPrivilegedExtern', () => {
      const p = parseIntake(buildFakeIntake({locale: 'nl-NL', where: 1, creds: 0, transp: 1}))
      expect(p.testFields).toEqual({ 'Intrusief': ['Extern'], 'Privileged': ['Extern'], 'Test intern': 'Niet', 'Test extern': 'Grey-box' })
    })

    it('internWithoutCredentialsIsNotPrivileged', () => {
      const p = parseIntake(buildFakeIntake({locale: 'nl-NL', where: 0, creds: 1, transp: 2}))
      expect(p.testFields).toEqual({ 'Intrusief': ['Intern'], 'Test intern': 'Black-box', 'Test extern': 'Niet' })
    })

    it('bothSidesFillBothTestFields', () => {
      const p = parseIntake(buildFakeIntake({locale: 'en-US', lang: 1, where: 2, creds: 0, transp: 0, dates: ['30 November 2026', '2 December 2026', '-', '-']}))
      expect(p.testFields).toEqual({ 'Intrusief': ['Intern', 'Extern'], 'Privileged': ['Intern', 'Extern'], 'Test intern': 'White-box', 'Test extern': 'White-box' })
    })

    it('missingCredentialsAnswerWarns', () => {
      const p = parseIntake(buildFakeIntake({locale: 'nl-NL', where: 1, creds: -1, transp: -1}))
      expect(p.testFields).toEqual({ 'Intrusief': ['Extern'] })
      const w = p.warnings.join('\n')
      expect(w).toMatch(/Privileged/)
      expect(w).toMatch(/Test intern\/extern/)
    })

    it('textGlyphCheckboxes', () => {
      const p = parseIntake(buildFakeIntake({locale: 'nl-NL', glyph: 'text', lang: 1}))
      expect(p.language).toBe('en-US')
      expect(p.tables.reikwijdte).not.toMatch(/[¨þ]/)
    })
  })
}
