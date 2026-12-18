// CUSTOM ADDITION
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { ref } from 'vue'

vi.mock('@/services/work-instruction', () => ({
  default: {
    getAuditWorkInstructions: vi.fn(),
    getAvailable: vi.fn(),
    addToAudit: vi.fn(),
    removeFromAudit: vi.fn(),
    setItems: vi.fn(),
    setAll: vi.fn(),
    downloadPdf: vi.fn()
  }
}))

vi.mock('@/services/utils', () => ({
  default: { AUDIT_VIEW_STATE: { EDIT: 0, EDIT_READONLY: 1 } }
}))

vi.mock('@/boot/i18n', () => ({ $t: (key) => key }))

vi.mock('quasar', async () => {
  const actual = await vi.importActual('quasar')
  return {
    ...actual,
    Notify: { create: vi.fn() },
    Dialog: { create: vi.fn() }
  }
})

import WorkInstructionService from '@/services/work-instruction'
import { Notify, Dialog, QCheckbox, QBtn, QSelect, QCard, QCardSection, QBadge, QSeparator, QIcon, QSpace } from 'quasar'
import WorkInstructionsPage from '@/pages/audits/edit/work-instructions/index.vue'

const sampleWis = () => ([{
  _id: 'wi1',
  name: 'demo',
  title: 'Demo Instruction',
  sourceFilename: 'demo.md',
  outdated: false,
  nodes: [
    { _id: 'n0', type: 'h1', text: 'Demo Instruction', depth: 0 },
    { _id: 'n1', type: 'h2', text: '1. Part', depth: 0 },
    { _id: 'n2', type: 'item', text: 'First question', depth: 0, checked: true, checkedBy: { firstname: 'Jan', lastname: 'Tester' }, checkedAt: '2026-12-18T10:00:00Z' },
    { _id: 'n3', type: 'item', text: 'Second question', depth: 1, checked: false },
    { _id: 'n4', type: 'text', text: 'A note', depth: 0 }
  ]
}])

