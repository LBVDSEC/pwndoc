// CUSTOM ADDITION
// Reads an LBVD intake form (.docx, NL or EN) into a neutral proposal object.
// The file is only read in memory; nothing is stored.
const PizZip = require('pizzip')
const zlib = require('zlib')
const { parseDocument } = require('htmlparser2')

const MAX_FILE_SIZE = 10 * 1024 * 1024
const MAX_XML_SIZE = 10 * 1024 * 1024  // a real intake document.xml is well under 2 MB; the DOM costs many times this
const CHECKED = '☒', UNCHECKED = '☐'

const bad = message => ({ fn: 'BadParameters', message })
const NOT_INTAKE = 'Dit lijkt geen LBVD-intakeformulier (.docx)'

const SECTIONS = {
  questions: /^(onderzoeksvragen|research questions)/i,
  reikwijdte: /^(reikwijdte|execution variants)/i,
  projectinformatie: /^(projectinformatie|project information)/i,
  doelobjecten: /^(doelobjecten|targets)/i,
}
const PLACEHOLDER_WORDS = ['organisatie', 'persoon', 'organization', 'organisation', 'person', 'customer', 'customer org', 'klant']
const MONTHS = {
  januari: 1, februari: 2, maart: 3, april: 4, mei: 5, juni: 6, juli: 7, augustus: 8, september: 9, oktober: 10, november: 11, december: 12,
  january: 1, february: 2, march: 3, may: 5, june: 6, july: 7, august: 8, october: 10,
}
const SALUTATION = /^\s*((dhr|mevr|mr|mrs|ms|miss|mister|de heer|mevrouw)\.?\s*(\/\s*(dhr|mevr|miss|mister|mrs?|ms)\.?\s*)?)+/i

/* ---------- XML helpers ---------- */
const elems = n => (n && n.children ? n.children.filter(c => c.type === 'tag') : [])
const child = (n, name) => elems(n).find(c => c.name === name)
const attr = (n, name) => (n && n.attribs ? n.attribs[name] : undefined)

function isPlaceholder(s) {
  if (s === null || s === undefined) return true
  const t = String(s).replace(/\s+/g, ' ').trim()
  if (!t || t === '-' || t === '–') return true
  if (/<[^>]*>/.test(t)) return true
  if (/x{3,}/i.test(t)) return true
  return PLACEHOLDER_WORDS.includes(t.toLowerCase())
}
const clean = s => (isPlaceholder(s) ? null : String(s).replace(/\s+/g, ' ').trim())

/* ---------- paragraph → segments ---------- */
// segment: {text, bold, italic} | {checkbox: true|false} | {br: true}
function runSegments(r, out) {
  const rPr = child(r, 'w:rPr')
  const bold = !!(rPr && child(rPr, 'w:b') && attr(child(rPr, 'w:b'), 'w:val') !== '0' && attr(child(rPr, 'w:b'), 'w:val') !== 'false')
  const italic = !!(rPr && child(rPr, 'w:i') && attr(child(rPr, 'w:i'), 'w:val') !== '0' && attr(child(rPr, 'w:i'), 'w:val') !== 'false')
  const fonts = rPr && child(rPr, 'w:rFonts')
  const wingdings = !!(fonts && /wingdings/i.test(attr(fonts, 'w:ascii') || attr(fonts, 'w:hAnsi') || ''))
  for (const c of elems(r)) {
    if (c.name === 'w:t') {
      const text = (c.children || []).map(x => x.data || '').join('')
      if (wingdings && (text === '¨' || text === 'þ')) out.push({ checkbox: text === 'þ', glyph: true })
      else if (text) out.push({ text, bold, italic })
    }
    else if (c.name === 'w:tab') out.push({ text: ' ', bold, italic })
    else if (c.name === 'w:br' || c.name === 'w:cr') out.push({ br: true })
    else if (c.name === 'w:sym') {
      const ch = (attr(c, 'w:char') || '').toUpperCase()
      if (ch === 'F0FE' || ch === 'F0A8') out.push({ checkbox: ch === 'F0FE', glyph: true })
    }
  }
}

function inlineSegments(node, out) {
  for (const c of elems(node)) {
    if (c.name === 'w:r') runSegments(c, out)
    else if (c.name === 'w:sdt') {
      const pr = child(c, 'w:sdtPr')
      const cb = pr && child(pr, 'w14:checkbox')
      if (cb) {
        const checked = child(cb, 'w14:checked')
        const v = attr(checked, 'w14:val')
        out.push({ checkbox: v === '1' || v === 'true' })
      }
      else inlineSegments(child(c, 'w:sdtContent'), out)
    }
    else if (c.name === 'w:del' || c.name === 'w:pPr') continue
    else if (['w:hyperlink', 'w:ins', 'w:smartTag', 'w:fldSimple', 'w:customXml', 'w:sdtContent'].includes(c.name)) inlineSegments(c, out)
  }
}

