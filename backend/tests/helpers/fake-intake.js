// CUSTOM ADDITION
// Builds a fake LBVD intake form (.docx) with the same XML structure as the real one
// (Kop2 headings, Tabelraster tables, w14 checkboxes with Wingdings glyphs, gridSpan/vMerge),
// without any real customer data.
const PizZip = require('pizzip')

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const run = t => `<w:r><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`
const para = (content, style) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : '<w:pPr><w:spacing w:after="0"/></w:pPr>'}${content}</w:p>`
const heading = t => para(run(t), 'Kop2')

// checkbox option: glyph as w:sym (sym) or as text ¨/þ (text)
function option(checked, label, glyph = 'sym') {
  const g = glyph === 'sym'
    ? `<w:r><w:sym w:font="Wingdings" w:char="${checked ? 'F0FE' : 'F0A8'}"/></w:r>`
    : `<w:r><w:rPr><w:rFonts w:ascii="Wingdings" w:hAnsi="Wingdings"/></w:rPr><w:t>${checked ? 'þ' : '¨'}</w:t></w:r>`
  return para(`<w:sdt><w:sdtPr><w:id w:val="1"/><w14:checkbox><w14:checked w14:val="${checked ? 1 : 0}"/><w14:checkedState w14:val="00FE" w14:font="Wingdings"/><w14:uncheckedState w14:val="00A8" w14:font="Wingdings"/></w14:checkbox></w:sdtPr><w:sdtContent>${g}</w:sdtContent></w:sdt><w:r><w:tab/></w:r>${run(label)}`)
}

// cell: string | {paras: [xml], span, vmerge: 'restart'|'continue', bold}
function cell(c) {
  if (typeof c === 'string') c = {paras: [para(c ? run(c) : '')]}
  const pr = `<w:tcPr><w:tcW w:w="1000" w:type="dxa"/>${c.span ? `<w:gridSpan w:val="${c.span}"/>` : ''}${c.vmerge === 'restart' ? '<w:vMerge w:val="restart"/>' : c.vmerge === 'continue' ? '<w:vMerge/>' : ''}</w:tcPr>`
  return `<w:tc>${pr}${(c.paras && c.paras.length) ? c.paras.join('') : para('')}</w:tc>`
}
const table = (grid, rows) => `<w:tbl><w:tblPr><w:tblStyle w:val="Tabelraster"/></w:tblPr><w:tblGrid>${grid.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rows.map(r => `<w:tr>${r.map(cell).join('')}</w:tr>`).join('')}</w:tbl>`

const L = {
  'nl-NL': {
    title: 'Intakeformulier Testplan Penetratietest Informatiesystemen',
    authors: 'Auteur(s)', review: 'Review door', project: 'Projectnummer', org: 'Opdrachtgever (organisatie)', contact: 'Opdrachtgever (contactpersoon)',
    questions: 'Onderzoeksvragen', scope: 'Reikwijdte en uitvoeringsvariant', info: 'Projectinformatie', location: 'Locatie (bij on-prem/-site)', targets: 'Doelobjecten', notes: 'Veld voor opmerkingen, aanvullingen of andere notities',
    aspect: 'Aspect', answer: 'Beantwoording', lang: 'Taal testrapportage:', langOpts: ['Nederlands', 'Engels'],
    creds: 'Worden er inloggegevens verstrekt?', credOpts: ['Ja, privileged', 'Nee, non-privileged testen'],
    transp: 'Hoeveel transparantie wordt geboden?', transpOpts: ['Veel, white-box', 'Deels, grey-box', 'Beperkt, black-box'],
    where: 'Waar wordt het onderzoek tot uitvoering gebracht?', whereOpts: ['Intern bij de opdrachtgever', 'Extern bij LBVD', 'Zowel intern bij opdrachtgever als extern bij LBVD'],
    days: 'Op welke dagen wordt het onderzoek tot uitvoering gebracht?', dateHolder: '<Datum>',
    coord: 'Coördinerend contactpersoon bij opdrachtgever:', pentesters: 'Betrokken pentester(s) LBVD', owner: 'Is de opdrachtgever eigenaar van alle doelobjecten?', thirdParty: 'Welke externe partij is betrokken?',
    targetHead: ['IP-adres', 'Hostname/URL', 'IPv6?', 'Omschrijving'],
    salutation: 'Dhr.', reach: 'tijdens uitvoering bereikbaar via 06-00000000 en via', subq: 'Subvraag: Hoe verhouden de resultaten zich ten opzichte van eerdere onderzoeken?',
  },
  'en-US': {
    title: 'Intake form Test plan Penetration test Information systems',
    authors: 'Author(s)', review: 'Reviewed by', project: 'Project number', org: 'Client (organisation)', contact: 'Client (contact person)',
    questions: 'Research questions', scope: 'Execution variants and particulars', info: 'Project information', location: 'Physical location (only for on-prem/-site)', targets: 'Targets', notes: 'Field for comments, additions or other notes',
    aspect: 'Aspect', answer: 'Answer', lang: 'Language report:', langOpts: ['Dutch', 'English'],
    creds: 'Are login details provided?', credOpts: ['Yes, privileged and non-privileged testing', 'No, non-privileged testing'],
    transp: 'How much transparency is provided?', transpOpts: ['Much, white-box', 'Partly, grey-box', 'Limited, black-box'],
    where: 'Where will the research be carried out?', whereOpts: ['Internally at the client', 'Externally at LBVD', 'Both internally at client and externally at LBVD'],
    days: 'On which days will the investigation be carried out?', dateHolder: '<Date>',
    coord: 'Coordinating contact at client:', pentesters: 'Involved pentester(s) LBVD', owner: 'Is the client the owner of all targets?', thirdParty: 'Which external party is involved?',
    targetHead: ['IP address', 'Hostname/URL', 'IPv6?', 'Description'],
    salutation: 'Mister', reach: 'accessible during execution via +31600000000 and via', subq: 'Subquestion: How do the results compare with those of previous investigations?',
  }
}

/**
 * @param {object} o
 *   locale: 'nl-NL'|'en-US'
 *   template: true → placeholders like the blank form
 *   lang: index of checked report language (or -1 for none)
 *   creds, transp, where: index of checked option (-1 = none)
 *   glyph: 'sym'|'text'
 *   dates: array of 4 strings
 *   titleContact: contact person in the title block (default 'K. Test')
 *   project: project number in the title block (default '26.0001')
 *   coordinator, coordinatorEmail: coordinating contact (defaults: same person, k.test@example.org)
 *   bigXml: pad document.xml with this many bytes of whitespace
 *   raggedDays: days row covers one grid column less (like the real form)
 */
function buildFakeIntake(o = {}) {
  const t = L[o.locale || 'nl-NL']
  const tpl = !!o.template
  const v = tpl
    ? {org: o.locale === 'en-US' ? 'Customer org' : 'Organisatie', contact: o.locale === 'en-US' ? 'Customer' : 'Persoon', project: '26.XXXX', authors: ['N. Projectleider - Projectleider'], pentester: '', email: '<e-mail>', contactLine: `${t.salutation} <Naam>`}
    : {org: 'Testklant', contact: o.titleContact || 'K. Test', project: o.project || '26.0001', authors: ['A. Leider - Projectleider'], pentester: 'P. Tester', email: o.coordinatorEmail || 'k.test@example.org', contactLine: `${t.salutation} ${o.coordinator || 'K. Test'}`}
  const pick = (opts, i, glyph) => opts.map((label, j) => option(j === i, label, glyph))
  const g = o.glyph || 'sym'
  const dates = o.dates || (tpl ? [t.dateHolder, t.dateHolder, t.dateHolder, t.dateHolder] : ['30 november 2026', '1 december 2026', '2 december 2026', '-'])

  const titleBlock = table([2500, 6500], [
    [t.authors, {paras: v.authors.map(a => para(run(a)))}],
    [t.review, '     '],
    [t.project, v.project],
    [t.org, v.org],
    [t.contact, v.contact],
  ])
  const questions = tpl
    ? [para(run('Zijn er kwetsbaarheden in de genoemde doelobjecten te vinden?'), 'Lijstopsomteken')]
    : [para(run('Zijn door een kwaadwillende functionaliteiten uit te buiten in de werkplek?'), 'Lijstopsomteken'),
       para(run('Kan een legitieme gebruiker zichzelf extra privileges verschaffen?'), 'Lijstopsomteken')]
  questions.push(para(run(t.subq), 'Lijstopsomteken'))

  const scope = table([2557, 1559, 2410, 1701, 1417, 35], [
    [{paras: [para(`<w:r><w:rPr><w:b/></w:rPr><w:t>${esc(t.aspect)}</w:t></w:r>`)]}, {paras: [para(`<w:r><w:rPr><w:b/></w:rPr><w:t>${esc(t.answer)}</w:t></w:r>`)], span: 5}],
    [t.lang, {paras: pick(t.langOpts, o.lang === undefined ? 0 : o.lang, g), span: 5}],
    [t.creds, {paras: pick(t.credOpts, o.creds === undefined ? 0 : o.creds, 'text'), span: 5}],
    [t.transp, {paras: pick(t.transpOpts, o.transp === undefined ? 0 : o.transp, 'text'), span: 5}],
    [t.where, {paras: pick(t.whereOpts, o.where === undefined ? 1 : o.where, g), span: 3}, {paras: [para(run('Toelichting'))], span: 2}],
    o.raggedDays ? [t.days, dates[0], dates[1], dates[2], dates[3]] : [t.days, dates[0], dates[1], dates[2], {paras: [para(run(dates[3]))], span: 2}],
  ])
  const info = table([3540, 2800, 2800], [
    [{paras: [para(run(t.aspect))]}, {paras: [para(run(t.answer))], span: 2}],
    [t.coord, {paras: [para(run(`${v.contactLine}, ${t.reach} ${v.email}.`))], span: 2}],
    [t.pentesters, {paras: [para(run(v.pentester ? `${t.salutation} ${v.pentester}, ${t.reach} p.tester@lbvd.example.` : `${t.salutation} , ${t.reach} .`))], span: 2}],
    [t.owner, {paras: [para(run('Ja'))], span: 2}],
    [{paras: [para(run(t.thirdParty))], vmerge: 'restart'}, 'Externe partij', 'Vrijwaring getekend?'],
    [{vmerge: 'continue'}, 'Leverancier X', '(selecteer)'],
  ])
  const targets = table([1800, 3000, 1200, 3000], [
    t.targetHead,
    tpl ? ['1.2.3.4', 'www.example.test', '-', 'Webapplicatie'] : ['192.0.2.10', 'app.example.test', '-', 'Webapplicatie'],
    ['-', 'WPL-0001', '-', 'Mobiele werkplek (laptop)'],
    [' ', '', '', ''], ['', '', '', ''], ['  ', ' ', '', ''],
  ])

  const body = [
    para(run(t.title)), titleBlock,
    para(run('Onderzoekswijze'), 'Kop1'),
    heading(t.questions), ...questions,
    heading(t.scope), scope,
    heading(t.info), info,
    heading(t.location), table([3000, 3000, 3000], [['', '', ''], ['Adres', 'Omschrijving', 'Melden bij']]),
    heading(t.targets), targets,
    heading(t.notes), table([9000], [['Let op! Notitie.']]),
  ].join('')

  const zip = new PizZip()
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"><w:body>${body}${o.bigXml ? ' '.repeat(o.bigXml) : ''}<w:sectPr/></w:body></w:document>`)
  return zip.generate({type: 'nodebuffer', compression: 'DEFLATE'})
}

// A docx that is not an intake form
function buildOtherDocx() {
  const zip = new PizZip()
  zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
  zip.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${para(run('Gewone brief'))}</w:body></w:document>`)
  return zip.generate({type: 'nodebuffer'})
}

module.exports = { buildFakeIntake, buildOtherDocx }
