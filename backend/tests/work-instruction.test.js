// CUSTOM ADDITION
module.exports = function(request, app) {
  describe('Work instructions', () => {
    var adminToken = ''
    var userToken = ''
    var demoId = ''
    const demoMd = '# Demo\n## A\n- [ ] q1\n- [ ] q2'

    const asAdmin = (req) => req.set('Cookie', [`token=JWT ${adminToken}`])
    const asUser = (req) => req.set('Cookie', [`token=JWT ${userToken}`])

    beforeAll(async () => {
      var response = await request(app).post('/api/users/token').send({username: 'admin', password: 'Admin123'})
      adminToken = response.body.datas.token
      await asAdmin(request(app).post('/api/users'))
        .send({username: 'wi-user', password: 'Wiuser123', firstname: 'Wi', lastname: 'User', roles: ['user']})
      response = await request(app).post('/api/users/token').send({username: 'wi-user', password: 'Wiuser123'})
      userToken = response.body.datas.token
    })

    // The library is not part of the PwnDoc backup; leave no library documents
    // behind so the backup restore test can compare every collection.
    afterAll(async () => {
      const list = await asAdmin(request(app).get('/api/work-instructions'))
      for (const wi of list.body.datas || [])
        await asAdmin(request(app).delete(`/api/work-instructions/${wi._id}`))
    })

    describe('Work instruction library', () => {
      it('Creates a work instruction from Markdown', async () => {
        var response = await asAdmin(request(app).post('/api/work-instructions'))
          .send({sourceFilename: 'demo.md', markdown: demoMd})
        expect(response.status).toBe(201)
        demoId = response.body.datas._id
        expect(demoId).toBeTruthy()
      })

      it('Lists work instructions without the Markdown body', async () => {
        var response = await asAdmin(request(app).get('/api/work-instructions'))
        expect(response.status).toBe(200)
        const demo = response.body.datas.find(w => w._id === demoId)
        expect(demo).toMatchObject({name: 'demo', title: 'Demo', itemCount: 2, sourceFilename: 'demo.md'})
        expect(demo.markdown).toBeUndefined()
      })

      it('Rejects a duplicate name', async () => {
        var response = await asAdmin(request(app).post('/api/work-instructions'))
          .send({sourceFilename: 'demo.md', markdown: demoMd})
        expect(response.status).toBe(422)
      })

      it('Rejects Markdown without checklist items', async () => {
        var response = await asAdmin(request(app).post('/api/work-instructions'))
          .send({sourceFilename: 'empty.md', markdown: '# Empty\ntext only'})
        expect(response.status).toBe(422)
      })

      it('Rejects Markdown larger than 512 KB', async () => {
        var response = await asAdmin(request(app).post('/api/work-instructions'))
          .send({sourceFilename: 'big.md', markdown: '# Big\n- [ ] q\n' + 'x'.repeat(512 * 1024)})
        expect(response.status).toBe(422)
      })

      it('Rejects a non-string file name with a validation error', async () => {
        var response = await asAdmin(request(app).post('/api/work-instructions'))
          .send({sourceFilename: {a: 1}, markdown: demoMd})
        expect(response.status).toBe(422)
        response = await asAdmin(request(app).put(`/api/work-instructions/${demoId}`)).send({sourceFilename: ['x']})
        expect(response.status).toBe(422)
      })

      it('Rejects a missing or non-string Markdown body', async () => {
        var response = await asAdmin(request(app).post('/api/work-instructions'))
          .send({sourceFilename: 'x.md', markdown: {a: 1}})
        expect(response.status).toBe(422)
        response = await asAdmin(request(app).post('/api/work-instructions')).send({name: 'x'})
        expect(response.status).toBe(422)
      })

      it('Gets one work instruction with Markdown and a parsed preview', async () => {
        var response = await asAdmin(request(app).get(`/api/work-instructions/${demoId}`))
        expect(response.status).toBe(200)
        expect(response.body.datas.markdown).toBe(demoMd)
        expect(response.body.datas.preview.map(n => n.type)).toEqual(['h1', 'h2', 'item', 'item'])
      })

      it('Updates the Markdown and recounts the items', async () => {
        var before = (await asAdmin(request(app).get(`/api/work-instructions/${demoId}`))).body.datas.updatedAt
        await new Promise(r => setTimeout(r, 20))
        var response = await asAdmin(request(app).put(`/api/work-instructions/${demoId}`))
          .send({markdown: demoMd + '\n- [ ] q3'})
        expect(response.status).toBe(200)
        var after = (await asAdmin(request(app).get(`/api/work-instructions/${demoId}`))).body.datas
        expect(after.itemCount).toBe(3)
        expect(new Date(after.updatedAt).getTime()).toBeGreaterThan(new Date(before).getTime())
        // restore for the audit tests
        await asAdmin(request(app).put(`/api/work-instructions/${demoId}`)).send({markdown: demoMd})
      })

      it('Rejects an update with invalid Markdown', async () => {
        var response = await asAdmin(request(app).put(`/api/work-instructions/${demoId}`)).send({markdown: 'nothing'})
        expect(response.status).toBe(422)
      })

      it('Lets a regular user read but not manage the library', async () => {
        var response = await asUser(request(app).get('/api/work-instructions'))
        expect(response.status).toBe(200)
        response = await asUser(request(app).post('/api/work-instructions')).send({sourceFilename: 'u.md', markdown: demoMd})
        expect(response.status).toBe(403)
        response = await asUser(request(app).delete(`/api/work-instructions/${demoId}`))
        expect(response.status).toBe(403)
      })

      it('Deletes a work instruction', async () => {
        var created = await asAdmin(request(app).post('/api/work-instructions'))
          .send({name: 'to-delete', sourceFilename: 'td.md', markdown: demoMd})
        var id = created.body.datas._id
        var response = await asAdmin(request(app).delete(`/api/work-instructions/${id}`))
        expect(response.status).toBe(200)
        response = await asAdmin(request(app).get(`/api/work-instructions/${id}`))
        expect(response.status).toBe(404)
      })

      it('Returns 404 for an unknown or invalid id', async () => {
        var response = await asAdmin(request(app).get('/api/work-instructions/000000000000000000000000'))
        expect(response.status).toBe(404)
        response = await asAdmin(request(app).get('/api/work-instructions/not-an-id'))
        expect(response.status).toBe(404)
      })
    })

    describe('Audit work instructions', () => {
      var auditId = ''
      var libA = ''
      var libB = ''
      var wiId = ''
      var itemIds = []
      var headingId = ''
      var outsiderToken = ''
      var testerToken = ''
      const libMd = '# Audit Demo\n## Part\n- [x] first\n- [ ] second'

      const getWis = async () => (await asAdmin(request(app).get(`/api/audits/${auditId}/work-instructions`))).body.datas
      const binaryParser = (res, cb) => {
        res.setEncoding('binary'); let data = ''
        res.on('data', c => { data += c }); res.on('end', () => cb(null, Buffer.from(data, 'binary')))
      }

      beforeAll(async () => {
        var r = await asAdmin(request(app).post('/api/work-instructions')).send({name: 'audit-demo', sourceFilename: 'audit-demo.md', markdown: libMd})
        libA = r.body.datas._id
        r = await asAdmin(request(app).post('/api/work-instructions')).send({name: 'audit-demo2', sourceFilename: 'audit-demo2.md', markdown: libMd})
        libB = r.body.datas._id
        r = await asAdmin(request(app).post('/api/audits')).send({name: 'WI Audit', language: 'en', auditType: 'Web'})
        auditId = r.body.datas.audit._id
        await asAdmin(request(app).put(`/api/audits/${auditId}/general`)).send({company: {name: 'Acme'}})

        await asAdmin(request(app).post('/api/users'))
          .send({username: 'wi-outsider', password: 'Outsider123', firstname: 'Out', lastname: 'Sider', roles: ['user']})
        r = await request(app).post('/api/users/token').send({username: 'wi-outsider', password: 'Outsider123'})
        outsiderToken = r.body.datas.token

        await asAdmin(request(app).post('/api/data/roles')).send({name: 'wi-tester', displayName: 'WI Tester', allows: ['audits:read', 'audits:update']})
        await asAdmin(request(app).post('/api/users'))
          .send({username: 'wi-tester', password: 'Tester1234', firstname: 'Tess', lastname: 'Ter', roles: ['wi-tester']})
        r = await asAdmin(request(app).get('/api/users/wi-tester'))
        const testerId = r.body.datas._id
        await asAdmin(request(app).put(`/api/audits/${auditId}/general`)).send({collaborators: [{_id: testerId}]})
        r = await request(app).post('/api/users/token').send({username: 'wi-tester', password: 'Tester1234'})
        testerToken = r.body.datas.token
      })

      it('Lists the library instructions that can be added', async () => {
        var r = await asAdmin(request(app).get(`/api/audits/${auditId}/work-instructions/available`))
        expect(r.status).toBe(200)
        const names = r.body.datas.map(w => w.name)
        expect(names).toEqual(expect.arrayContaining(['audit-demo', 'audit-demo2']))
        expect(r.body.datas[0].markdown).toBeUndefined()
      })

      it('Adds a work instruction as an unchecked snapshot', async () => {
        var r = await asAdmin(request(app).post(`/api/audits/${auditId}/work-instructions`)).send({workInstructionId: libA})
        expect(r.status).toBe(201)
        const wis = await getWis()
        expect(wis).toHaveLength(1)
        expect(wis[0]).toMatchObject({name: 'audit-demo', title: 'Audit Demo', sourceFilename: 'audit-demo.md', outdated: false})
        const items = wis[0].nodes.filter(n => n.type === 'item')
        expect(items).toHaveLength(2)
        items.forEach(n => expect(n.checked).toBe(false))
        wiId = wis[0]._id
        itemIds = items.map(n => n._id)
        headingId = wis[0].nodes.find(n => n.type === 'h2')._id

        r = await asAdmin(request(app).get(`/api/audits/${auditId}/work-instructions/available`))
        expect(r.body.datas.map(w => w.name)).not.toContain('audit-demo')
      })

      it('Includes the work instructions in the audit document', async () => {
        var r = await asAdmin(request(app).get(`/api/audits/${auditId}`))
        expect(r.body.datas.workInstructions).toHaveLength(1)
      })

      it('Rejects adding the same instruction twice or an unknown one', async () => {
        var r = await asAdmin(request(app).post(`/api/audits/${auditId}/work-instructions`)).send({workInstructionId: libA})
        expect(r.status).toBe(422)
        expect(r.body.datas).toBe('This work instruction has already been added to the audit')
        r = await asAdmin(request(app).post(`/api/audits/${auditId}/work-instructions`)).send({workInstructionId: '000000000000000000000000'})
        expect(r.status).toBe(404)
      })

      it('Checks and unchecks an item and records who and when', async () => {
        var r = await asAdmin(request(app).put(`/api/audits/${auditId}/work-instructions/${wiId}/items`)).send({nodeIds: [itemIds[0]], checked: true})
        expect(r.status).toBe(200)
        var node = (await getWis())[0].nodes.find(n => n._id === itemIds[0])
        expect(node.checked).toBe(true)
        expect(node.checkedBy).toMatchObject({firstname: expect.any(String), lastname: expect.any(String)})
        expect(node.checkedAt).toBeTruthy()

        r = await asAdmin(request(app).put(`/api/audits/${auditId}/work-instructions/${wiId}/items`)).send({nodeIds: [itemIds[0]], checked: false})
        node = (await getWis())[0].nodes.find(n => n._id === itemIds[0])
        expect(node.checked).toBe(false)
        expect(node.checkedBy).toBeFalsy()
        expect(node.checkedAt).toBeFalsy()
      })

      it('Keeps both checks when two testers check at the same time', async () => {
        await Promise.all([
          asAdmin(request(app).put(`/api/audits/${auditId}/work-instructions/${wiId}/items`)).send({nodeIds: [itemIds[0]], checked: true}),
          request(app).put(`/api/audits/${auditId}/work-instructions/${wiId}/items`).set('Cookie', [`token=JWT ${testerToken}`]).send({nodeIds: [itemIds[1]], checked: true})
        ])
        const items = (await getWis())[0].nodes.filter(n => n.type === 'item')
        expect(items.map(n => n.checked)).toEqual([true, true])
        expect(items[1].checkedBy.firstname).toBe('Tess')
      })

      it('Validates the item update and ignores headings', async () => {
        var r = await asAdmin(request(app).put(`/api/audits/${auditId}/work-instructions/${wiId}/items`)).send({nodeIds: [], checked: true})
        expect(r.status).toBe(422)
        r = await asAdmin(request(app).put(`/api/audits/${auditId}/work-instructions/${wiId}/items`)).send({nodeIds: [itemIds[0]], checked: 'yes'})
        expect(r.status).toBe(422)
        r = await asAdmin(request(app).put(`/api/audits/${auditId}/work-instructions/${wiId}/items`)).send({nodeIds: ['bad-id'], checked: true})
        expect(r.status).toBe(422)
        await asAdmin(request(app).put(`/api/audits/${auditId}/work-instructions/${wiId}/items`)).send({nodeIds: [headingId], checked: true})
        const heading = (await getWis())[0].nodes.find(n => n._id === headingId)
        expect(heading.checked).toBeFalsy()
      })

      it('Checks and unchecks everything in the audit at once', async () => {
        await asAdmin(request(app).post(`/api/audits/${auditId}/work-instructions`)).send({workInstructionId: libB})
        var r = await asAdmin(request(app).put(`/api/audits/${auditId}/work-instructions/items`)).send({checked: false})
        expect(r.status).toBe(200)
        var all = (await getWis()).flatMap(w => w.nodes.filter(n => n.type === 'item'))
        expect(all).toHaveLength(4)
        all.forEach(n => expect(n.checked).toBe(false))
        r = await asAdmin(request(app).put(`/api/audits/${auditId}/work-instructions/items`)).send({checked: true})
        all = (await getWis()).flatMap(w => w.nodes.filter(n => n.type === 'item'))
        all.forEach(n => { expect(n.checked).toBe(true); expect(n.checkedBy).toBeTruthy() })
        r = await asAdmin(request(app).put(`/api/audits/${auditId}/work-instructions/items`)).send({})
        expect(r.status).toBe(422)
      })

      it('Treats check all on an audit from before this feature as a no-op', async () => {
        var r = await asAdmin(request(app).post('/api/audits')).send({name: 'WI Old Audit', language: 'en', auditType: 'Web'})
        const oldId = r.body.datas.audit._id
        await require('mongoose').connection.db.collection('audits').updateOne(
          {_id: new (require('mongoose').Types.ObjectId)(oldId)}, {$unset: {workInstructions: ''}})
        r = await asAdmin(request(app).put(`/api/audits/${oldId}/work-instructions/items`)).send({checked: true})
        expect(r.status).toBe(200)
        r = await asAdmin(request(app).get(`/api/audits/${oldId}/work-instructions`))
        expect(r.status).toBe(200)
        expect(r.body.datas).toEqual([])
        await asAdmin(request(app).delete(`/api/audits/${oldId}`))
      })

      it('Lets a custom role with audit rights pick and check instructions', async () => {
        var r = await request(app).get(`/api/audits/${auditId}/work-instructions/available`).set('Cookie', [`token=JWT ${testerToken}`])
        expect(r.status).toBe(200)
        r = await request(app).get(`/api/audits/${auditId}/work-instructions`).set('Cookie', [`token=JWT ${testerToken}`])
        expect(r.status).toBe(200)
      })

      it('Hides the checklist from users who are not part of the audit', async () => {
        var r = await request(app).get(`/api/audits/${auditId}/work-instructions`).set('Cookie', [`token=JWT ${outsiderToken}`])
        expect(r.status).toBe(404)
        r = await request(app).put(`/api/audits/${auditId}/work-instructions/${wiId}/items`).set('Cookie', [`token=JWT ${outsiderToken}`]).send({nodeIds: [itemIds[0]], checked: false})
        expect(r.status).toBe(404)
        r = await request(app).get(`/api/audits/${auditId}/work-instructions/${wiId}/pdf`).set('Cookie', [`token=JWT ${outsiderToken}`])
        expect(r.status).toBe(404)
      })

      it('Generates a PDF with the user, the company and the counts', async () => {
        var r = await asAdmin(request(app).get(`/api/audits/${auditId}/work-instructions/${wiId}/pdf`)).buffer(true).parse(binaryParser)
        expect(r.status).toBe(200)
        expect(r.headers['content-type']).toMatch(/^application\/pdf/)
        expect(r.headers['content-disposition']).toMatch(/attachment; filename="work-instruction-audit-demo-\d{4}-\d{2}-\d{2}\.pdf"/)
        const me = (await asAdmin(request(app).get('/api/users/me'))).body.datas
        const pdf = r.body.toString('latin1')
        expect(pdf.startsWith('%PDF-1.4')).toBe(true)
        expect(pdf).toContain(`(Performed by: ${me.firstname} ${me.lastname}, Tess Ter)`)
        expect(pdf).toContain(`(Generated by: ${me.firstname} ${me.lastname})`)
        expect(pdf).toContain('(Company: Acme)')
        expect(pdf).toContain('(Audit: WI Audit)')
        expect(pdf).toContain('(Checked: 2 of 2)')
      })

      it('Marks an instruction as outdated when the library changes, without touching the snapshot', async () => {
        await asAdmin(request(app).put(`/api/work-instructions/${libA}`)).send({markdown: libMd + '\n- [ ] third'})
        var wi = (await getWis()).find(w => w._id === wiId)
        expect(wi.outdated).toBe(true)
        expect(wi.nodes.filter(n => n.type === 'item')).toHaveLength(2)

        await asAdmin(request(app).delete(`/api/work-instructions/${libA}`))
        wi = (await getWis()).find(w => w._id === wiId)
        expect(wi.outdated).toBe(false)
        var r = await asAdmin(request(app).get(`/api/audits/${auditId}/work-instructions/${wiId}/pdf`))
        expect(r.status).toBe(200)
      })

      it('Blocks changes outside the EDIT state when reviews are enabled', async () => {
        var r = await asAdmin(request(app).put('/api/settings')).send({reviews: {enabled: true}})
        expect(r.status).toBe(200)
        r = await asAdmin(request(app).put(`/api/audits/${auditId}/updateReadyForReview`)).send({state: 'REVIEW'})
        expect(r.status).toBe(200)

        r = await asAdmin(request(app).put(`/api/audits/${auditId}/work-instructions/${wiId}/items`)).send({nodeIds: [itemIds[0]], checked: false})
        expect(r.status).toBe(403)
        r = await asAdmin(request(app).put(`/api/audits/${auditId}/work-instructions/items`)).send({checked: false})
        expect(r.status).toBe(403)
        r = await asAdmin(request(app).delete(`/api/audits/${auditId}/work-instructions/${wiId}`))
        expect(r.status).toBe(403)
        r = await asAdmin(request(app).get(`/api/audits/${auditId}/work-instructions/${wiId}/pdf`))
        expect(r.status).toBe(200)

        await asAdmin(request(app).put(`/api/audits/${auditId}/updateReadyForReview`)).send({state: 'EDIT'})
        r = await asAdmin(request(app).put('/api/settings')).send({reviews: {enabled: false}})
        expect(r.status).toBe(200)
      })

      it('Refuses work instructions on a retest', async () => {
        var r = await asAdmin(request(app).post(`/api/audits/${auditId}/retest`)).send({auditType: 'Web'})
        expect(r.status).toBe(201)
        const retestId = r.body.datas.audit._id
        r = await asAdmin(request(app).get(`/api/audits/${retestId}`))
        expect(r.body.datas.workInstructions || []).toHaveLength(0)
        r = await asAdmin(request(app).post(`/api/audits/${retestId}/work-instructions`)).send({workInstructionId: libB})
        expect(r.status).toBe(422)
        expect(r.body.datas).toBe('A retest has no work instructions')
        await asAdmin(request(app).delete(`/api/audits/${retestId}`))
      })

      it('Removes a work instruction from the audit', async () => {
        var r = await asAdmin(request(app).delete(`/api/audits/${auditId}/work-instructions/${wiId}`))
        expect(r.status).toBe(200)
        const wis = await getWis()
        expect(wis.map(w => w._id)).not.toContain(wiId)
        r = await asAdmin(request(app).delete(`/api/audits/${auditId}/work-instructions/${wiId}`))
        expect(r.status).toBe(404)
      })
    })
  })
}
