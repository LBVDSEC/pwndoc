// CUSTOM ADDITION
const mongoose = require('mongoose')
const { applyIntake } = require('../src/lib/custom/intake-apply')

module.exports = function() {
  describe('intake-apply', () => {
    let Audit, Company, Client, User, CustomField
    let creator, leider, tester
    const general = ['Projectnummer', 'Waar', 'Doelobjecten', 'Reikwijdte en uitvoeringsvariant', 'Projectinformatie', 'Test intern', 'Test extern', 'Intrusief', 'Privileged']

    const proposal = (over = {}) => ({
      formLocale: 'nl-NL', language: 'nl-NL', projectNumber: '0001',
      companyName: 'Intaketestklant', contactName: 'K. Intake', contactEmail: 'k.intake@example.org',
      reviewerNames: ['A. Intakeleider'], pentesterNames: ['P. Intaketester'],
      dateStart: '2026-11-30', dateEnd: '2026-12-02', waar: ['Kantoor'],
      answers: { transparency: 'Veel, white-box', credentials: 'Ja, privileged' },
      testFields: { 'Intrusief': ['Extern'], 'Privileged': ['Extern'], 'Test intern': 'Niet', 'Test extern': 'White-box' },
      questions: ['Vraag een?', 'Vraag twee?'],
      tables: { reikwijdte: '<table><tr><th>R</th></tr></table>', projectinformatie: '<table><tr><th>P</th></tr></table>', doelobjecten: '<table><tr><th>D</th></tr></table>' },
      warnings: [], ...over,
    })

    const cfText = (audit, label) => {
      const e = audit.customFields.find(f => f.customField && f.customField.label === label)
      return e ? e.text : undefined
    }

    async function newAudit(labels = general, extra = {}) {
      const cfs = await CustomField.find({ display: 'general', label: { $in: labels } })
      const q = await CustomField.findOne({ display: 'section', label: 'Onderzoeksvraag 1' })
      const doc = await new Audit({  // the model's create() static needs a real audit type; insert directly
        name: 'Intake apply test', language: 'nl-NL', auditType: 'Intake test', type: 'default', creator: creator._id,
        customFields: cfs.map(c => ({ customField: c.toObject(), text: '' })),
        sections: [{ field: 'ondzv', name: 'Onderzoeksvragen', customFields: [{ customField: q.toObject(), text: '' }] }],
        ...extra,
      }).save()
      return doc._id.toString()
    }

    beforeAll(async () => {
      Audit = mongoose.model('Audit'); Company = mongoose.model('Company'); Client = mongoose.model('Client')
      User = mongoose.model('User'); CustomField = mongoose.model('CustomField')
      for (const label of general) {
        await CustomField.updateOne({ label, display: 'general', displaySub: '' },
          { $setOnInsert: { label, display: 'general', displaySub: '', fieldType: ['Waar', 'Intrusief', 'Privileged'].includes(label) ? 'checkbox' : ['Test intern', 'Test extern'].includes(label) ? 'select' : 'text', text: [] } }, { upsert: true })
      }
      await CustomField.updateOne({ label: 'Onderzoeksvraag 1', display: 'section', displaySub: 'Onderzoeksvragen' },
        { $setOnInsert: { label: 'Onderzoeksvraag 1', display: 'section', displaySub: 'Onderzoeksvragen', fieldType: 'input', text: [] } }, { upsert: true })
      const mk = (username, firstname, lastname) => User.findOneAndUpdate({ username }, { $setOnInsert: { username, password: 'x', firstname, lastname } }, { upsert: true, new: true })
      creator = await mk('intake_creator', 'Cees', 'Intakemaker')
      leider = await mk('intake_leider', 'Anna', 'Intakeleider')
      tester = await mk('intake_tester', 'Piet', 'Intaketester')
    })

    it('fillsAuditFromProposal', async () => {
      const id = await newAudit()
      const r = await applyIntake(id, creator._id.toString(), proposal())
      const a = await Audit.findById(id).populate('company client')
      expect(a.company.name).toBe('Intaketestklant')
      expect(a.client.email).toBe('k.intake@example.org')
      expect(cfText(a, 'Projectnummer')).toBe('0001')
      expect(cfText(a, 'Waar')).toEqual(['Kantoor'])
      expect(cfText(a, 'Reikwijdte en uitvoeringsvariant')).toMatch(/<table/)
      expect(cfText(a, 'Doelobjecten')).toMatch(/<table/)
      expect(a.sections[0].customFields[0].text).toBe('Vraag een?')
      expect(a.date_start).toBe('2026-11-30')
      expect(a.date_end).toBe('2026-12-02')
      expect(a.reviewers.map(String)).toEqual([leider._id.toString()])
      expect(a.collaborators.map(String)).toEqual([tester._id.toString()])
      expect(r.created.company).toBe('Intaketestklant')
      expect(r.created.client).toMatch(/Intake/)
    })

    it('usesChosenCompany', async () => {
      const chosen = await Company.create({ name: 'Gekozen Klant Stichting' })
      const id = await newAudit()
      const r = await applyIntake(id, creator._id.toString(), proposal({ companyName: 'Gekozen Klantt', contactEmail: null }), { companyId: chosen._id.toString() })
      expect((await Audit.findById(id)).company.toString()).toBe(chosen._id.toString())
      expect(r.created.company).toBeUndefined()
      expect(await Company.countDocuments({ name: /gekozen klantt/i })).toBe(0)
    })

    it('createsNewCompanyWhenChosen', async () => {
      await Company.create({ name: 'Nieuwkeuze Klant' })
      const id = await newAudit()
      const r = await applyIntake(id, creator._id.toString(), proposal({ companyName: 'Nieuwkeuze Klantt', contactEmail: null }), { companyId: 'new' })
      expect(r.created.company).toBe('Nieuwkeuze Klantt')
    })

    it('unknownChosenCompanyWarnsAndSetsNone', async () => {
      const id = await newAudit()
      const r = await applyIntake(id, creator._id.toString(), proposal({ companyName: 'Weg Klant', contactEmail: null }), { companyId: '000000000000000000000000' })
      expect((await Audit.findById(id)).company).toBeFalsy()
      expect(r.warnings.join(' ')).toMatch(/gekozen bedrijf/i)
      expect(await Company.countDocuments({ name: 'Weg Klant' })).toBe(0)
    })

    it('matchesCompanyCaseAndSpaces', async () => {
      await Company.create({ name: 'Bestaande  Klant BV' })
      const id = await newAudit()
      const r = await applyIntake(id, creator._id.toString(), proposal({ companyName: 'bestaande klant bv', contactEmail: 'k2@example.org' }))
      const a = await Audit.findById(id).populate('company')
      expect(a.company.name).toBe('Bestaande  Klant BV')
      expect(r.created.company).toBeUndefined()
      expect(await Company.countDocuments({ name: /bestaande/i })).toBe(1)
    })

    it('reusesExistingClientByEmail', async () => {
      const id = await newAudit()
      const r = await applyIntake(id, creator._id.toString(), proposal())
      expect(r.created.client).toBeUndefined()
      expect(await Client.countDocuments({ email: 'k.intake@example.org' })).toBe(1)
    })

    it('clientWithoutEmailWarns', async () => {
      const id = await newAudit()
      const r = await applyIntake(id, creator._id.toString(), proposal({ companyName: 'Andere Klant', contactName: 'Z. Onbekend', contactEmail: null }))
      const a = await Audit.findById(id)
      expect(a.client).toBeFalsy()
      expect(r.warnings.join('\n')).toMatch(/Z\. Onbekend/)
    })

    it('skipsCreatorInUsers', async () => {
      const id = await newAudit()
      const r = await applyIntake(id, creator._id.toString(), proposal({ reviewerNames: ['C. Intakemaker'], pentesterNames: ['C. Intakemaker'] }))
      const a = await Audit.findById(id)
      expect(a.reviewers).toHaveLength(0)
      expect(a.collaborators).toHaveLength(0)
      expect(r.warnings).toBeDefined()
    })

    it('unknownUserWarns', async () => {
      const id = await newAudit()
      const r = await applyIntake(id, creator._id.toString(), proposal({ pentesterNames: ['X. Bestaatniet'] }))
      expect(r.warnings.join('\n')).toMatch(/X\. Bestaatniet/)
    })

    it('missingCustomFieldWarns', async () => {
      await CustomField.deleteOne({ label: 'Projectinformatie', display: 'general' })
      const id = await newAudit(general.filter(l => l !== 'Projectinformatie'))
      const r = await applyIntake(id, creator._id.toString(), proposal())
      const a = await Audit.findById(id)
      expect(cfText(a, 'Projectnummer')).toBe('0001')
      expect(r.warnings.join('\n')).toMatch(/Projectinformatie/)
      await CustomField.create({ label: 'Projectinformatie', display: 'general', displaySub: '', fieldType: 'text', text: [] })
    })

    it('addsFieldMissingFromOlderAudit', async () => {
      const id = await newAudit(general.filter(l => l !== 'Reikwijdte en uitvoeringsvariant'))
      await applyIntake(id, creator._id.toString(), proposal())
      const a = await Audit.findById(id)
      expect(cfText(a, 'Reikwijdte en uitvoeringsvariant')).toMatch(/<table/)
    })

    it('fillsTestFieldsFromProposal', async () => {
      const id = await newAudit()
      const r = await applyIntake(id, creator._id.toString(), proposal())
      const a = await Audit.findById(id)
      expect(cfText(a, 'Intrusief')).toEqual(['Extern'])
      expect(cfText(a, 'Privileged')).toEqual(['Extern'])
      expect(cfText(a, 'Test intern')).toBe('Niet')
      expect(cfText(a, 'Test extern')).toBe('White-box')
      expect(r.warnings.join('\n')).not.toMatch(/niet ingevuld; het formulier zegt/)
    })

    it('ignoresUnknownTestFieldLabels', async () => {
      const id = await newAudit()
      await applyIntake(id, creator._id.toString(), proposal({ testFields: { 'Projectnummer': 'hack', 'Test extern': 'Grey-box' } }))
      const a = await Audit.findById(id)
      expect(cfText(a, 'Projectnummer')).toBe('0001')
      expect(cfText(a, 'Test extern')).toBe('Grey-box')
    })

    it('rejectsNonMember', async () => {
      const id = await newAudit()
      await expect(applyIntake(id, tester._id.toString(), proposal())).rejects.toEqual(expect.objectContaining({ fn: 'NotFound' }))
      const a = await Audit.findById(id)
      expect(a.company).toBeFalsy()
      await expect(applyIntake(id, tester._id.toString(), proposal({ companyName: 'Admin Klant', contactEmail: null }), { isAdmin: true })).resolves.toBeDefined()
    })

    it('keepsRoleExclusivityWithExistingUsers', async () => {
      const id = await newAudit(general, { collaborators: [leider._id], reviewers: [tester._id], approvals: [leider._id] })
      const r = await applyIntake(id, creator._id.toString(), proposal())
      const a = await Audit.findById(id)
      expect(a.reviewers.map(String)).toEqual([tester._id.toString()])
      expect(a.collaborators.map(String)).toEqual([leider._id.toString()])
      expect(a.approvals.map(String)).toEqual([leider._id.toString()])  // existing collaborator: untouched, as in PUT /general
      expect(r.warnings.join('\n')).toMatch(/Intakeleider/)
      expect(r.warnings.join('\n')).toMatch(/Intaketester/)
    })

    it('removesApprovalOfNewCollaborator', async () => {
      const id = await newAudit(general, { approvals: [tester._id] })
      await applyIntake(id, creator._id.toString(), proposal({ reviewerNames: [] }))
      const a = await Audit.findById(id)
      expect(a.collaborators.map(String)).toEqual([tester._id.toString()])
      expect(a.approvals).toHaveLength(0)
    })

    it('clientMatchIsScopedToCompany', async () => {
      const other = await Company.create({ name: 'Ander Bedrijf' })
      await Client.create({ email: 'k.scoped@example.org', firstname: 'K.', lastname: 'Scoped', company: other._id })
      const id = await newAudit()
      const r = await applyIntake(id, creator._id.toString(), proposal({ companyName: 'Scope Klant', contactName: 'K. Scoped', contactEmail: 'k.scoped@example.org' }))
      const a = await Audit.findById(id)
      expect(a.client).toBeFalsy()
      expect(r.warnings.join('\n')).toMatch(/K\. Scoped/)
      const id2 = await newAudit()
      await applyIntake(id2, creator._id.toString(), proposal({ companyName: 'Ander Bedrijf', contactName: 'K. Scoped', contactEmail: null }))
      const a2 = await Audit.findById(id2).populate('client')
      expect(a2.client.email).toBe('k.scoped@example.org')
    })

    it('nameMatchWithOtherEmailIsNotLinked', async () => {
      const c = await Company.create({ name: 'Naamgenoot Klant' })
      await Client.create({ email: 'k.same.a@example.org', firstname: 'K.', lastname: 'Same', company: c._id })
      const id = await newAudit()
      const r = await applyIntake(id, creator._id.toString(), proposal({ companyName: 'Naamgenoot Klant', contactName: 'K. Same', contactEmail: 'k.same.b@example.org' }))
      const a = await Audit.findById(id)
      expect(a.client).toBeFalsy()
      expect(r.warnings.join('\n')).toMatch(/K\. Same/)
      expect(await Client.countDocuments({ lastname: 'Same' })).toBe(1)
    })

    it('rejectsNonEditOrMultiAudit', async () => {
      const id = await newAudit(general, { state: 'REVIEW' })
      await expect(applyIntake(id, creator._id.toString(), proposal())).rejects.toEqual(expect.objectContaining({ fn: 'BadParameters' }))
      const id2 = await newAudit(general, { type: 'multi' })
      await expect(applyIntake(id2, creator._id.toString(), proposal())).rejects.toEqual(expect.objectContaining({ fn: 'BadParameters' }))
    })
  })
}
