// CUSTOM ADDITION
// updateAll() on list-style models must wait for insertMany and pass its errors on.
const mongoose = require('mongoose')

module.exports = function() {
  describe('updateAll waits for insertMany', () => {
    const models = [
      ['AuditType', [{name: 'Race Web', templates: []}]],
      ['VulnerabilityType', [{name: 'Race Type', locale: 'en'}]],
      ['CustomSection', [{field: 'race', name: 'Race', locale: 'en'}]],
      ['VulnerabilityCategory', [{name: 'Race Category'}]],
      ['Language', [{language: 'Race', locale: 'rc'}]]
    ]

    afterEach(() => {
      jest.restoreAllMocks()
    })

    models.forEach(([modelName, payload]) => {
      it(`${modelName}.updateAll resolves only after the documents are inserted`, async () => {
        const Model = mongoose.model(modelName)
        let inserted = false
        jest.spyOn(Model, 'deleteMany').mockResolvedValue({deletedCount: 0})
        jest.spyOn(Model, 'insertMany').mockImplementation(() => new Promise(resolve => {
          setTimeout(() => { inserted = true; resolve([]) }, 50)
        }))

        await Model.updateAll(payload)
        expect(inserted).toBe(true)
      })

      it(`${modelName}.updateAll rejects when insertMany fails`, async () => {
        const Model = mongoose.model(modelName)
        jest.spyOn(Model, 'deleteMany').mockResolvedValue({deletedCount: 0})
        jest.spyOn(Model, 'insertMany').mockRejectedValue(new Error('insert failed'))

        await expect(Model.updateAll(payload)).rejects.toThrow('insert failed')
      })
    })
  })
}