describe('Audit work instructions page', () => {
  let socket, state, dialogOk

  beforeEach(() => {
    vi.clearAllMocks()
    WorkInstructionService.getAuditWorkInstructions.mockResolvedValue({ data: { datas: sampleWis() } })
    WorkInstructionService.getAvailable.mockResolvedValue({ data: { datas: [{ _id: 'lib2', name: 'other', title: 'Other', itemCount: 3 }] } })
    ;['addToAudit', 'removeFromAudit', 'setItems', 'setAll'].forEach(fn => WorkInstructionService[fn].mockResolvedValue({ data: { datas: 'ok' } }))
    socket = { emit: vi.fn(), on: vi.fn(), off: vi.fn() }
    state = ref(0)
    dialogOk = null
    Dialog.create.mockImplementation(() => {
      const chain = { onOk: (cb) => { dialogOk = cb; return chain }, onCancel: () => chain }
      return chain
    })
  })

  const createWrapper = async () => {
    const wrapper = mount(WorkInstructionsPage, {
      global: {
        provide: { frontEndAuditState: state },
        components: { QCheckbox, QBtn, QSelect, QCard, QCardSection, QBadge, QSeparator, QIcon, QSpace },
        stubs: { breadcrumb: true, 'q-tooltip': true },
        mocks: {
          $t: (key) => key,
          $route: { params: { auditId: 'audit1' } },
          $socket: socket
        }
      }
    })
    await flushPromises()
    return wrapper
  }

  it('loads and renders the work instructions with their progress', async () => {
    const wrapper = await createWrapper()
    expect(WorkInstructionService.getAuditWorkInstructions).toHaveBeenCalledWith('audit1')
    expect(WorkInstructionService.getAvailable).toHaveBeenCalledWith('audit1')
    const text = wrapper.text()
    expect(text).toContain('Demo Instruction')
    expect(text).toContain('First question')
    expect(text).toContain('A note')
    expect(text).toContain('1 / 2')
    expect(socket.emit).toHaveBeenCalledWith('menu', { menu: 'workInstructions', room: 'audit1' })
  })

  it('shows markup in instruction texts as plain text', async () => {
    const wis = sampleWis()
    wis[0].nodes[2].text = '<img src=x onerror=alert(1)>'
    WorkInstructionService.getAuditWorkInstructions.mockResolvedValue({ data: { datas: wis } })
    const wrapper = await createWrapper()
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.text()).toContain('<img src=x onerror=alert(1)>')
  })

  it('checks a single item', async () => {
    const wrapper = await createWrapper()
    const node = wrapper.vm.workInstructions[0].nodes[3]
    await wrapper.vm.toggleItem(wrapper.vm.workInstructions[0], node, true)
    expect(WorkInstructionService.setItems).toHaveBeenCalledWith('audit1', 'wi1', ['n3'], true)
    expect(node.checked).toBe(true)
  })

  it('rolls back a check and notifies when saving fails', async () => {
    WorkInstructionService.setItems.mockRejectedValue({ response: { data: { datas: 'boom' } } })
    const wrapper = await createWrapper()
    const node = wrapper.vm.workInstructions[0].nodes[3]
    await wrapper.vm.toggleItem(wrapper.vm.workInstructions[0], node, true)
    await flushPromises()
    expect(node.checked).toBe(false)
    expect(Notify.create).toHaveBeenCalled()
  })

  it('checks all items in a chapter', async () => {
    const wrapper = await createWrapper()
    await wrapper.vm.setSection(wrapper.vm.workInstructions[0], 1, true)
    expect(WorkInstructionService.setItems).toHaveBeenCalledWith('audit1', 'wi1', ['n2', 'n3'], true)
  })

  it('checks all items of one instruction', async () => {
    const wrapper = await createWrapper()
    await wrapper.vm.setInstruction(wrapper.vm.workInstructions[0], true)
    expect(WorkInstructionService.setItems).toHaveBeenCalledWith('audit1', 'wi1', ['n2', 'n3'], true)
  })

  it('checks everything in the audit at once', async () => {
    const wrapper = await createWrapper()
    await wrapper.vm.setAllAudit(true)
    expect(WorkInstructionService.setAll).toHaveBeenCalledWith('audit1', true)
  })

  it('asks for confirmation before unchecking everything', async () => {
    const wrapper = await createWrapper()
    wrapper.vm.setAllAudit(false)
    expect(Dialog.create).toHaveBeenCalled()
    expect(WorkInstructionService.setAll).not.toHaveBeenCalled()
    await dialogOk()
    expect(WorkInstructionService.setAll).toHaveBeenCalledWith('audit1', false)
  })

  it('asks for confirmation before removing an instruction', async () => {
    const wrapper = await createWrapper()
    wrapper.vm.removeInstruction(wrapper.vm.workInstructions[0])
    expect(WorkInstructionService.removeFromAudit).not.toHaveBeenCalled()
    await dialogOk()
    expect(WorkInstructionService.removeFromAudit).toHaveBeenCalledWith('audit1', 'wi1')
  })

  it('adds the selected library instruction', async () => {
    const wrapper = await createWrapper()
    wrapper.vm.selectedToAdd = 'lib2'
    await wrapper.vm.addSelected()
    expect(WorkInstructionService.addToAudit).toHaveBeenCalledWith('audit1', 'lib2')
  })

  it('re-fetches the list through the API when a colleague changes it', async () => {
    const wrapper = await createWrapper()
    const handler = socket.on.mock.calls.find(c => c[0] === 'work-instructions:updated')[1]
    const updated = sampleWis()
    updated[0].nodes[3].checked = true
    WorkInstructionService.getAuditWorkInstructions.mockResolvedValue({ data: { datas: updated } })
    handler()
    await flushPromises()
    expect(WorkInstructionService.getAuditWorkInstructions).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('2 / 2')
  })

  it('loads the instructions that can be added once the audit becomes editable', async () => {
    state.value = 1
    const wrapper = await createWrapper()
    expect(WorkInstructionService.getAvailable).not.toHaveBeenCalled()
    state.value = 0
    await flushPromises()
    expect(WorkInstructionService.getAvailable).toHaveBeenCalledWith('audit1')
    expect(wrapper.vm.availableOptions).toHaveLength(1)
  })

  it('unregisters its socket handler on unmount', async () => {
    const wrapper = await createWrapper()
    const handler = socket.on.mock.calls.find(c => c[0] === 'work-instructions:updated')[1]
    wrapper.unmount()
    expect(socket.off).toHaveBeenCalledWith('work-instructions:updated', handler)
  })

  it('is read-only outside the edit state but still allows the PDF', async () => {
    state.value = 1
    const wrapper = await createWrapper()
    const boxes = wrapper.findAllComponents({ name: 'QCheckbox' })
    expect(boxes.length).toBe(2)
    boxes.forEach(b => expect(b.props('disable')).toBe(true))
    const pdfBtn = wrapper.find('[data-testid="wi-pdf-wi1"]')
    expect(pdfBtn.exists()).toBe(true)
    expect(pdfBtn.attributes('disabled')).toBeUndefined()
    expect(wrapper.find('[data-testid="wi-add"]').exists()).toBe(false)
  })

  it('shows a badge when a newer version is available', async () => {
    const wis = sampleWis()
    wis[0].outdated = true
    WorkInstructionService.getAuditWorkInstructions.mockResolvedValue({ data: { datas: wis } })
    const wrapper = await createWrapper()
    expect(wrapper.text()).toContain('newerVersionAvailable')
  })

  it('downloads the PDF with the file name from the server', async () => {
    WorkInstructionService.downloadPdf.mockResolvedValue({
      data: new Uint8Array([37, 80, 68, 70]),
      headers: { 'content-disposition': 'attachment; filename="work-instruction-demo-2026-12-18.pdf"' }
    })
    window.URL.createObjectURL = vi.fn(() => 'blob:x')
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const wrapper = await createWrapper()
    await wrapper.vm.downloadPdf(wrapper.vm.workInstructions[0])
    expect(WorkInstructionService.downloadPdf).toHaveBeenCalledWith('audit1', 'wi1')
    expect(click).toHaveBeenCalled()
    click.mockRestore()
  })
})
