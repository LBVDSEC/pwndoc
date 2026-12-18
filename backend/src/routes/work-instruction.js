// CUSTOM ADDITION
// Library management of work instructions (Custom Data → Work instructions)
module.exports = function(app) {

    var Response = require('../lib/httpResponse.js');
    var acl = require('../lib/auth').acl;
    var WorkInstruction = require('mongoose').model('WorkInstruction');

    app.get("/api/work-instructions", acl.hasPermission('work-instructions:read'), function(req, res) {
        WorkInstruction.getAll()
        .then(rows => Response.Ok(res, rows))
        .catch(err => Response.Internal(res, err))
    });

    app.get("/api/work-instructions/:id", acl.hasPermission('work-instructions:read'), function(req, res) {
        WorkInstruction.getById(req.params.id)
        .then(row => {
            const preview = WorkInstruction.analyse(row.markdown, row.name).nodes
            Response.Ok(res, {...row, preview})
        })
        .catch(err => Response.Internal(res, err))
    });

    app.post("/api/work-instructions", acl.hasPermission('work-instructions:create'), function(req, res) {
        const {name, sourceFilename, markdown} = req.body || {}
        WorkInstruction.create({name, sourceFilename, markdown}, req.decodedToken.id)
        .then(row => Response.Created(res, row))
        .catch(err => Response.Internal(res, err))
    });

    app.put("/api/work-instructions/:id", acl.hasPermission('work-instructions:update'), function(req, res) {
        const {name, sourceFilename, markdown} = req.body || {}
        WorkInstruction.update(req.params.id, {name, sourceFilename, markdown}, req.decodedToken.id)
        .then(msg => Response.Ok(res, msg))
        .catch(err => Response.Internal(res, err))
    });

    app.delete("/api/work-instructions/:id", acl.hasPermission('work-instructions:delete'), function(req, res) {
        WorkInstruction.delete(req.params.id)
        .then(msg => Response.Ok(res, msg))
        .catch(err => Response.Internal(res, err))
    });
}
