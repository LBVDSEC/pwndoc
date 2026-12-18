// CUSTOM ADDITION
import { api } from 'boot/axios'

export default {
  // Library (Custom Data → Work instructions)
  getLibrary: function() {
    return api.get('work-instructions')
  },
  getLibraryItem: function(id) {
    return api.get(`work-instructions/${id}`)
  },
  createLibraryItem: function(data) {
    return api.post('work-instructions', data)
  },
  updateLibraryItem: function(id, data) {
    return api.put(`work-instructions/${id}`, data)
  },
  deleteLibraryItem: function(id) {
    return api.delete(`work-instructions/${id}`)
  },

  // Checklist of an audit
  getAuditWorkInstructions: function(auditId) {
    return api.get(`audits/${auditId}/work-instructions`)
  },
  getAvailable: function(auditId) {
    return api.get(`audits/${auditId}/work-instructions/available`)
  },
  addToAudit: function(auditId, workInstructionId) {
    return api.post(`audits/${auditId}/work-instructions`, { workInstructionId })
  },
  removeFromAudit: function(auditId, wiId) {
    return api.delete(`audits/${auditId}/work-instructions/${wiId}`)
  },
  setItems: function(auditId, wiId, nodeIds, checked) {
    return api.put(`audits/${auditId}/work-instructions/${wiId}/items`, { nodeIds, checked })
  },
  setAll: function(auditId, checked) {
    return api.put(`audits/${auditId}/work-instructions/items`, { checked })
  },
  downloadPdf: function(auditId, wiId) {
    return api.get(`audits/${auditId}/work-instructions/${wiId}/pdf`, { responseType: 'blob' })
  }
}
