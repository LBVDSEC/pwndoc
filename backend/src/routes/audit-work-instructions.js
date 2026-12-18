// CUSTOM ADDITION
// Work instruction checklists inside an audit
module.exports = function(app, io) {

    var Response = require('../lib/httpResponse.js');
    var acl = require('../lib/auth').acl;
    var User = require('mongoose').model('User');
    const wi = require('../lib/custom/audit-work-instructions');
    const { buildWorkInstructionPdf, formatDutchDate, pdfFilename } = require('../lib/custom/work-instruction-pdf');

    function ctxOf(req) {
        return {
            userId: req.decodedToken.id,
            readAll: acl.isAllowed(req.decodedToken.roles, 'audits:read-all'),
            updateAll: acl.isAllowed(req.decodedToken.roles, 'audits:update-all')
        }
    }

    // Tell everyone in the audit room; failures here must not fail the request
    async function broadcast(auditId) {
        try {
            const workInstructions = await wi.list(auditId, {readAll: true})
            io.to(auditId).emit('work-instructions:updated', {workInstructions})
            io.to(auditId).emit('updateAudit')
        }
        catch (err) {
            console.log('work-instructions broadcast failed', err && err.message)
        }
    }

    function respondWrite(req, res, promise, created = false) {
        promise
        .then(msg => {
            created ? Response.Created(res, msg) : Response.Ok(res, msg)
            broadcast(req.params.auditId)
        })
        .catch(err => Response.Internal(res, err))
    }

    app.get("/api/audits/:auditId/work-instructions", acl.hasPermission('audits:read'), function(req, res) {
        wi.list(req.params.auditId, ctxOf(req))
        .then(rows => Response.Ok(res, rows))
        .catch(err => Response.Internal(res, err))
    });

    app.get("/api/audits/:auditId/work-instructions/available", acl.hasPermission('audits:read'), function(req, res) {
        wi.available(req.params.auditId, ctxOf(req))
        .then(rows => Response.Ok(res, rows))
        .catch(err => Response.Internal(res, err))
    });

    app.post("/api/audits/:auditId/work-instructions", acl.hasPermission('audits:update'), function(req, res) {
        respondWrite(req, res, wi.add(req.params.auditId, (req.body || {}).workInstructionId, ctxOf(req)), true)
    });

    app.put("/api/audits/:auditId/work-instructions/items", acl.hasPermission('audits:update'), function(req, res) {
        respondWrite(req, res, wi.setAll(req.params.auditId, (req.body || {}).checked, ctxOf(req)))
    });

    app.put("/api/audits/:auditId/work-instructions/:wiId/items", acl.hasPermission('audits:update'), function(req, res) {
        const {nodeIds, checked} = req.body || {}
        respondWrite(req, res, wi.setItems(req.params.auditId, req.params.wiId, nodeIds, checked, ctxOf(req)))
    });

    app.delete("/api/audits/:auditId/work-instructions/:wiId", acl.hasPermission('audits:update'), function(req, res) {
        respondWrite(req, res, wi.remove(req.params.auditId, req.params.wiId, ctxOf(req)))
    });

    app.get("/api/audits/:auditId/work-instructions/:wiId/pdf", acl.hasPermission('audits:read'), async function(req, res) {
        try {
            const data = await wi.getForPdf(req.params.auditId, req.params.wiId, ctxOf(req))
            const user = await User.findById(req.decodedToken.id).select('firstname lastname').lean()
            const now = new Date()
            const pdf = buildWorkInstructionPdf({
                title: data.wi.title,
                sourceFilename: data.wi.sourceFilename,
                auditName: data.auditName,
                companyName: data.companyName,
                dateText: formatDutchDate(now),
                userName: user ? `${user.firstname} ${user.lastname}` : '',
                nodes: data.wi.nodes
            })
            res.set('Content-Type', 'application/pdf')
            Response.SendFile(res, pdfFilename(data.wi.name, now), pdf)
        }
        catch (err) {
            Response.Internal(res, err)
        }
    });
}