// drop glyphs that only render a checkbox we already have (content control + Wingdings glyph)
function dedupeGlyphs(segs) {
  const out = []
  for (const s of segs) {
    if (s.glyph) {
      const prev = out[out.length - 1]
      if (prev && 'checkbox' in prev && !prev.glyph) continue
    }
    out.push(s)
  }
  return out
}

function paraSegments(p) {
  const segs = []
  inlineSegments(p, segs)
  return dedupeGlyphs(segs)
}
const segText = segs => segs.map(s => ('checkbox' in s ? (s.checkbox ? CHECKED : UNCHECKED) : s.br ? '\n' : s.text)).join('')

function paraStyle(p) {
  const pPr = child(p, 'w:pPr')
  const st = pPr && child(pPr, 'w:pStyle')
  return st ? attr(st, 'w:val') : null
}

/* ---------- table model ---------- */
function cellParagraphs(tc) {
  const paras = []
  const walk = n => {
    for (const c of elems(n)) {
      if (c.name === 'w:p') paras.push(paraSegments(c))
      else if (c.name === 'w:sdt') walk(child(c, 'w:sdtContent'))
      else if (c.name === 'w:tbl') tableRows(c).forEach(r => r.cells.forEach(cell => paras.push(...cell.paras)))  // nested table: flatten
    }
  }
  walk(tc)
  return paras
}

function tableRows(tbl) {
  const rows = []
  const walkRows = n => {
    for (const c of elems(n)) {
      if (c.name === 'w:tr') {
        const cells = []
        const walkCells = m => {
          for (const tc of elems(m)) {
            if (tc.name === 'w:tc') {
              const pr = child(tc, 'w:tcPr')
              const gs = pr && child(pr, 'w:gridSpan')
              const vm = pr && child(pr, 'w:vMerge')
              cells.push({
                span: Math.max(1, parseInt(attr(gs, 'w:val'), 10) || 1),
                vmerge: vm ? (attr(vm, 'w:val') === 'restart' ? 'restart' : 'continue') : null,
                paras: cellParagraphs(tc),
              })
            }
            else if (tc.name === 'w:sdt') walkCells(child(tc, 'w:sdtContent'))
          }
        }
        walkCells(c)
        rows.push({ cells })
      }
      else if (c.name === 'w:sdt') walkRows(child(c, 'w:sdtContent'))
    }
  }
  walkRows(tbl)
  return rows
}

function tableGrid(tbl) {
  const g = child(tbl, 'w:tblGrid')
  return elems(g).filter(c => c.name === 'w:gridCol').map(c => parseInt(attr(c, 'w:w'), 10) || 0)
}

const cellText = cell => cell.paras.map(segText).join('\n').trim()
const rowLabel = row => (row.cells[0] ? cellText(row.cells[0]) : '')
const findRow = (rows, re) => rows.find(r => re.test(rowLabel(r)))

// all options (checkbox + label) in the answer cells of a row
function rowOptions(row) {
  const opts = []
  row.cells.slice(1).forEach(cell => cell.paras.forEach(segs => {
    let cur = null
    for (const s of segs) {
      if ('checkbox' in s) { cur = { checked: s.checkbox, label: '' }; opts.push(cur) }
      else if (cur && s.text) cur.label += s.text
    }
  }))
  opts.forEach(o => { o.label = o.label.replace(/\s+/g, ' ').trim() })
  return opts
}
const checkedLabel = row => {
  if (!row) return null
  const o = rowOptions(row).find(x => x.checked)
  return o ? o.label : null
}

/* ---------- table → HTML ---------- */
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function segsToHtml(segs) {
  let html = ''
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i]
    if ('checkbox' in s) html += s.checkbox ? CHECKED : UNCHECKED
    else if (s.br) html += '<br>'
    else {
      let t = esc(s.text)
      if (s.italic) t = `<em>${t}</em>`
      if (s.bold) t = `<strong>${t}</strong>`
      html += t
    }
  }
  return html.replace(/<\/strong><strong>/g, '').replace(/<\/em><em>/g, '')
}

