// CUSTOM ADDITION
const mongoose = require('mongoose')
const { buildFakeIntake, buildOtherDocx } = require('./helpers/fake-intake')
// required at load time: the same acl instance as the app (a later jest.resetModules elsewhere would give a fresh one)
const { acl } = require('../src/lib/auth')

module.exports = function(request, app) {
  describe('intake routes', () => {
    let token = ''
    const b64 = buf => buf.toString('base64')
    const auth = r => r.set('Cookie', [`token=JWT ${token}`])

    beforeAll(async () => {
      // test-utils resets the database before this suite: create the first user if needed
      const init = await request(app).get('/api/users/init')
      if (init.body.datas === true)
        await request(app).post('/api/users/init').send({username: 'admin', password: 'Admin123', firstname: 'Admin', lastname: 'Intake'})
      const response = await request(app).post('/api/users/token').send({username: 'admin', password: 'Admin123'})
      expect(response.status).toBe(200)
      token = response.body.datas.token
      const CustomField = mongoose.model('CustomField')
      await CustomField.updateOne({ label: 'Projectnummer', display: 'general', displaySub: '' },
        { $setOnInsert: { label: 'Projectnummer', display: 'general', displaySub: '', fieldType: 'input', text: [] } }, { upsert: true })
    })

    it('parseReturnsName', async () => {
      const r = await auth(request(app).post('/api/audits/intake/parse')).send({ file: b64(buildFakeIntake({ locale: 'nl-NL' })) })
      expect(r.status).toBe(200)
      expect(r.body.datas.name).toBe('Testklant - 0001')
      expect(r.body.datas.language).toBe('nl-NL')
      expect(r.body.datas.formLocale).toBe('nl-NL')
      expect(Array.isArray(r.body.datas.warnings)).toBe(true)
      expect(r.body.datas.tables).toBeUndefined()
    })

    it('parseSuggestsSimilarCompany', async () => {
      const Company = mongoose.model('Company')
      const c = await Company.create({ name: 'Stichting Testklantt' })
      const r = await auth(request(app).post('/api/audits/intake/parse')).send({ file: b64(buildFakeIntake({ locale: 'nl-NL' })) })
      expect(r.status).toBe(200)
      expect(r.body.datas.companyName).toBe('Testklant')
      expect(r.body.datas.companySuggestions[0]).toEqual(expect.objectContaining({ _id: c._id.toString(), name: 'Stichting Testklantt', exact: false }))
      await Company.deleteOne({ _id: c._id })
    })

    it('parseAcceptsDataUrlPrefix', async () => {
      const file = 'data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,' + b64(buildFakeIntake({ locale: 'en-US', lang: 1 }))
      const r = await auth(request(app).post('/api/audits/intake/parse')).send({ file })
      expect(r.status).toBe(200)
      expect(r.body.datas.language).toBe('en-US')
    })

    it('rejectsNonIntake', async () => {
      const r = await auth(request(app).post('/api/audits/intake/parse')).send({ file: b64(buildOtherDocx()) })
      expect(r.status).toBe(422)
      expect(String(r.body.datas)).toMatch(/intakeformulier/i)
      const r2 = await auth(request(app).post('/api/audits/intake/parse')).send({})
      expect(r2.status).toBe(422)
      const r3 = await auth(request(app).post('/api/audits/intake/parse')).send({ file: { x: 1 } })
      expect(r3.status).toBe(422)
    })

    it('rejectsTooLarge', async () => {
      const r = await auth(request(app).post('/api/audits/intake/parse')).send({ file: Buffer.alloc(11 * 1024 * 1024, 1).toString('base64') })
      expect(r.status).toBe(422)
      expect(String(r.body.datas)).toMatch(/te groot/i)
    })

    it('applyRequiresAuth', async () => {
      const r = await request(app).post('/api/audits/000000000000000000000000/intake').send({ file: b64(buildFakeIntake()) })
      expect(r.status).toBe(401)
      const r2 = await request(app).post('/api/audits/intake/parse').send({ file: b64(buildFakeIntake()) })
      expect(r2.status).toBe(401)
    })

    it('applyUnknownAuditIs404', async () => {
      const r = await auth(request(app).post('/api/audits/000000000000000000000000/intake')).send({ file: b64(buildFakeIntake()) })
      expect(r.status).toBe(404)
    })

    it('applyUsesChosenCompany', async () => {
      const admin = await mongoose.model('User').findOne({ username: 'admin' })
      const chosen = await mongoose.model('Company').create({ name: 'Route Gekozen' })
      const doc = await new (mongoose.model('Audit'))({ name: 'Keuze', language: 'nl-NL', auditType: 'Pentest', creator: admin._id }).save()
      const r = await auth(request(app).post(`/api/audits/${doc._id}/intake`)).send({ file: b64(buildFakeIntake({ locale: 'nl-NL' })), companyId: chosen._id.toString() })
      expect(r.status).toBe(200)
      expect((await mongoose.model('Audit').findById(doc._id)).company.toString()).toBe(chosen._id.toString())
      const bad = await auth(request(app).post(`/api/audits/${doc._id}/intake`)).send({ file: b64(buildFakeIntake({ locale: 'nl-NL' })), companyId: { $ne: null } })
      expect(bad.status).toBe(422)
    })

    it('ignoresCompanyChoiceWithoutCompaniesRead', async () => {
      // a role that may create/update audits but not read companies gets no suggestions and cannot pick a company by id
      const allows = ['audits:create', 'audits:read', 'audits:update']
      await mongoose.model('Role').create({ name: 'intake-nocomp', displayName: 'Intake no companies', allows })
      acl.roles['intake-nocomp'] = { allows }
      const u = await auth(request(app).post('/api/users')).send({ username: 'intake-nocomp', password: 'Nocomp1234', firstname: 'No', lastname: 'Comp', roles: ['intake-nocomp'] })
      expect(u.status).toBe(201)
      const t = (await request(app).post('/api/users/token').send({ username: 'intake-nocomp', password: 'Nocomp1234' })).body.datas.token
      const as = r => r.set('Cookie', [`token=JWT ${t}`])
      const secret = await mongoose.model('Company').create({ name: 'Geheim Bedrijf' })
      const parsed = await as(request(app).post('/api/audits/intake/parse')).send({ file: b64(buildFakeIntake({ locale: 'nl-NL' })) })
      expect(parsed.status).toBe(200)
      expect(parsed.body.datas.companySuggestions).toEqual([])
      const user = await mongoose.model('User').findOne({ username: 'intake-nocomp' })
      const doc = await new (mongoose.model('Audit'))({ name: 'Geen keuze', language: 'nl-NL', auditType: 'Pentest', creator: user._id }).save()
      const r = await as(request(app).post(`/api/audits/${doc._id}/intake`)).send({ file: b64(buildFakeIntake({ locale: 'nl-NL' })), companyId: secret._id.toString() })
      expect(r.status).toBe(200)
      const company = (await mongoose.model('Audit').findById(doc._id)).company
      expect(String(company)).not.toBe(secret._id.toString())
    })

    it('applyFillsAudit', async () => {
      // no audit types/templates exist after the reset: insert the audit directly
      const admin = await mongoose.model('User').findOne({ username: 'admin' })
      const doc = await new (mongoose.model('Audit'))({ name: 'Testklant - 0001', language: 'nl-NL', auditType: 'Pentest', creator: admin._id }).save()
      const id = doc._id.toString()
      const r = await auth(request(app).post(`/api/audits/${id}/intake`)).send({ file: b64(buildFakeIntake({ locale: 'nl-NL' })) })
      expect(r.status).toBe(200)
      expect(Array.isArray(r.body.datas.warnings)).toBe(true)
      const g = await auth(request(app).get(`/api/audits/${id}/general`))
      const pn = g.body.datas.customFields.find(f => f.customField && f.customField.label === 'Projectnummer')
      expect(pn.text).toBe('0001')
      expect(g.body.datas.company.name).toBe('Testklant')
      expect(g.body.datas.date_start).toBe('2026-11-30')
    })
  })
}
