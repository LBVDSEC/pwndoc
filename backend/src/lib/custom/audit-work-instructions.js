// CUSTOM ADDITION
// Work instruction checklists stored on the audit (audit.workInstructions).
// ctx = {userId, readAll, updateAll}
const mongoose = require('mongoose')
const { parseWorkInstruction } = require('./work-instruction-parser')

const Audit = () => mongoose.model('Audit')
const WorkInstruction = () => mongoose.model('WorkInstruction')
const Settings = () => mongoose.model('Settings')

const notFound = (message = 'Audit not found or Insufficient Privileges') => ({fn: 'NotFound', message})
const badParameters = (message) => ({fn: 'BadParameters', message})

function readFilter(auditId, ctx) {
    if (!mongoose.isValidObjectId(auditId)) throw notFound()
    const filter = {_id: auditId}
    if (!ctx.readAll) filter.$or = [{creator: ctx.userId}, {collaborators: ctx.userId}, {reviewers: ctx.userId}]
    return filter
}

function writeFilter(auditId, ctx) {
    if (!mongoose.isValidObjectId(auditId)) throw notFound()
    const filter = {_id: auditId}
    if (!ctx.updateAll) filter.$or = [{creator: ctx.userId}, {collaborators: ctx.userId}]
    return filter
}

function assertId(id, what) {
    if (!mongoose.isValidObjectId(id)) throw notFound(`${what} not found`)
}

// Throws NotFound when the user cannot write, Forbidden when the audit is locked by the review workflow
async function assertEditable(auditId, ctx) {
    const audit = await Audit().findOne(writeFilter(auditId, ctx)).select('state type').lean()
    if (!audit) throw notFound()
    const settings = await Settings().getAll()
    if (settings.reviews && settings.reviews.enabled && audit.state !== 'EDIT')
        throw {fn: 'Forbidden', message: 'The audit is not in the EDIT state and therefore cannot be edited.'}
    return audit
}

async function list(auditId, ctx) {
    const audit = await Audit().findOne(readFilter(auditId, ctx))
        .select('workInstructions')
        .populate('workInstructions.nodes.checkedBy', 'firstname lastname')
        .lean()
    if (!audit) throw notFound()
    const wis = audit.workInstructions || []
    const refs = wis.map(w => w.workInstruction).filter(Boolean)
    const libs = await WorkInstruction().find({_id: {$in: refs}}).select('updatedAt').lean()
    const updatedAt = new Map(libs.map(l => [String(l._id), l.updatedAt]))
    return wis.map(w => {
        const libUpdated = w.workInstruction && updatedAt.get(String(w.workInstruction))
        const outdated = !!(libUpdated && w.sourceUpdatedAt && new Date(libUpdated) > new Date(w.sourceUpdatedAt))
        return {...w, outdated}
    })
}

async function available(auditId, ctx) {
    const audit = await Audit().findOne(readFilter(auditId, ctx)).select('workInstructions.workInstruction').lean()
    if (!audit) throw notFound()
    const used = (audit.workInstructions || []).map(w => w.workInstruction).filter(Boolean)
    return WorkInstruction().find({_id: {$nin: used}}).select('name title itemCount').sort({name: 1}).lean()
}

async function add(auditId, workInstructionId, ctx) {
    if (!workInstructionId) throw badParameters('Missing required parameter: workInstructionId')
    assertId(workInstructionId, 'Work instruction')
    const audit = await assertEditable(auditId, ctx)
    if (audit.type === 'retest') throw badParameters('A retest has no work instructions')
    const lib = await WorkInstruction().findById(workInstructionId).lean()
    if (!lib) throw notFound('Work instruction not found')

    const parsed = parseWorkInstruction(lib.markdown, lib.name)
    const snapshot = {
        workInstruction: lib._id,
        name: lib.name,
        title: parsed.title,
        sourceFilename: lib.sourceFilename,
        sourceUpdatedAt: lib.updatedAt,
        addedBy: ctx.userId,
        addedAt: new Date(),
        nodes: parsed.nodes.map(n => n.type === 'item' ? {...n, checked: false} : n)
    }
    const result = await Audit().updateOne(
        {...writeFilter(auditId, ctx), 'workInstructions.workInstruction': {$ne: lib._id}},
        {$push: {workInstructions: snapshot}}
    )
    if (result.matchedCount === 0) throw badParameters('This work instruction has already been added to the audit')
    return 'Work instruction added successfully'
}

