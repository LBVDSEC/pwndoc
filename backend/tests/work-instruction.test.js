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
  })
}
