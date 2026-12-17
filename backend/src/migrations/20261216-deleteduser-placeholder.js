// CUSTOM ADDITION: repair a 'deleteduser' placeholder created without password/roles/enabled,
// which made backup restore of the users collection fail schema validation.
exports.name = '20261216-deleteduser-placeholder'

exports.up = async function() {
    const mongoose = require('mongoose')
    const User = mongoose.model('User')
    const placeholder = await User.collection.findOne({username: 'deleteduser'})
    if (!placeholder) return

    const fields = User.deletedUserPlaceholder()
    await User.collection.updateOne(
        {_id: placeholder._id},
        {$set: {password: fields.password, roles: fields.roles, enabled: fields.enabled}}
    )
}
