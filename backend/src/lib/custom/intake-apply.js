// CUSTOM ADDITION
// Fills a freshly created audit from an intake-form proposal (see intake-parser.js).
// Only fields the form answers unambiguously are set; the rest becomes a warning for the researcher.
const mongoose = require('mongoose')
const { splitName } = require('./intake-parser')

const FIELD = {
  projectNumber: 'Projectnummer',
  waar: 'Waar',
  reikwijdte: 'Reikwijdte en uitvoeringsvariant',
  projectinformatie: 'Projectinformatie',
  doelobjecten: 'Doelobjecten',
}
const TEST_FIELDS = ['Intrusief', 'Privileged', 'Test intern', 'Test extern']
const QUESTION_LABEL = n => `Onderzoeksvraag ${n}`

const norm = s => String(s || '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase()
const escapeRegex = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')


async function findUser(name, User) {
  const n = splitName(name)
  if (!n) return { error: 'onleesbaar' }
  const users = await User.find({ lastname: new RegExp(`^${escapeRegex(n.lastname)}$`, 'i'), enabled: { $ne: false } }, '_id firstname lastname')
  const matches = users.filter(u => String(u.firstname || '').charAt(0).toUpperCase() === n.initial)
  if (matches.length === 1) return { user: matches[0] }
  return { error: matches.length === 0 ? 'geen gebruiker gevonden' : 'meerdere gebruikers gevonden' }
}

// options.isAdmin: caller has audits:update-all; otherwise only the creator or a collaborator may apply (as in Audit.updateGeneral)
async function userLabel(id, User) {
  const u = await User.findById(id, 'firstname lastname')
  return u ? `${(u.firstname || '').charAt(0)}. ${u.lastname}` : id
}

async function applyIntake(auditId, userId, proposal, options = {}) {
  const Audit = mongoose.model('Audit')
  const Company = mongoose.model('Company')
  const Client = mongoose.model('Client')
  const User = mongoose.model('User')
  const CustomField = mongoose.model('CustomField')

  if (!mongoose.Types.ObjectId.isValid(auditId)) throw { fn: 'NotFound', message: 'Audit not found' }
  const access = options.isAdmin ? {} : { $or: [{ creator: userId }, { collaborators: userId }] }
  const audit = await Audit.findOne({ _id: auditId, ...access })
  if (!audit) throw { fn: 'NotFound', message: 'Audit not found or Insufficient Privileges' }
  if (audit.type !== 'default') throw { fn: 'BadParameters', message: 'Een intakeformulier kan alleen bij een standaard audit worden toegepast' }
  if (audit.state !== 'EDIT') throw { fn: 'BadParameters', message: 'De audit is niet meer in bewerking' }

  const p = proposal || {}
  const warnings = [...(p.warnings || [])]
  const created = {}
  const update = {}

  /* company */
  let company = null
  // options.companyId: the choice from the Create Audit dialog: an existing company id, or 'new'
  const chosen = options.companyId
  if (chosen && chosen !== 'new') {
    company = mongoose.Types.ObjectId.isValid(chosen) ? await Company.findById(chosen, '_id name') : null
    if (company) update.company = company._id
    else warnings.push('Het gekozen bedrijf bestaat niet meer; vul het bedrijf zelf in')
  } else if (p.companyName) {
    const wanted = norm(p.companyName)
    const all = await Company.find({}, '_id name')
    company = all.find(c => norm(c.name) === wanted) || null
    if (!company) {
      try {
        company = await Company.create({ name: p.companyName.replace(/\s+/g, ' ').trim() })
        created.company = company.name
      } catch (e) {
        warnings.push(`Bedrijf "${p.companyName}" kon niet worden aangemaakt`)
      }
    }
    if (company) update.company = company._id
  }

  /* client */
  if (p.contactName || p.contactEmail) {
    // only clients of this company are candidates: never link someone from another customer
    // the e-mail address wins; a name match is used only without e-mail or when its e-mail is the same
    let client = null, conflict = false
    const n = splitName(p.contactName)
    if (company && p.contactEmail)
      client = await Client.findOne({ company: company._id, email: new RegExp(`^${escapeRegex(p.contactEmail)}$`, 'i') })
    if (!client && company && n) {
      const found = (await Client.find({ company: company._id, lastname: new RegExp(`^${escapeRegex(n.lastname)}$`, 'i') }))
        .filter(c => String(c.firstname || '').charAt(0).toUpperCase() === n.initial)
      if (found.length === 1 && !p.contactEmail) client = found[0]
      else if (found.length && p.contactEmail) {
        conflict = true
        warnings.push(`Contactpersoon "${p.contactName}" niet gekoppeld: er bestaat al een contactpersoon met die naam maar een ander e-mailadres`)
      }
    }
    const emailTaken = !client && !conflict && p.contactEmail && await Client.exists({ email: new RegExp(`^${escapeRegex(p.contactEmail)}$`, 'i') })
    if (emailTaken) warnings.push(`Contactpersoon "${p.contactName || p.contactEmail}" niet gekoppeld: het e-mailadres hoort bij een contactpersoon van een ander bedrijf`)
    else if (!client && !conflict && p.contactEmail) {
      try {
        client = await Client.create({
          email: p.contactEmail,
          firstname: n ? n.firstname : '',
          lastname: n ? n.lastname : (p.contactName || ''),
          company: company ? company._id : undefined,
        })
        created.client = `${client.firstname} ${client.lastname}`.trim()
      } catch (e) {
        warnings.push(`Contactpersoon "${p.contactName || p.contactEmail}" kon niet worden aangemaakt`)
      }
    }
    if (client) update.client = client._id
    else if (!p.contactEmail) warnings.push(`Contactpersoon "${p.contactName}" niet gekoppeld: geen e-mailadres in het formulier`)
  }

  /* dates */
  if (p.dateStart) update.date_start = p.dateStart
  if (p.dateEnd) update.date_end = p.dateEnd

  /* reviewers and collaborators */
  const excluded = new Set([String(userId), String(audit.creator)])
  const resolveUsers = async (names, role) => {
    const ids = []
    for (const name of names || []) {
      const r = await findUser(name, User)
      if (r.error) { warnings.push(`${role} "${name}": ${r.error}`); continue }
      const id = String(r.user._id)
      if (excluded.has(id)) { warnings.push(`${role} "${name}" is de maker van de audit en is niet toegevoegd`); continue }
      if (!ids.includes(id)) ids.push(id)
    }
    return ids
  }
  // add to the existing users; a user is never reviewer and collaborator at once (as in PUT /general)
  const currentReviewers = (audit.reviewers || []).map(String)
  const currentCollaborators = (audit.collaborators || []).map(String)
  const newReviewers = []
  for (const id of await resolveUsers(p.reviewerNames, 'Reviewer')) {
    if (currentCollaborators.includes(id)) { warnings.push(`Reviewer "${await userLabel(id, User)}" is al pentester in deze audit; niet als reviewer toegevoegd`); continue }
    if (!currentReviewers.includes(id)) newReviewers.push(id)
  }
  const reviewers = currentReviewers.concat(newReviewers)
  const newCollaborators = []
  for (const id of await resolveUsers(p.pentesterNames, 'Pentester')) {
    if (reviewers.includes(id)) { warnings.push(`Pentester "${await userLabel(id, User)}" is al reviewer in deze audit; niet als pentester toegevoegd`); continue }
    if (!currentCollaborators.includes(id)) newCollaborators.push(id)
  }
  if (newReviewers.length) update.reviewers = reviewers
  if (newCollaborators.length) {
    update.collaborators = currentCollaborators.concat(newCollaborators)
    // a new collaborator's earlier approval no longer counts (as in PUT /general)
    if (audit.approvals && audit.approvals.length)
      update.approvals = audit.approvals.filter(a => !newCollaborators.includes(String(a)))
  }

  /* general custom fields */
  const values = {}
  if (p.projectNumber) values[FIELD.projectNumber] = p.projectNumber
  if (p.waar && p.waar.length) values[FIELD.waar] = p.waar
  if (p.tables) {
    if (p.tables.reikwijdte) values[FIELD.reikwijdte] = p.tables.reikwijdte
    if (p.tables.projectinformatie) values[FIELD.projectinformatie] = p.tables.projectinformatie
    if (p.tables.doelobjecten) values[FIELD.doelobjecten] = p.tables.doelobjecten
  }
  for (const label of TEST_FIELDS)
    if (p.testFields && p.testFields[label] !== undefined) values[label] = p.testFields[label]
  const customFields = (audit.toObject().customFields || []).map(e => ({ ...e }))
  const labelOf = e => (e.customField && e.customField.label) || null
  for (const [label, value] of Object.entries(values)) {
    let entry = customFields.find(e => labelOf(e) === label)
    if (!entry) {
      const cf = await CustomField.findOne({ label, display: 'general' })
      if (!cf) { warnings.push(`Aangepast veld "${label}" bestaat niet in PwnDoc; niet ingevuld`); continue }
      const field = cf.toObject()
      delete field.text
      entry = { customField: field, text: '' }
      customFields.push(entry)
    }
    entry.text = value
  }
  update.customFields = customFields

  /* research questions */
  const questions = (p.questions || []).slice(0, 4)
  if (questions.length) {
    const sections = audit.toObject().sections || []
    questions.forEach((q, i) => {
      const label = QUESTION_LABEL(i + 1)
      let done = false
      sections.forEach(s => (s.customFields || []).forEach(e => {
        if (!done && labelOf(e) === label) { e.text = q; done = true }
      }))
      if (!done) warnings.push(`Veld "${label}" niet gevonden in de audit; onderzoeksvraag niet ingevuld`)
    })
    update.sections = sections
  }

  const res = await Audit.updateOne({ _id: audit._id, state: 'EDIT', ...access }, { $set: update })
  if (!res.matchedCount && !res.n) throw { fn: 'NotFound', message: 'Audit not found or Insufficient Privileges' }
  return { warnings, created }
}

module.exports = { applyIntake, splitName }
