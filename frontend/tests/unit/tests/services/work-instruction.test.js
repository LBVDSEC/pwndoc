// CUSTOM ADDITION
import { describe, it, expect, beforeEach, vi } from 'vitest'

vi.mock('boot/axios', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }
}))

import { api } from 'boot/axios'
import WorkInstructionService from '@/services/work-instruction'

describe('WorkInstructionService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    ;['get', 'post', 'put', 'delete'].forEach(m => api[m].mockResolvedValue({ data: { datas: 'ok' } }))
  })

  it('manages the library', async () => {
    await WorkInstructionService.getLibrary()
    expect(api.get).toHaveBeenCalledWith('work-instructions')
    await WorkInstructionService.getLibraryItem('w1')
    expect(api.get).toHaveBeenCalledWith('work-instructions/w1')
    await WorkInstructionService.createLibraryItem({ sourceFilename: 'a.md', markdown: '# A' })
    expect(api.post).toHaveBeenCalledWith('work-instructions', { sourceFilename: 'a.md', markdown: '# A' })
    await WorkInstructionService.updateLibraryItem('w1', { markdown: '# B' })
    expect(api.put).toHaveBeenCalledWith('work-instructions/w1', { markdown: '# B' })
    await WorkInstructionService.deleteLibraryItem('w1')
    expect(api.delete).toHaveBeenCalledWith('work-instructions/w1')
  })

  it('manages the checklist of an audit', async () => {
    await WorkInstructionService.getAuditWorkInstructions('a1')
    expect(api.get).toHaveBeenCalledWith('audits/a1/work-instructions')
    await WorkInstructionService.getAvailable('a1')
    expect(api.get).toHaveBeenCalledWith('audits/a1/work-instructions/available')
    await WorkInstructionService.addToAudit('a1', 'w1')
    expect(api.post).toHaveBeenCalledWith('audits/a1/work-instructions', { workInstructionId: 'w1' })
    await WorkInstructionService.removeFromAudit('a1', 'x1')
    expect(api.delete).toHaveBeenCalledWith('audits/a1/work-instructions/x1')
    await WorkInstructionService.setItems('a1', 'x1', ['n1', 'n2'], true)
    expect(api.put).toHaveBeenCalledWith('audits/a1/work-instructions/x1/items', { nodeIds: ['n1', 'n2'], checked: true })
    await WorkInstructionService.setAll('a1', false)
    expect(api.put).toHaveBeenCalledWith('audits/a1/work-instructions/items', { checked: false })
  })

  it('downloads the PDF as a blob', async () => {
    await WorkInstructionService.downloadPdf('a1', 'x1')
    expect(api.get).toHaveBeenCalledWith('audits/a1/work-instructions/x1/pdf', { responseType: 'blob' })
  })
})