function tableToHtml(tbl, { dropEmptyRows = false } = {}) {
  const grid = tableGrid(tbl)
  let rows = tableRows(tbl)
  if (dropEmptyRows) rows = rows.filter((r, i) => i === 0 || r.cells.some(c => cellText(c) !== ''))
  // grid positions per row, for rowspan
  const positioned = rows.map(r => {
    let col = 0
    const cells = r.cells.map(c => { const p = { ...c, col }; col += c.span; return p })
    // ragged row (Word allows rows that cover fewer grid columns): stretch the last cell
    if (cells.length && grid.length && col < grid.length) cells[cells.length - 1].span += grid.length - col
    return cells
  })
  const px = (col, span) => {
    const tw = grid.slice(col, col + span)
    return tw.length === span && tw.every(w => w > 0) ? tw.map(w => Math.max(1, Math.round(w / 15))) : null
  }
  let html = '<table><tbody>'
  positioned.forEach((cells, ri) => {
    html += '<tr>'
    cells.forEach(c => {
      if (c.vmerge === 'continue') return
      let rowspan = 1
      if (c.vmerge === 'restart') {
        for (let k = ri + 1; k < positioned.length; k++) {
          const below = positioned[k].find(x => x.col === c.col)
          if (below && below.vmerge === 'continue') rowspan++
          else break
        }
      }
      const tag = ri === 0 ? 'th' : 'td'
      const widths = px(c.col, c.span)
      let attrs = ''
      if (c.span > 1) attrs += ` colspan="${c.span}"`
      if (rowspan > 1) attrs += ` rowspan="${rowspan}"`
      if (widths) attrs += ` colwidth="${widths.join(',')}"`
      const body = c.paras.length ? c.paras.map(p => `<p>${segsToHtml(p)}</p>`).join('') : '<p></p>'
      html += `<${tag}${attrs}>${body}</${tag}>`
    })
    html += '</tr>'
  })
  return html + '</tbody></table>'
}

/* ---------- values ---------- */
function parseDates(texts) {
  const out = []
  for (const t of texts) {
    let m
    const re = /(\d{1,2})\s+([a-zA-Zé]+)\s+(\d{4})/g
    while ((m = re.exec(t))) {
      const key = m[2].toLowerCase()
      const mo = Object.prototype.hasOwnProperty.call(MONTHS, key) ? MONTHS[key] : null
      if (typeof mo === 'number') out.push(`${m[3]}-${String(mo).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`)
    }
    const re2 = /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/g
    while ((m = re2.exec(t))) out.push(`${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`)
  }
  out.sort()
  return out
}

function personName(line) {
  const parts = String(line).split(',')
  let first = parts[0].replace(SALUTATION, '').trim()
  // "Mevr. K, Test, bereikbaar via ...": a comma typed after the initials
  if (/^([A-Za-z]\.?\s*){1,4}$/.test(first) && parts.length > 1) first = `${first} ${parts[1].trim()}`
  const name = first.split(/\s+[-–—]\s+/)[0].replace(/\s+/g, ' ').trim()
  return isPlaceholder(name) || !/[a-zA-Z]{2,}/.test(name) ? null : name
}

// "K. Test" / "K.J. van der Test" → {firstname, lastname, initial}
function splitName(name) {
  const parts = String(name || '').replace(/\s+/g, ' ').trim().split(' ')
  if (parts.length < 2) return null
  let i = 1
  while (i < parts.length - 1 && /^([A-Za-z]\.)+$/.test(parts[i])) i++
  return { firstname: parts.slice(0, i).join(' '), lastname: parts.slice(i).join(' '), initial: parts[0].charAt(0).toUpperCase() }
}
function samePerson(a, b) {
  const x = splitName(a), y = splitName(b)
  return !!(x && y && x.initial === y.initial && x.lastname.toLowerCase() === y.lastname.toLowerCase())
}

function cellLines(cell) {
  return cell ? cell.paras.map(segText).join('\n').split('\n').map(s => s.trim()).filter(Boolean) : []
}

/* ---------- main ---------- */
function loadDocumentXml(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw bad(NOT_INTAKE)
  if (buffer.length > MAX_FILE_SIZE) throw bad('Bestand te groot (maximaal 10 MB)')
  let zip
  try { zip = new PizZip(buffer) } catch (e) { throw bad(NOT_INTAKE) }
  const f = zip.file('word/document.xml')
  if (!f) throw bad(NOT_INTAKE)
  // Never let pizzip inflate: it trusts the declared size and only checks it afterwards (zip bomb).
  // Inflate ourselves with a hard output limit instead.
  const data = f._data
  if (!data || typeof data.getCompressedContent !== 'function') throw bad(NOT_INTAKE)
  if (!data.uncompressedSize || data.uncompressedSize > MAX_XML_SIZE) throw bad('Bestand te groot')
  const compressed = Buffer.from(data.getCompressedContent())
  let raw
  if (data.compressionMethod === '\x00\x00') raw = compressed
  else if (data.compressionMethod === '\x08\x00') {
    try { raw = zlib.inflateRawSync(compressed, { maxOutputLength: MAX_XML_SIZE }) }
    catch (e) {
      if (e && (e.code === 'ERR_BUFFER_TOO_LARGE' || e instanceof RangeError)) throw bad('Bestand te groot')
      throw bad(NOT_INTAKE)
    }
  }
  else throw bad(NOT_INTAKE)
  if (raw.length > MAX_XML_SIZE) throw bad('Bestand te groot')
  return raw.toString('utf8')
}

