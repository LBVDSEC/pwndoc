// CUSTOM ADDITION
// Library of work instructions (Markdown checklists) managed in Custom Data.
var mongoose = require('mongoose');
var Schema = mongoose.Schema;
const { parseWorkInstruction } = require('../lib/custom/work-instruction-parser');

const MAX_MARKDOWN_BYTES = 512 * 1024

var WorkInstructionSchema = new Schema({
    name:           {type: String, required: true, unique: true},
    sourceFilename: String,
    title:          String,
    markdown:       {type: String, required: true},
    itemCount:      Number,
    createdBy:      {type: Schema.Types.ObjectId, ref: 'User'},
    updatedBy:      {type: Schema.Types.ObjectId, ref: 'User'}
}, {timestamps: true});

function notFound() {
    return {fn: 'NotFound', message: 'Work instruction not found'}
}

function nameFromFilename(filename) {
    return String(filename || '').replace(/\.md$/i, '').trim()
}

// Validates Markdown and returns the derived fields
function analyse(markdown, fallbackTitle) {
    if (typeof markdown !== 'string')
        throw {fn: 'BadParameters', message: 'Missing required parameter: markdown'}
    if (Buffer.byteLength(markdown, 'utf8') > MAX_MARKDOWN_BYTES)
        throw {fn: 'BadParameters', message: 'Work instruction is larger than 512 KB'}
    const parsed = parseWorkInstruction(markdown, fallbackTitle)
    return {title: parsed.title, itemCount: parsed.itemCount, nodes: parsed.nodes}
}

function mapDuplicate(err) {
    if (err && err.code === 11000)
        return {fn: 'BadParameters', message: 'A work instruction with this name already exists'}
    return err
}

WorkInstructionSchema.statics.getAll = async () => {
    return WorkInstruction.find().select('-markdown').sort({name: 1}).lean()
}

WorkInstructionSchema.statics.getById = async (id) => {
    if (!mongoose.isValidObjectId(id)) throw notFound()
    const row = await WorkInstruction.findById(id).lean()
    if (!row) throw notFound()
    return row
}

function assertOptionalString(value, field) {
    if (value !== undefined && value !== null && typeof value !== 'string')
        throw {fn: 'BadParameters', message: `${field} must be a string`}
}

WorkInstructionSchema.statics.create = async (data, userId) => {
    assertOptionalString(data.name, 'name')
    assertOptionalString(data.sourceFilename, 'sourceFilename')
    const name = (data.name && String(data.name).trim()) || nameFromFilename(data.sourceFilename)
    if (!name) throw {fn: 'BadParameters', message: 'Missing required parameter: name or sourceFilename'}
    const derived = analyse(data.markdown, name)
    try {
        const row = await new WorkInstruction({
            name,
            sourceFilename: data.sourceFilename,
            title: derived.title,
            markdown: data.markdown,
            itemCount: derived.itemCount,
            createdBy: userId,
            updatedBy: userId
        }).save()
        return {_id: row._id, name: row.name, title: row.title, itemCount: row.itemCount}
    }
    catch (err) { throw mapDuplicate(err) }
}

WorkInstructionSchema.statics.update = async (id, data, userId) => {
    if (!mongoose.isValidObjectId(id)) throw notFound()
    assertOptionalString(data.name, 'name')
    assertOptionalString(data.sourceFilename, 'sourceFilename')
    const row = await WorkInstruction.findById(id)
    if (!row) throw notFound()
    if (data.name !== undefined) {
        const name = String(data.name).trim()
        if (!name) throw {fn: 'BadParameters', message: 'Name cannot be empty'}
        row.name = name
    }
    if (data.sourceFilename !== undefined) row.sourceFilename = data.sourceFilename
    if (data.markdown !== undefined) {
        const derived = analyse(data.markdown, row.name)
        row.markdown = data.markdown
        row.title = derived.title
        row.itemCount = derived.itemCount
    }
    row.updatedBy = userId
    try {
        await row.save()
        return 'Work instruction updated successfully'
    }
    catch (err) { throw mapDuplicate(err) }
}

WorkInstructionSchema.statics.delete = async (id) => {
    if (!mongoose.isValidObjectId(id)) throw notFound()
    const row = await WorkInstruction.findByIdAndDelete(id)
    if (!row) throw notFound()
    return 'Work instruction deleted successfully'
}

var WorkInstruction = mongoose.model('WorkInstruction', WorkInstructionSchema);
WorkInstruction.analyse = analyse
module.exports = WorkInstruction;
