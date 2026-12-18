// CUSTOM ADDITION
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

const userStore = { isAllowed: vi.fn(() => true) }
vi.mock('src/stores/user', () => ({ useUserStore: vi.fn(() => userStore) }))

vi.mock('@/services/work-instruction', () => ({
  default: {
    getLibrary: vi.fn(),
    getLibraryItem: vi.fn(),
    createLibraryItem: vi.fn(),
    updateLibraryItem: vi.fn(),
    deleteLibraryItem: vi.fn()
  }
}))

vi.mock('@/boot/i18n', () => ({ $t: (key) => key }))

vi.mock('quasar', async () => {
  const actual = await vi.importActual('quasar')
  return { ...actual, Notify: { create: vi.fn() }, Dialog: { create: vi.fn() } }
})

import WorkInstructionService from '@/services/work-instruction'
import { Notify, Dialog, QBtn, QCard, QCardSection, QFile, QIcon, QDialog, QMarkupTable } from 'quasar'
import ManageWorkInstructions from '@/pages/data/custom/work-instructions.vue'

const file = (name, content) => new File([content], name, { type: 'text/markdown' })

describe('Custom data: work instructions', () => {
  let dialogOk

  beforeEach(() => {
    vi.clearAllMocks()
    userStore.isAllowed.mockImplementation(() => true)
    WorkInstructionService.getLibrary.mockResolvedValue({ data: { datas: [
      { _id: 'w1', name: 'demo', title: 'Demo', itemCount: 2, sourceFilename: 'demo.md', updatedAt: '2026-12-18T10:00:00Z' }
    ] } })
    ;['createLibraryItem', 'updateLibraryItem', 'deleteLibraryItem'].forEach(fn => WorkInstructionService[fn].mockResolvedValue({ data: { datas: 'ok' } }))
    WorkInstructionService.getLibraryItem.mockResolvedValue({ data: { datas: { _id: 'w1', name: 'demo', preview: [
      { type: 'h1', text: 'Demo' }, { type: 'item', text: 'q1', depth: 0 }
    ] } } })
    dialogOk = null
    Dialog.create.mockImplementation(() => {
      const chain = { onOk: (cb) => { dialogOk = cb; return chain }, onCancel: () => chain }
      return chain
    })
  })

  const createWrapper = async () => {
    const wrapper = mount(ManageWorkInstructions, {
      global: {
        components: { QBtn, QCard, QCardSection, QFile, QIcon, QDialog, QMarkupTable },
        stubs: { 'q-tooltip': true },
        mocks: { $t: (key) => key }
      }
    })
    await flushPromises()
    return wrapper
  }

  it('lists the library', async () => {
    const wrapper = await createWrapper()
    expect(WorkInstructionService.getLibrary).toHaveBeenCalled()
    expect(wrapper.text()).toContain('demo')
    expect(wrapper.text()).toContain('Demo')
  })

  it('uploads each Markdown file as text and refreshes', async () => {
    const wrapper = await createWrapper()
    await wrapper.vm.uploadFiles([file('demo2.md', '# D\n- [ ] q'), file('other.md', '# O\n- [ ] q')])
    expect(WorkInstructionService.createLibraryItem).toHaveBeenCalledWith({ sourceFilename: 'demo2.md', markdown: '# D\n- [ ] q' })
    expect(WorkInstructionService.createLibraryItem).toHaveBeenCalledWith({ sourceFilename: 'other.md', markdown: '# O\n- [ ] q' })
    expect(WorkInstructionService.getLibrary).toHaveBeenCalledTimes(2)
  })

  it('keeps uploading the other files when one fails', async () => {
    WorkInstructionService.createLibraryItem
      .mockRejectedValueOnce({ response: { data: { datas: 'A work instruction with this name already exists' } } })
      .mockResolvedValueOnce({ data: { datas: 'ok' } })
    const wrapper = await createWrapper()
    await wrapper.vm.uploadFiles([file('demo.md', '# D\n- [ ] q'), file('new.md', '# N\n- [ ] q')])
    expect(WorkInstructionService.createLibraryItem).toHaveBeenCalledTimes(2)
    expect(Notify.create).toHaveBeenCalledWith(expect.objectContaining({ color: 'negative' }))
  })

  it('replaces the Markdown of an existing instruction', async () => {
    const wrapper = await createWrapper()
    await wrapper.vm.replaceFile(wrapper.vm.library[0], file('demo-v2.md', '# D2\n- [ ] q'))
    expect(WorkInstructionService.updateLibraryItem).toHaveBeenCalledWith('w1', { sourceFilename: 'demo-v2.md', markdown: '# D2\n- [ ] q' })
  })

  it('asks for confirmation before deleting', async () => {
    const wrapper = await createWrapper()
    wrapper.vm.confirmDelete(wrapper.vm.library[0])
    expect(WorkInstructionService.deleteLibraryItem).not.toHaveBeenCalled()
    await dialogOk()
    expect(WorkInstructionService.deleteLibraryItem).toHaveBeenCalledWith('w1')
  })

  it('shows a parsed preview', async () => {
    const wrapper = await createWrapper()
    await wrapper.vm.showPreview(wrapper.vm.library[0])
    expect(WorkInstructionService.getLibraryItem).toHaveBeenCalledWith('w1')
    expect(wrapper.vm.preview.nodes.map(n => n.text)).toEqual(['Demo', 'q1'])
  })

  it('hides management controls without the permissions', async () => {
    userStore.isAllowed.mockImplementation((p) => p === 'work-instructions:read')
    const wrapper = await createWrapper()
    expect(wrapper.find('[data-testid="wi-upload"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="wi-delete-w1"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="wi-replace-w1"]').exists()).toBe(false)
  })
})