async function remove(auditId, wiId, ctx) {
    assertId(wiId, 'Work instruction')
    await assertEditable(auditId, ctx)
    const result = await Audit().updateOne(
        {...writeFilter(auditId, ctx), 'workInstructions._id': wiId},
        {$pull: {workInstructions: {_id: wiId}}}
    )
    if (result.matchedCount === 0) throw notFound('Work instruction not found')
    return 'Work instruction removed successfully'
}

function checkUpdate(checked, ctx) {
    return checked
        ? {checked: true, checkedBy: ctx.userId, checkedAt: new Date()}
        : {checked: false, checkedBy: null, checkedAt: null}
}

async function setItems(auditId, wiId, nodeIds, checked, ctx) {
    if (!Array.isArray(nodeIds) || nodeIds.length === 0) throw badParameters('nodeIds must be a non-empty array')
    if (typeof checked !== 'boolean') throw badParameters('checked must be a boolean')
    if (!nodeIds.every(id => mongoose.isValidObjectId(id))) throw badParameters('nodeIds contains an invalid id')
    assertId(wiId, 'Work instruction')
    await assertEditable(auditId, ctx)

    const values = checkUpdate(checked, ctx)
    const $set = {}
    Object.entries(values).forEach(([k, v]) => { $set[`workInstructions.$[wi].nodes.$[n].${k}`] = v })
    const ids = nodeIds.map(id => new mongoose.Types.ObjectId(id))
    const result = await Audit().updateOne(
        {...writeFilter(auditId, ctx), 'workInstructions._id': wiId},
        {$set},
        {arrayFilters: [{'wi._id': new mongoose.Types.ObjectId(wiId)}, {'n._id': {$in: ids}, 'n.type': 'item', 'n.checked': {$ne: checked}}]}
    )
    if (result.matchedCount === 0) throw notFound('Work instruction not found')
    return 'Work instruction updated successfully'
}

async function setAll(auditId, checked, ctx) {
    if (typeof checked !== 'boolean') throw badParameters('checked must be a boolean')
    await assertEditable(auditId, ctx)
    const values = checkUpdate(checked, ctx)
    const $set = {}
    Object.entries(values).forEach(([k, v]) => { $set[`workInstructions.$[].nodes.$[n].${k}`] = v })
    // assertEditable already checked access; audits without instructions (or from before
    // this feature, without the field at all) simply match nothing
    await Audit().updateOne(
        {...writeFilter(auditId, ctx), 'workInstructions.0': {$exists: true}},
        {$set},
        {arrayFilters: [{'n.type': 'item', 'n.checked': {$ne: checked}}]}
    )
    return 'Work instructions updated successfully'
}

async function getForPdf(auditId, wiId, ctx) {
    assertId(wiId, 'Work instruction')
    const audit = await Audit().findOne(readFilter(auditId, ctx))
        .select('name company creator collaborators workInstructions')
        .populate('company', 'name')
        .populate('creator', 'firstname lastname')
        .populate('collaborators', 'firstname lastname')
        .lean()
    if (!audit) throw notFound()
    const wi = (audit.workInstructions || []).find(w => String(w._id) === String(wiId))
    if (!wi) throw notFound('Work instruction not found')
    // Creator first, then collaborators; deleted users drop out, duplicates are skipped
    const performers = []
    ;[audit.creator, ...(audit.collaborators || [])].forEach(u => {
        const name = u && u.firstname !== undefined ? `${u.firstname || ''} ${u.lastname || ''}`.trim() : ''
        if (name && !performers.includes(name)) performers.push(name)
    })
    return {wi, auditName: audit.name, companyName: audit.company ? audit.company.name : '', performers}
}

module.exports = { list, available, add, remove, setItems, setAll, getForPdf }
