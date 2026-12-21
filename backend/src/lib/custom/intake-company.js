// CUSTOM ADDITION
// Suggests existing companies whose name looks like the one in an intake form, so the researcher
// can pick the right one instead of getting a near-duplicate ("Voorbeeld Centrum" vs "Stichting Voorbeelde Centrum").
// Nothing is linked automatically on a near match: the choice is made in the Create Audit dialog.

const LEGAL_FORMS = new Set(['stichting', 'vereniging', 'bv', 'nv', 'vof', 'cooperatie', 'ua'])
const MAX_NAME = 200  // a company name is never longer; keeps matching cheap for odd input
const MIN_SCORE = 0.75
const MAX_SUGGESTIONS = 5

function companyKey(name) {
  return String(name || '').slice(0, MAX_NAME)
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b([a-z])\.\s?([a-z])\.?(?=\s|$)/g, '$1$2')  // b.v. / n.v. / u.a. -> bv / nv / ua
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter(w => w && !LEGAL_FORMS.has(w))
    .join(' ')
}

function bigrams(s) {
  const out = new Map()
  for (let i = 0; i < s.length - 1; i++) {
    const g = s.slice(i, i + 2)
    out.set(g, (out.get(g) || 0) + 1)
  }
  return out
}

// Dice coefficient on character bigrams: 1 = same, 0 = nothing in common
function similarity(a, b) {
  if (!a || !b) return 0
  if (a === b) return 1
  const A = bigrams(a), B = bigrams(b)
  let shared = 0, total = 0
  for (const [g, n] of A) { shared += Math.min(n, B.get(g) || 0); total += n }
  for (const n of B.values()) total += n
  return total ? (2 * shared) / total : 0
}

// companies: [{_id, name}]; returns [{_id, name, exact, score}] best first, only good matches
function companySuggestions(name, companies) {
  const key = companyKey(name)
  if (!key) return []
  return (companies || [])
    .map(c => {
      const score = similarity(key, companyKey(c.name))
      return { _id: String(c._id), name: c.name, exact: score === 1, score: Math.round(score * 100) / 100 }
    })
    .filter(s => s.score >= MIN_SCORE)
    .sort((x, y) => y.score - x.score || x.name.localeCompare(y.name))
    .slice(0, MAX_SUGGESTIONS)
}

module.exports = { companySuggestions, companyKey, similarity }
