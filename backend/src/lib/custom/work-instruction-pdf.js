// CUSTOM ADDITION
// Minimal PDF 1.4 writer for work instruction checklists (no dependencies).
// Uses the standard Helvetica fonts with WinAnsiEncoding, so nothing is embedded.

const PAGE_W = 595
const PAGE_H = 842
const MARGIN = 50
const USABLE_WIDTH = PAGE_W - 2 * MARGIN
const BOTTOM = MARGIN + 20
const INDENT = 14
const BOX = 8

// Helvetica / Helvetica-Bold AFM widths for codes 32..126
const ASCII_W = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584]
const ASCII_W_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584]

// cp1252 code points 0x80..0x9F
const CP1252_HIGH = {
    0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87,
    0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91,
    0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98,
    0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F
}
const REPLACEMENTS = {
    '→': '->', '←': '<-', '↔': '<->', '⇒': '=>', '✓': 'v', '✔': 'v', '✗': 'x', '✘': 'x',
    '≥': '>=', '≤': '<=', '≠': '!=', '\u00A0': ' ', '\u2009': ' ', '\u200B': '', '\uFE0F': '', '\uFE0E': '', '\u200D': ''
}
const HIGH_W = {0x80: 556, 0x85: 1000, 0x86: 556, 0x87: 556, 0x89: 1000, 0x8B: 333, 0x91: 222, 0x92: 222,
    0x93: 333, 0x94: 333, 0x95: 350, 0x96: 556, 0x97: 1000, 0x99: 1000, 0x9B: 333}

function widthTable(asciiWidths) {
    const table = new Array(256).fill(556)
    for (let c = 32; c <= 126; c++) table[c] = asciiWidths[c - 32]
    const unicodeOf = {}
    Object.entries(CP1252_HIGH).forEach(([u, c]) => { unicodeOf[c] = Number(u) })
    for (let c = 128; c <= 255; c++) {
        if (HIGH_W[c]) { table[c] = HIGH_W[c]; continue }
        const u = c >= 0xA0 ? c : unicodeOf[c]
        if (!u) continue
        const base = String.fromCodePoint(u).normalize('NFD').charCodeAt(0)
        if (base >= 32 && base <= 126) table[c] = asciiWidths[base - 32]
    }
    table[0xA0] = 278
    return table
}
const WIDTHS = widthTable(ASCII_W)
const WIDTHS_BOLD = widthTable(ASCII_W_BOLD)

// Converts a JS string to a "binary" string with one char per WinAnsi byte.
function toWinAnsi(text) {
    let out = ''
    for (const ch of String(text == null ? '' : text).normalize('NFC')) {
        if (REPLACEMENTS[ch] !== undefined) { out += REPLACEMENTS[ch]; continue }
        const u = ch.codePointAt(0)
        if (u < 32) out += ' '
        else if (u <= 126 || (u >= 0xA0 && u <= 0xFF)) out += ch
        else if (CP1252_HIGH[u]) out += String.fromCharCode(CP1252_HIGH[u])
        else {
            const base = ch.normalize('NFD').charAt(0)
            const b = base.charCodeAt(0)
            out += (base !== ch && (b <= 126 || (b >= 0xA0 && b <= 0xFF))) ? base : '?'
        }
    }
    return out
}

function measure(winAnsiText, size, bold = false) {
    const table = bold ? WIDTHS_BOLD : WIDTHS
    let w = 0
    for (let i = 0; i < winAnsiText.length; i++) w += table[winAnsiText.charCodeAt(i) & 0xFF] || 556
    return w * size / 1000
}

// Greedy word wrap; words wider than maxWidth are broken by character.
function wrapText(winAnsiText, size, maxWidth, bold = false) {
    const lines = []
    let line = ''
    const pushLongWord = (word) => {
        let chunk = ''
        for (const ch of word) {
            if (chunk && measure(chunk + ch, size, bold) > maxWidth) { lines.push(chunk); chunk = '' }
            chunk += ch
        }
        return chunk
    }
    for (const word of winAnsiText.split(' ').filter(w => w !== '')) {
        const candidate = line ? `${line} ${word}` : word
        if (measure(candidate, size, bold) <= maxWidth) { line = candidate; continue }
        if (line) lines.push(line)
        line = measure(word, size, bold) <= maxWidth ? word : pushLongWord(word)
    }
    if (line || lines.length === 0) lines.push(line)
    return lines
}

function escapePdf(s) {
    return s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
}