function parseIntake(buffer) {
  try {
    return parseIntakeUnsafe(buffer)
  } catch (e) {
    if (e && e.fn) throw e
    throw bad(NOT_INTAKE)  // e.g. RangeError on absurdly nested XML
  }
}

function parseIntakeUnsafe(buffer) {
  const xml = loadDocumentXml(buffer)
  const dom = parseDocument(xml, { xmlMode: true })
  const findTag = (n, name) => {
    for (const c of elems(n)) {
      if (c.name === name) return c
      const r = findTag(c, name)
      if (r) return r
    }
    return null
  }
  const body = findTag(dom, 'w:body')
  if (!body) throw bad(NOT_INTAKE)

  // flatten block-level content controls
  const blocks = []
  const flatten = n => elems(n).forEach(c => (c.name === 'w:sdt' ? flatten(child(c, 'w:sdtContent')) : blocks.push(c)))
  flatten(body)

  let section = null, titleBlock = null
  const sectionTables = {}, questionParas = []
  let formLocale = null
  for (const b of blocks) {
    if (b.name === 'w:p') {
      const st = paraStyle(b)
      const text = segText(paraSegments(b)).trim()
      if (st && /^(kop2|heading2|heading 2)$/i.test(st)) {
        section = Object.keys(SECTIONS).find(k => SECTIONS[k].test(text)) || 'other'
        if (section === 'reikwijdte' && !formLocale) formLocale = /^reikwijdte/i.test(text) ? 'nl-NL' : 'en-US'
      }
      else if (section === 'questions' && text) questionParas.push(text)
    }
    else if (b.name === 'w:tbl') {
      const rows = tableRows(b)
      if (!titleBlock && rows.some(r => /^(projectnummer|project number)/i.test(rowLabel(r)))) titleBlock = rows
      else if (section && section !== 'other' && section !== 'questions' && !sectionTables[section]) sectionTables[section] = b
    }
  }
  if (!sectionTables.reikwijdte || !sectionTables.doelobjecten) throw bad(NOT_INTAKE)

  const warnings = []
  const tb = titleBlock || []
  const tbValue = re => { const r = findRow(tb, re); return r && r.cells[1] ? cellText(r.cells[1]) : null }

  const rawProject = clean(tbValue(/^(projectnummer|project number)/i))
  // drop only the year in front: 26.0001 -> 0001, 26.0002.2 -> 0002.2
  const projectNumber = rawProject ? rawProject.replace(/^\d{2}\.(?=\S)/, '').trim() || rawProject : null
  const companyName = clean(tbValue(/^(opdrachtgever \(organisatie\)|client \(organi[sz]ation\))/i))
  const contactName = personName(tbValue(/^(opdrachtgever \(contactpersoon\)|client \(contact person\))/i) || '')
  const authorsRow = findRow(tb, /^(auteur|author)/i)
  const reviewerNames = cellLines(authorsRow && authorsRow.cells[1]).map(personName).filter(Boolean)

  const scopeRows = tableRows(sectionTables.reikwijdte)
  const langLabel = checkedLabel(findRow(scopeRows, /^(taal testrapportage|language report)/i))
  let language = formLocale
  if (langLabel && /nederlands|dutch/i.test(langLabel)) language = 'nl-NL'
  else if (langLabel && /engels|english/i.test(langLabel)) language = 'en-US'

  const credentials = checkedLabel(findRow(scopeRows, /^(worden er inloggegevens|are login details)/i))
  const transparency = checkedLabel(findRow(scopeRows, /^(hoeveel transparantie|how much transparency)/i))
  const whereLabel = checkedLabel(findRow(scopeRows, /^(waar wordt het onderzoek|where will the research)/i))
  let waar = []
  if (whereLabel) {
    if (/zowel|both/i.test(whereLabel)) waar = ['Op locatie', 'Kantoor']
    else if (/intern/i.test(whereLabel)) waar = ['Op locatie']
    else if (/extern/i.test(whereLabel)) waar = ['Kantoor']
  }
  // Intrusief, Privileged, Test intern/extern follow from where the test is run (LBVD rule: extern bij LBVD = intrusief extern)
  const testFields = {}
  let sides = []
  if (whereLabel) {
    if (/zowel|both/i.test(whereLabel)) sides = ['Intern', 'Extern']
    else if (/intern/i.test(whereLabel)) sides = ['Intern']
    else if (/extern/i.test(whereLabel)) sides = ['Extern']
  }
  if (sides.length) {
    testFields['Intrusief'] = sides
    if (credentials && /^(ja|yes)\b/i.test(credentials)) testFields['Privileged'] = sides
    else if (!credentials) warnings.push('Privileged niet ingevuld: "Worden er inloggegevens verstrekt" is niet aangevinkt')
    const box = !transparency ? null : /white/i.test(transparency) ? 'White-box' : /grey|gray/i.test(transparency) ? 'Grey-box' : /black/i.test(transparency) ? 'Black-box' : null
    if (box) {
      testFields['Test intern'] = sides.includes('Intern') ? box : 'Niet'
      testFields['Test extern'] = sides.includes('Extern') ? box : 'Niet'
    } else warnings.push(`Test intern/extern niet ingevuld: ${transparency ? `onbekend antwoord "${transparency}"` : '"Hoeveel transparantie" is niet aangevinkt'}`)
  }
  const daysRow = findRow(scopeRows, /^(op welke dagen|on which days)/i)
  const dates = daysRow ? parseDates(daysRow.cells.slice(1).map(cellText)) : []

  let contactEmail = null, pentesterNames = []
  if (sectionTables.projectinformatie) {
    const infoRows = tableRows(sectionTables.projectinformatie)
    const coord = findRow(infoRows, /^(coördinerend contactpersoon bij opdrachtgever|coordinating contact at client)/i)
    const coordText = coord ? coord.cells.slice(1).map(cellText).join(' ') : ''
    const m = coordText.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/)
    // the e-mail belongs to the coordinating contact: only use it when that is the same person as the client contact
    const coordName = personName(coordText)
    if (m && contactName && samePerson(coordName, contactName)) contactEmail = m[0].toLowerCase()
    else if (m && contactName) warnings.push(`E-mailadres niet overgenomen: coördinerend contactpersoon "${coordName || m[0]}" is niet de opdrachtgever (contactpersoon) "${contactName}"`)
    const pt = findRow(infoRows, /pentester/i)
    pentesterNames = pt ? pt.cells.slice(1).flatMap(cellLines).map(personName).filter(Boolean) : []
  }

  const questions = questionParas.filter(q => /\?\s*$/.test(q) && !/^(subvraag|subquestion)/i.test(q))

  const tables = {
    reikwijdte: tableToHtml(sectionTables.reikwijdte),
    projectinformatie: sectionTables.projectinformatie ? tableToHtml(sectionTables.projectinformatie) : null,
    doelobjecten: tableToHtml(sectionTables.doelobjecten, { dropEmptyRows: true }),
  }

  if (!companyName) warnings.push('Opdrachtgever (organisatie) is niet ingevuld in het formulier')
  if (!contactName) warnings.push('Opdrachtgever (contactpersoon) is niet ingevuld in het formulier')
  if (!projectNumber) warnings.push('Projectnummer is niet ingevuld in het formulier')
  if (!dates.length) warnings.push('Onderzoeksdagen zijn niet ingevuld in het formulier')
  if (!whereLabel) warnings.push('"Waar wordt het onderzoek uitgevoerd" is niet aangevinkt')
  if (!tables.projectinformatie) warnings.push('Tabel Projectinformatie niet gevonden in het formulier')
  if (questions.length > 4) warnings.push(`Het formulier bevat ${questions.length} onderzoeksvragen; alleen de eerste 4 zijn overgenomen`)

  return {
    formLocale: formLocale || 'nl-NL',
    language: language || 'nl-NL',
    projectNumber, companyName, contactName, contactEmail,
    reviewerNames, pentesterNames,
    dateStart: dates[0] || null, dateEnd: dates[dates.length - 1] || null,
    waar,
    answers: { transparency, credentials },
    testFields,
    questions,
    tables,
    warnings,
  }
}

function suggestedName(p) {
  return p && p.companyName && p.projectNumber ? `${p.companyName} - ${p.projectNumber}` : null
}

module.exports = { parseIntake, suggestedName, splitName, MAX_FILE_SIZE }
