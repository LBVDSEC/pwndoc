// CUSTOM ADDITION
const {
  buildWorkInstructionPdf, formatDutchDate, pdfFilename, toWinAnsi, wrapText, measure, USABLE_WIDTH
} = require('../src/lib/custom/work-instruction-pdf');

module.exports = function() {
  describe('work-instruction-pdf', () => {
    const base = {
      title: 'Demo Instruction',
      sourceFilename: 'demo.md',
      auditName: 'Audit 1',
      companyName: 'Acme',
      dateText: '18-12-2026',
      userName: 'Jan Tester',
      nodes: [
        {type: 'h1', text: 'Demo Instruction', depth: 0},
        {type: 'h2', text: '1. Part', depth: 0},
        {type: 'item', text: 'First question', depth: 0, checked: true},
        {type: 'item', text: 'Child question', depth: 1, checked: false},
        {type: 'text', text: 'Note', depth: 0}
      ]
    }
    const pdf = (over) => buildWorkInstructionPdf({...base, ...over}).toString('latin1')

    it('Produces a PDF 1.4 document', () => {
      const buf = buildWorkInstructionPdf(base)
      expect(Buffer.isBuffer(buf)).toBe(true)
      const s = buf.toString('latin1')
      expect(s.startsWith('%PDF-1.4')).toBe(true)
      expect(s.trimEnd().endsWith('%%EOF')).toBe(true)
    })

    it('Has a cross-reference table that points at every object', () => {
      const s = pdf()
      const xrefPos = parseInt(s.match(/startxref\s+(\d+)/)[1], 10)
      expect(s.slice(xrefPos, xrefPos + 4)).toBe('xref')
      const lines = s.slice(xrefPos).split('\n')
      const count = parseInt(lines[1].split(' ')[1], 10)
      for (let i = 1; i < count; i++) {
        const offset = parseInt(lines[2 + i].slice(0, 10), 10)
        expect(s.slice(offset, offset + `${i} 0 obj`.length)).toBe(`${i} 0 obj`)
      }
    })

    it('Contains the header fields in Dutch', () => {
      const s = pdf()
      expect(s).toContain('(Datum: 18-12-2026)')
      expect(s).toContain('(Uitgevoerd door: Jan Tester)')
      expect(s).toContain('(Bedrijf: Acme)')
      expect(s).toContain('(Audit: Audit 1)')
      expect(s).toContain('(Bron: demo.md)')
      expect(s).toContain('(Afgevinkt: 1 van 2)')
      expect(s).toContain('(First question)')
      expect(s).toContain('(Note)')
    })

    it('Leaves out the company line when there is no company', () => {
      expect(pdf({companyName: ''})).not.toContain('Bedrijf:')
      expect(pdf({companyName: undefined})).not.toContain('Bedrijf:')
    })

    it('Escapes PDF string delimiters', () => {
      expect(pdf({title: 'a (b) \\ c'})).toContain('(a \\(b\\) \\\\ c)')
    })

    it('Encodes text as WinAnsi and replaces what it cannot encode', () => {
      expect(toWinAnsi('–')).toBe('\x96')
      expect(toWinAnsi('é')).toBe('\xe9')
      expect(toWinAnsi('’')).toBe('\x92')
      expect(toWinAnsi('a → b')).toBe('a -> b')
      expect(toWinAnsi('ok ✓')).toBe('ok v')
      expect(toWinAnsi('x 😀 y')).toBe('x ? y')
      expect(toWinAnsi('Cafe\u0301')).toBe('Caf\xe9')
      expect(toWinAnsi('done ✔\uFE0F')).toBe('done v')
      expect(toWinAnsi('a\u200Db')).toBe('ab')
      expect(pdf({nodes: [{type: 'item', text: 'BIOS – Security', depth: 0, checked: false}]})).toContain('(BIOS \x96 Security)')
    })

    it('Splits long checklists over several numbered pages', () => {
      const nodes = []
      for (let i = 0; i < 300; i++) nodes.push({type: 'item', text: `Question number ${i}`, depth: 0, checked: i % 2 === 0})
      const s = pdf({nodes})
      const pages = (s.match(/\/Type \/Page\b(?!s)/g) || []).length
      expect(pages).toBeGreaterThan(1)
      expect(s).toContain(`(Pagina ${pages} van ${pages})`)
      expect(s).toContain(`(Pagina 1 van ${pages})`)
      expect(s).toContain('(Afgevinkt: 150 van 300)')
    })

    it('Wraps long words and sentences within the usable width', () => {
      const url = 'https://example.com/' + 'a'.repeat(280)
      const lines = wrapText(url, 10, USABLE_WIDTH - 30)
      expect(lines.length).toBeGreaterThan(1)
      lines.forEach(l => expect(measure(l, 10)).toBeLessThanOrEqual(USABLE_WIDTH - 30))
      expect(lines.join('')).toBe(url)
      const words = wrapText('word '.repeat(100).trim(), 10, 200)
      words.forEach(l => expect(measure(l, 10)).toBeLessThanOrEqual(200))
      expect(words.join(' ')).toBe('word '.repeat(100).trim())
    })

    it('Formats the date in Amsterdam time', () => {
      expect(formatDutchDate(new Date('2026-12-31T23:30:00Z'))).toBe('01-01-2027')
      expect(formatDutchDate(new Date('2026-06-05T10:00:00Z'))).toBe('05-06-2026')
    })

    it('Builds a safe file name without spaces or special characters', () => {
      expect(pdfFilename('Demo Instruction (v2)', new Date('2026-12-18T10:00:00Z'))).toBe('werkinstructie-demo-instruction-v2-2026-12-18.pdf')
      expect(pdfFilename('1.4 - Work Instruction Laptop', new Date('2026-12-18T10:00:00Z'))).toBe('werkinstructie-1-4-work-instruction-laptop-2026-12-18.pdf')
      expect(pdfFilename('', new Date('2026-12-18T10:00:00Z'))).toBe('werkinstructie-2026-12-18.pdf')
    })
  })
}