function amsterdamParts(date) {
    const parts = {}
    new Intl.DateTimeFormat('en-GB', {timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit'})
        .formatToParts(date).forEach(p => { parts[p.type] = p.value })
    return parts
}

function formatDutchDate(date) {
    const p = amsterdamParts(date)
    return `${p.day}-${p.month}-${p.year}`
}

// "1.5 - Work Instruction Azure.md" -> "Work-Instruction-Azure-v1.5.pdf"
// The source file goes first: the library name can still carry the old version after a new file is uploaded.
function pdfFilename(name, sourceFilename) {
    let rest = String(sourceFilename || '').replace(/\.(md|markdown|txt)$/i, '') || String(name || '')
    let version = ''
    const takeVersion = regex => {
        const match = !version && rest.match(regex)
        if (match) {
            version = match[1]
            rest = rest.replace(regex, '')
        }
    }
    takeVersion(/^\s*v?(\d+(?:\.\d+)+)(?=[\s_-]|$)/i)
    takeVersion(/[\s_-]v?(\d+(?:\.\d+)+)\s*$/i)
    const subject = rest.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '')
        .replace(/^work-?instruction(-|$)/i, '')
    return ['Work-Instruction', subject, version && `v${version}`].filter(Boolean).join('-') + '.pdf'
}

const fmt = (n) => (Math.round(n * 100) / 100).toString()

class Layout {
    constructor() {
        this.pages = []
        this.newPage()
    }
    newPage() {
        this.ops = []
        this.pages.push(this.ops)
        this.y = PAGE_H - MARGIN
    }
    ensure(height) {
        if (this.y - height < BOTTOM) this.newPage()
    }
    text(x, y, str, size, bold, gray) {
        if (gray) this.ops.push(`${gray} g`)
        this.ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${fmt(x)} ${fmt(y)} Td (${escapePdf(str)}) Tj ET`)
        if (gray) this.ops.push('0 g')
    }
    // Writes wrapped text; keepWith = extra height that must fit on the same page (keep-with-next)
    paragraph(str, {x = MARGIN, size = 10, bold = false, gray = null, before = 0, keepWith = 0, onFirstLine = null} = {}) {
        const lineH = size * 1.35
        const lines = wrapText(toWinAnsi(str), size, PAGE_W - MARGIN - x, bold)
        this.ensure(before + lineH + keepWith)
        this.y -= before
        lines.forEach((line, i) => {
            this.ensure(lineH)
            this.y -= lineH
            if (i === 0 && onFirstLine) onFirstLine(this.y)
            this.text(x, this.y, line, size, bold, gray)
        })
    }
    rule() {
        this.y -= 6
        this.ops.push(`0.5 w ${MARGIN} ${fmt(this.y)} m ${PAGE_W - MARGIN} ${fmt(this.y)} l S`)
        this.y -= 6
    }
    checkbox(x, baseline, checked) {
        const y = baseline - 1
        this.ops.push(`0.8 w ${fmt(x)} ${fmt(y)} ${BOX} ${BOX} re S`)
        if (checked)
            this.ops.push(`1.2 w ${fmt(x + 1.5)} ${fmt(y + 4)} m ${fmt(x + 3.3)} ${fmt(y + 1.6)} l ${fmt(x + 6.8)} ${fmt(y + 6.8)} l S`)
    }
}

function buildWorkInstructionPdf({title, sourceFilename, auditName, companyName, dateText, userName, performers = [], nodes = []}) {
    const items = nodes.filter(n => n.type === 'item')
    const checkedCount = items.filter(n => n.checked).length
    const layout = new Layout()

    layout.paragraph(`Work instruction: ${title || ''}`, {size: 16, bold: true})
    layout.y -= 4
    const meta = [
        sourceFilename ? `Source: ${sourceFilename}` : null,
        `Audit: ${auditName || ''}`,
        companyName ? `Company: ${companyName}` : null,
        `Date: ${dateText}`,
        `Performed by: ${performers.length ? performers.join(', ') : (userName || '')}`,
        `Checked: ${checkedCount} of ${items.length}`
    ].filter(Boolean)
    meta.forEach(line => layout.paragraph(line, {size: 10}))
    layout.rule()

    const headingStyle = {h1: {size: 13, before: 10}, h2: {size: 11, before: 8}, h3: {size: 10, before: 6}}
    nodes.forEach(node => {
        const indent = (node.depth || 0) * INDENT
        if (headingStyle[node.type]) {
            const style = headingStyle[node.type]
            layout.paragraph(node.text, {size: style.size, bold: true, before: style.before, keepWith: 10 * 1.35})
        }
        else if (node.type === 'item') {
            const boxX = MARGIN + indent
            layout.paragraph(node.text, {x: boxX + INDENT, before: 1,
                onFirstLine: (baseline) => layout.checkbox(boxX, baseline, !!node.checked)})
        }
        else {
            layout.paragraph(node.text, {x: MARGIN + indent + INDENT, gray: '0.35', before: 1})
        }
    })

    // Footers once the page count is known
    const total = layout.pages.length
    const footerTitle = wrapText(toWinAnsi(title || ''), 8, USABLE_WIDTH - 90)[0]
    layout.pages.forEach((ops, i) => {
        const pageLabel = toWinAnsi(`Page ${i + 1} of ${total}`)
        ops.push(`0.45 g`)
        ops.push(`BT /F1 8 Tf ${MARGIN} 30 Td (${escapePdf(footerTitle)}) Tj ET`)
        ops.push(`BT /F1 8 Tf ${fmt(PAGE_W - MARGIN - measure(pageLabel, 8))} 30 Td (${escapePdf(pageLabel)}) Tj ET`)
        ops.push(`0 g`)
    })

    return serialize(layout.pages)
}

function serialize(pages) {
    const objects = [] // index 0 => object 1
    const fontsStart = 3
    const firstPageObj = 5
    objects.push('<< /Type /Catalog /Pages 2 0 R >>')
    const kids = pages.map((_, i) => `${firstPageObj + i * 2} 0 R`).join(' ')
    objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`)
    objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
    objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')
    pages.forEach((ops, i) => {
        const contentObj = firstPageObj + i * 2 + 1
        objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
            `/Resources << /Font << /F1 ${fontsStart} 0 R /F2 ${fontsStart + 1} 0 R >> >> /Contents ${contentObj} 0 R >>`)
        const stream = ops.join('\n')
        objects.push(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`)
    })

    const chunks = []
    let offset = 0
    const add = (s) => { const b = Buffer.from(s, 'latin1'); chunks.push(b); offset += b.length }
    add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')
    const offsets = []
    objects.forEach((body, i) => {
        offsets.push(offset)
        add(`${i + 1} 0 obj\n${body}\nendobj\n`)
    })
    const xref = offset
    add(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`)
    offsets.forEach(o => add(`${String(o).padStart(10, '0')} 00000 n \n`))
    add(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
    return Buffer.concat(chunks)
}

module.exports = { buildWorkInstructionPdf, formatDutchDate, pdfFilename, toWinAnsi, wrapText, measure, USABLE_WIDTH }
