// CUSTOM ADDITION: LBVD report filename convention
// <Base>-<Company>-<YY>.<Projectnummer>-v0.1.<ext>
// Each part is optional: missing data is left out instead of crashing generation.

var translate = require('../../translate')

var PROJECT_NUMBER_LABEL = 'Projectnummer'

function getProjectNumber(audit) {
    var fields = Array.isArray(audit.customFields) ? audit.customFields : []
    var field = fields.find(e => e && e.customField && e.customField.label === PROJECT_NUMBER_LABEL)
    if (!field || field.text === undefined || field.text === null) return ''
    return String(field.text).trim()
}

function getCompanyName(audit) {
    var company = audit.company
    if (!company) return ''
    return company.shortName || company.name || ''
}

function getShortYear(audit) {
    var date = new Date(audit.date_start)
    if (isNaN(date.getTime())) return ''
    return date.getFullYear().toString().slice(-2)
}

function buildReportFilename(audit, alt = false) {
    var key = alt ? 'auditAltBaseName' : 'auditBaseName'
    var base = translate.translate(key, audit.language)
    if (base === key) base = translate.translate(key) // unknown audit language: use the global locale
    if (base === key) base = translate.translate(key, 'en-US')
    var template = (alt ? audit.alttemplate : audit.template) || {}
    var ext = template.ext || 'docx'

    var yearAndProject = [getShortYear(audit), getProjectNumber(audit)].filter(Boolean).join('.')
    var name = [base, getCompanyName(audit), yearAndProject].filter(Boolean).join('-') + '-v0.1'

    return `${name.replace(/[\\\/:*?"<>|]/g, '')}.${ext}`
}

module.exports = { buildReportFilename }
