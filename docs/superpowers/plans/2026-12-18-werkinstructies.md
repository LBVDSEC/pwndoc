# Werkinstructies Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In elke (niet-hertest) audit werkinstructies uit een beheerde bibliotheek toevoegen, live en gezamenlijk afvinken, en per instructie een PDF genereren met datum en de naam van de ingelogde gebruiker.

**Architecture:** Een pure md-parser en een zelfgeschreven PDF-writer staan in `backend/src/lib/custom/`. De bibliotheek is een nieuw Mongoose-model met eigen routes. De afvinkstatus staat als snapshot in `audit.workInstructions` en wordt atomisch bijgewerkt met arrayFilters, met socket.io-broadcast naar de audit-room. De frontend krijgt een nieuwe auditpagina, een menu-item en een tab onder Data → Custom.

**Tech Stack:** Node/Express, Mongoose (MongoDB 4.2), Jest + supertest; Vue 3/Quasar, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-18-werkinstructies-design.md`

## Global Constraints

- Geen nieuwe dependencies; geen `npm install` lokaal.
- Wijzigingen in upstream-bestanden tussen `// BEGIN CUSTOM ADDITION` / `// END CUSTOM ADDITION` (Vue-template: `<!-- BEGIN CUSTOM ADDITION -->` / `<!-- END CUSTOM ADDITION -->`). Nieuwe bestanden krijgen bovenaan `// CUSTOM ADDITION`.
- Geen echte werkinstructies, klantnamen of interne hostnamen in de repo of tests. Fixtures zijn verzonnen ("Demo Instruction", "Acme").
- API-response via `backend/src/lib/httpResponse.js` (`Ok`, `Created`, `BadParameters`, `NotFound`, `Forbidden`, `Internal`, `SendFile`).
- Nooit Co-Authored-By of "Generated with Claude Code" in commits.
- Labels in de PDF in het Nederlands; datum `dd-mm-jjjj` in Europe/Amsterdam.
- Een hertest (`type === 'retest'`) heeft geen werkinstructies.
- De markdown mag maximaal 512 KB zijn.

## Testen (geldt voor elke "run"-stap)

Tests draaien alleen op de acc-VM. Voor elke run kopieer je de worktree naar een **eigen** testcheckout (`~/pwndoc-test-wi`), zodat je de testcheckout van de intake-sessie (`~/pwndoc-test`) niet raakt:

```bash
tar czf - --exclude node_modules --exclude .git . | ssh <acc-host> 'mkdir -p ~/pwndoc-test-wi && tar xzf - -C ~/pwndoc-test-wi'
ssh <acc-host> 'cd ~/pwndoc-test-wi && LT_JAVA_XMX=256m ./pwndoc-cli test --backend'      # of --frontend-unit
```

Controleer eerst (Task 0) of `pwndoc-cli test` vaste containernamen of een vast compose-projectnaam gebruikt. Als dat zo is, draai dan nooit tegelijk met de andere sessie, of zet `COMPOSE_PROJECT_NAME=pwndoc-wi`. Pure lib-tests (Task 1 en 2) mogen lokaal vooraf met `node` gesmoke-test worden; groen telt pas op acc.

Run één testbestand: Jest `-t '<describe-naam>'` werkt via `npm run test:api -- -t 'work-instruction-parser'`, als `pwndoc-cli` extra args doorgeeft. Kijk dat in Task 0 na. Anders draai je de hele backend-suite.

## Review Focus

1. **Bijzondere tekens** in instructies (`–`, `’`, `→`, emoji, `é`) → PDF toont WinAnsi-tekens correct en vervangt de rest; de PDF blijft geldig. *Test in Task 2.*
2. **Twee testers die tegelijk vinken** → beide vinkjes blijven staan (atomische arrayFilters, geen read-modify-save). *Test in Task 4: twee parallelle PUT's op verschillende items, daarna allebei checked.*
3. **Bibliotheekinstructie verwijderd of vervangen terwijl audits hem gebruiken** → de audit-snapshot blijft intact, PDF werkt nog, `outdated` blijft false na verwijderen. *Test in Task 4.*
4. **Ongeldige upload** (geen .md-inhoud, nul vinkjes, > 512 KB, dubbele naam) → nette 422/400 met een melding, geen 500. *Test in Task 3.*
5. **Zeer lange regels of URL's en veel items** (128+) → nette regelafbreking, meerdere pagina's, "Pagina n van N" klopt. *Test in Task 2.*

---

### Task 0: Testomgeving verkennen

**Files:** geen.

- [ ] **Step 1:** Lees `pwndoc-cli` (functie voor `test`) en de test-compose-file(s). Noteer of containernamen vast zijn en of extra Jest-args worden doorgegeven.
- [ ] **Step 2:** Run de baseline: `rsync` naar `~/pwndoc-test-wi`, daarna `./pwndoc-cli test --backend` en `--frontend-unit`. Verwacht: groen op `main`. Noteer het aantal tests.
- [ ] **Step 3:** Zet je bevindingen in de notes-map (`…/side-session-notes/local_de32bdb9-…/werkinstructies-testen.md`).

### Task 1: Markdown-parser

**Files:**
- Create: `backend/src/lib/custom/work-instruction-parser.js`
- Test: `backend/tests/work-instruction-parser.test.js`, registreren in `backend/tests/index.test.js` als `require('./work-instruction-parser.test')()  // CUSTOM ADDITION`

**Interfaces:**
- Produces: `parseWorkInstruction(markdown: string, fallbackTitle?: string) → { title: string, nodes: Array<{type:'h1'|'h2'|'h3'|'item'|'text', text:string, depth:number}>, itemCount: number }`; gooit `{fn:'BadParameters', message}` bij nul items of bij een niet-string. Ook export `inlineToText(s: string) → string`.

- [ ] **Step 1: Failing tests** (`describe('work-instruction-parser')`):
  - `'# Demo\n## 1. Part\n### Sub\n- [x] Q one\n- [ ] Q two'` → title `'Demo'`, nodes types `['h1','h2','h3','item','item']`, `itemCount 2`, en geen node heeft `checked`
  - een geneste regel `'    - [x] child'` → `depth 1`; `'\t- [ ] c'` → `depth 1`; 16 spaties → `depth 3` (begrensd)
  - `'#### Deep'` → `type 'h3'`
  - `'- plain'` en `'Losse tekst'` → `type 'text'`; lege regels en `'---'` → geen node
  - `inlineToText('[myaccount.microsoft.com?](http://myaccount.microsoft.com/)')` → `'myaccount.microsoft.com? (http://myaccount.microsoft.com/)'`; `inlineToText('[https://a.b/c](https://a.b/c)')` → `'https://a.b/c'`; `` inlineToText('`X-Frame-Options: SAMEORIGIN` **bold**') `` → `'X-Frame-Options: SAMEORIGIN bold'`; `inlineToText('<b>x</b>')` behoudt de letterlijke tekst `'<b>x</b>'` (geen HTML-interpretatie, wel escaping in de UI)
  - twee h1's → `title` is de eerste, en beide staan als h1 in de nodes
  - geen h1 → `title === fallbackTitle`
  - `'# Only title\ntext'` → throws met `fn 'BadParameters'`
  - `'*   [ ] star'` → item
- [ ] **Step 2:** Run → FAIL (module not found).
- [ ] **Step 3:** Implementeer, regel voor regel: `\r\n`-normalisatie en een regex per type. Een item is `/^(\s*)[-*+]\s+\[[ xX]\]\s+(.*)$/`; depth = `floor(indent/4)` met tab = 4, begrensd 0..3. Een heading is `/^(#{1,6})\s+(.*)$/`, niveau begrensd op 3.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(werkinstructies): markdown parser`.

### Task 2: PDF-writer

**Files:**
- Create: `backend/src/lib/custom/work-instruction-pdf.js`
- Test: `backend/tests/work-instruction-pdf.test.js` (registreren zoals in Task 1)

**Interfaces:**
- Consumes: de vorm van de nodes uit Task 1, plus `checked:boolean` op items.
- Produces: `buildWorkInstructionPdf({title, sourceFilename, auditName, companyName?, dateText, userName, nodes}) → Buffer`; `formatDutchDate(date: Date) → 'dd-mm-jjjj'` (Europe/Amsterdam); `toWinAnsi(s) → Buffer`-veilige string; `pdfFilename(name: string, date: Date) → 'werkinstructie-<slug>-<jjjj-mm-dd>.pdf'`.

- [ ] **Step 1: Failing tests** (`describe('work-instruction-pdf')`). Doorzoek de PDF als `buf.toString('latin1')`:
  - begint met `'%PDF-1.4'` en eindigt (getrimd) op `'%%EOF'`
  - elke xref-offset wijst naar `'<n> 0 obj'` (parse de xref-tabel en controleer `buf.indexOf` per object)
  - bevat `'(Datum: 18-12-2026)'`, `'(Uitgevoerd door: Jan Tester)'`, `'(Bedrijf: Acme)'` en `'(Afgevinkt: 1 van 2)'` bij 2 items waarvan 1 checked; zonder `companyName` geen `'Bedrijf:'`
  - escaping: de titel `'a (b) \\ c'` staat erin als `'a \\(b\\) \\\\ c'`
  - WinAnsi: `'–'` wordt byte `0x96`; `'é'` wordt `0xE9`; `'→'` wordt `'->'`; een emoji wordt `'?'`
  - 300 items → aantal `/Type /Page` (zonder `s`) > 1, en de laatste pagina bevat `'Pagina N van N'` met de juiste N
  - een item met een URL van 300 tekens zonder spaties → geen enkele tekstregel in de content breder dan de bruikbare breedte (controleer via de geëxporteerde helper `wrapText(text, fontSize, maxWidth) → string[]`, elke regel `measure(...) <= maxWidth`)
  - `formatDutchDate(new Date('2026-12-31T23:30:00Z'))` → `'01-01-2027'` (Amsterdam-tijd)
  - `pdfFilename('Demo Instruction (v2)', new Date('2026-12-18T10:00:00Z'))` → `'werkinstructie-demo-instruction-v2-2026-12-18.pdf'`
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementeer:
  - Objecten: catalog, pages, fonts F1 (Helvetica) en F2 (Helvetica-Bold) met `/Encoding /WinAnsiEncoding`, per pagina een page en een content-stream (ongecomprimeerd). A4 = 595×842 pt, marge 50.
  - Helvetica- en Helvetica-Bold-AFM-breedtes als arrays voor codes 32–255.
  - Layout: header op pagina 1. Body met regelhoogte = 1.35 × fontgrootte. Een vakje van 8 pt via `re S`; een vinkje als twee `l`-lijnen. Inspringing 14 pt per depth. Een heading die niet samen met minstens 1 volgende regel past, gaat naar de volgende pagina.
  - Voetteksten pas schrijven als het totale aantal pagina's bekend is (twee passes: eerst layout naar per-pagina-ops, daarna serialiseren).
- [ ] **Step 4:** Run → PASS. Smoke-test lokaal: `node -e` met een kleine testinstructie (zelf verzonnen) → schrijf naar de scratchpad en open in Preview. Controleer het visueel.
- [ ] **Step 5:** Commit `feat(werkinstructies): minimal PDF writer`.

### Task 3: Bibliotheek (model, routes, permissies)

**Files:**
- Create: `backend/src/models/work-instruction.js`, `backend/src/routes/work-instruction.js`
- Modify: `backend/src/app.js` (model require bij de andere models + `require('./routes/work-instruction')(app)`, CUSTOM ADDITION), `backend/src/lib/permissions-catalog.js` (nieuw blok, CUSTOM ADDITION)
- Test: `backend/tests/work-instruction.test.js`, met `(request, app)`; registreren in `index.test.js` **na** `audit-advanced.test` en vóór `images.test`, met de marker

**Interfaces:**
- Consumes: `parseWorkInstruction` (Task 1).
- Produces: model `WorkInstruction` met de velden uit de spec (`name` unique, `sourceFilename`, `title`, `markdown`, `itemCount`, `createdBy`, `updatedBy`, timestamps). Statics: `getAll()` (zonder markdown), `getById(id)`, `create(data, userId)`, `update(id, data, userId)`, `delete(id)`. Catalogblok `{key:'work-instructions', label:'Work Instructions', permissions:[read core:true; create/update/delete core:false]}`. Routes zoals in de spec-tabel; `GET /:id` levert `{...doc, preview: parse(markdown).nodes}`.

- [ ] **Step 1: Failing tests** (`describe('Work instruction library')`). Gebruik admin- en user-tokens zoals in `audit.test.js`; de user `'user'/'Password1'` bestaat al uit `user.test.js`.
  - admin POST `{sourceFilename:'demo.md', markdown:'# Demo\n## A\n- [ ] q1\n- [ ] q2'}` → 201; GET-lijst bevat `{name:'demo', title:'Demo', itemCount:2}` en **geen** `markdown`
  - POST met dezelfde naam → 422
  - POST zonder items → 422; markdown > 512 KB → 422; geen string → 422
  - PUT met nieuwe markdown → itemCount bijgewerkt, `updatedAt` hoger
  - user GET-lijst → 200; user POST → 403
  - GET `/:id` → bevat `markdown` en `preview` (array)
  - DELETE → 200, daarna GET `/:id` → 404
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementeer model, routes en registratie. Validatie: de parser-fout `BadParameters` → `Response.BadParameters`; de Mongo duplicate key (11000) → `BadParameters('Er bestaat al een werkinstructie met deze naam')`.
- [ ] **Step 4:** Run → PASS. De bestaande role- en permissie-tests blijven groen (het catalogblok kan tellingen veranderen: pas bestaande tests alleen aan als ze een exact aantal verwachten).
- [ ] **Step 5:** Commit `feat(werkinstructies): library model, routes and permissions`.

### Task 4: Werkinstructies in de audit (snapshot, afvinken, live)

**Files:**
- Modify: `backend/src/models/audit.js` (veld `workInstructions` in het schema, CUSTOM ADDITION)
- Create: `backend/src/lib/custom/audit-work-instructions.js`, `backend/src/routes/audit-work-instructions.js`
- Modify: `backend/src/app.js` (`require('./routes/audit-work-instructions')(app, io)`)
- Test: in `backend/tests/work-instruction.test.js`, `describe('Audit work instructions')`

**Interfaces:**
- Consumes: `WorkInstruction`, `parseWorkInstruction`.
- Produces, in `audit-work-instructions.js` (elke functie krijgt `{isAdmin, userId}` en gooit `{fn, message}`):
  - `list(auditId, ctx) → Array<wi>`, met `outdated:boolean` per wi en `nodes.checkedBy` gepopulated (`firstname lastname`)
  - `available(auditId, ctx) → Array<{_id,name,title,itemCount}>` (bibliotheek min al toegevoegd)
  - `add(auditId, workInstructionId, ctx)` → snapshot; weigert retest en dubbel
  - `remove(auditId, wiId, ctx)`
  - `setItems(auditId, wiId, nodeIds: string[], checked: boolean, ctx)`
  - `setAll(auditId, checked: boolean, ctx)`
  - `getForPdf(auditId, wiId, ctx) → {wi, auditName, companyName}`
  
  Toegang: lezen = creator, collaborator of reviewer (of isAdmin = `audits:read-all`); schrijven = creator of collaborator (of `audits:update-all`). Elke schrijvende route: reviews enabled && state !== 'EDIT' → `Forbidden`; na succes `io.to(auditId).emit('work-instructions:updated', {workInstructions: await list(...)})` en `io.to(auditId).emit('updateAudit')`.
- Routes: zoals in de spec. Let op de volgorde in Express: `PUT /work-instructions/items` moet vóór `/:wiId`-routes geregistreerd worden. `available` is `GET /work-instructions/available`.

- [ ] **Step 1: Failing tests.** Setup: admin maakt de bibliotheekinstructie "demo" (uit Task 3) en een tweede "demo2" aan, plus een audit van het type default (zoals in `audit.test.js`, `auditType:'Web'`, `language:'en'`).
  - `available` toont demo en demo2; na het toevoegen van demo alleen demo2
  - add → audit-GET `workInstructions[0]` heeft `name 'demo'`, 2 item-nodes, `checked false`
  - add demo opnieuw → 422
  - PUT items `{nodeIds:[item1], checked:true}` → item1 heeft `checked`, `checkedBy.firstname`, `checkedAt`; daarna `checked:false` → `checkedBy` en `checkedAt` leeg
  - **parallel:** `Promise.all` van twee PUT's (item1 en item2 aan) → allebei checked
  - PUT items met `nodeIds: []` of `checked:'yes'` → 422; een node-id van een h2 → wordt genegeerd (blijft zonder `checked`)
  - `PUT /work-instructions/items {checked:true}` → alle items van alle wi's zijn checked
  - de bibliotheekinstructie "demo" bijwerken → list geeft `outdated:true`, en de snapshot-nodes zijn ongewijzigd; daarna verwijderen → `outdated:false`, en de wi en de PDF werken nog
  - een user die geen lid is → GET 404 en PUT 404 (net als bij secties); een user met een eigen rol zonder `work-instructions:read` maar met audit-rechten → `available` geeft 200
  - een retest-audit (via `POST /api/audits/:id/retest` met een retest-audittype; volg `audit-advanced.test.js`) → add 422
  - reviews aanzetten via settings en de audit in REVIEW zetten (volg het patroon in `audit-advanced.test.js`) → PUT items 403. Zet de settings daarna terug.
  - remove → weg uit de list
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementeer. `setItems` als één `Audit.updateOne(filter-met-toegang, {$set:{'workInstructions.$[wi].nodes.$[n].checked':checked, ...checkedBy/At}}, {arrayFilters:[{'wi._id':wiId},{'n._id':{$in:ids},'n.type':'item'}]})`. Bij `checked:false` worden checkedBy en checkedAt op `null` gezet. Valideer de ids met `mongoose.isValidObjectId`. `matchedCount === 0` → NotFound.
- [ ] **Step 4:** Run → PASS; de hele backend-suite groen.
- [ ] **Step 5:** Commit `feat(werkinstructies): audit checklist with live updates`.

### Task 5: PDF-route

**Files:**
- Modify: `backend/src/routes/audit-work-instructions.js`
- Test: `backend/tests/work-instruction.test.js`

**Interfaces:**
- Consumes: `getForPdf` (Task 4), `buildWorkInstructionPdf`, `formatDutchDate`, `pdfFilename` (Task 2). De gebruikersnaam komt uit `User.findById(req.decodedToken.id)` → `firstname lastname`.

- [ ] **Step 1: Failing test:** geef de audit een company "Acme" (via `PUT /general`, volg de bestaande tests), vink 1 item aan, en haal de PDF op met `.buffer(true).parse(binaryParser)` → 200, `content-type` begint met `application/pdf`, `content-disposition` matcht `/attachment; filename="werkinstructie-demo-\d{4}-\d{2}-\d{2}\.pdf"/`, en de body (latin1) bevat `'(Uitgevoerd door: '` + de admin-voornaam en -achternaam, `'(Bedrijf: Acme)'` en `'(Afgevinkt: 1 van 2)'`. Een reviewer kan de PDF ook ophalen, ook buiten EDIT.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementeer `GET /api/audits/:auditId/work-instructions/:wiId/pdf` (`audits:read`): `res.set('Content-Type','application/pdf')` + `Response.SendFile`.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(werkinstructies): PDF download`.

### Task 6: Frontend: service, route, menu, auditpagina

**Files:**
- Create: `frontend/src/services/work-instruction.js`, `frontend/src/pages/audits/edit/work-instructions/index.vue`
- Modify: `frontend/src/router/routes.js` (child `work-instructions`, name `workInstructions`), `frontend/src/pages/audits/edit/index.vue` (menu-item na de sections-`v-for`, alleen als `audit.type !== 'retest'`, met side "x/y" uit `audit.workInstructions`), `frontend/src/i18n/en-US/index.js` (keys `workInstructions`, `workInstructionsAdd`, `checkAll`, `uncheckAll`, `checkSection`, `uncheckSection`, `generatePdf`, `newerVersionAvailable`, `newerVersionHint`, `noWorkInstructions`, `confirmRemoveWorkInstruction`, `confirmUncheckAll`)
- Test: `frontend/tests/unit/tests/services/work-instruction.test.js`, `frontend/tests/unit/tests/pages/audits-edit-work-instructions.test.js`

**Interfaces:**
- Produces, de service (`api` uit `boot/axios`): `getLibrary()`, `getLibraryItem(id)`, `createLibraryItem({name?,sourceFilename,markdown})`, `updateLibraryItem(id, data)`, `deleteLibraryItem(id)`, `getAuditWorkInstructions(auditId)`, `getAvailable(auditId)`, `addToAudit(auditId, workInstructionId)`, `removeFromAudit(auditId, wiId)`, `setItems(auditId, wiId, nodeIds, checked)`, `setAll(auditId, checked)`, `downloadPdf(auditId, wiId)` (`responseType:'blob'`).
- Exporteer uit de pagina een pure helper (in een eigen bestand `frontend/src/pages/audits/edit/work-instructions/sections.js`): `itemIdsUnder(nodes, headingIndex) → string[]`. Het bereik loopt tot de volgende heading van hetzelfde of een hoger niveau (h1 < h2 < h3), en alleen nodes van het type item tellen. Ook `countChecked(wis) → {checked, total}`.
- De pagina gebruikt `inject: ['frontEndAuditState']` en `Utils.AUDIT_VIEW_STATE`, zoals `sections.js`. Ze roept `$socket.emit('menu', {menu:'workInstructions', room: auditId})` aan, registreert de handler op `work-instructions:updated` en haalt hem bij `beforeUnmount` weg met `$socket.off(event, handler)`. Tekst wordt via interpolatie `{{ }}` getoond, nooit met `v-html`. De PDF-download volgt `generateReportDownload` in `index.vue` (blob → link, bestandsnaam uit `content-disposition`).

- [ ] **Step 1: Failing tests:**
  - service: elke functie roept de juiste methode en url aan (mock `boot/axios`, volg `services/audit.test.js`)
  - helper: `itemIdsUnder` op `[h1, h2a, item1, h3, item2(depth1), h2b, item3]` vanaf h2a → `[item1, item2]`; vanaf h1 → alle drie. `countChecked` telt over meerdere wi's.
  - pagina: rendert per wi de titel en "1 / 2"; een klik op de checkbox van item → `setItems(auditId, wiId, [id], true)`; de knop "hoofdstuk afvinken" → setItems met `itemIdsUnder`; de bovenste "Alles afvinken" → `setAll(auditId, true)`; "Alles uitvinken" opent eerst een `Dialog`; een socket-event `work-instructions:updated` met een nieuwe lijst → de gerenderde status verandert; met `frontEndAuditState = EDIT_READONLY` zijn de checkboxen disabled maar de PDF-knop niet; `outdated:true` → de tekst `newerVersionAvailable` is zichtbaar; een fout van setItems → de checkbox wordt teruggezet en `Notify.create` wordt aangeroepen.
- [ ] **Step 2:** Run `--frontend-unit` → FAIL.
- [ ] **Step 3:** Implementeer de service, de helper, de pagina, de route, het menu en i18n.
- [ ] **Step 4:** Run → PASS; de bestaande `audits-edit.test.js` blijft groen (pas mocks alleen aan als het menu-item een nieuwe service-import vereist; het menu gebruikt `audit.workInstructions`, dus geen nieuwe import).
- [ ] **Step 5:** Commit `feat(werkinstructies): audit page and menu`.

### Task 7: Frontend: beheer onder Data → Custom

**Files:**
- Create: `frontend/src/pages/data/custom/work-instructions.vue`
- Modify: `frontend/src/pages/data/custom/index.vue` (q-tab `work-instructions` + q-tab-panel met de component, zichtbaar als `userStore.isAllowed('work-instructions:read')`), i18n en-US (keys `uploadWorkInstructions`, `replace`, `preview`, `itemCount`, `lastModified`, `confirmDeleteWorkInstruction`)
- Test: `frontend/tests/unit/tests/pages/data-custom-work-instructions.test.js`

**Interfaces:**
- Consumes: de library-functies van de service (Task 6).

- [ ] **Step 1: Failing tests:** toont de tabel uit `getLibrary`; uploaden van een File `demo.md` met inhoud `'# D\n- [ ] q'` → `createLibraryItem({sourceFilename:'demo.md', markdown:'# D\n- [ ] q'})` en daarna een refresh; meerdere bestanden → één call per bestand, en een fout bij één bestand toont een notify zonder de rest te stoppen; "Vervangen" → `updateLibraryItem(id, {sourceFilename, markdown})`; "Verwijderen" → eerst een Dialog, daarna `deleteLibraryItem`; zonder `work-instructions:create` geen uploadknop; "Preview" → `getLibraryItem` en de dialoog toont de preview-nodes als tekst.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementeer, met `FileReader.readAsText` via een kleine helper `readFileAsText(file) → Promise<string>` (mockbaar).
- [ ] **Step 4:** Run → PASS; `data-custom.test.js` blijft groen.
- [ ] **Step 5:** Commit `feat(werkinstructies): manage work instructions in custom data`.

### Task 8: Volledige verificatie en acc

- [ ] **Step 1:** Draai de hele backend-suite en de frontend-unit-suite op `~/pwndoc-test-wi` → beide groen. Noteer de aantallen.
- [ ] **Step 2:** Code-review van de hele branch (`superpowers:requesting-code-review`); verwerk de bevindingen.
- [ ] **Step 3:** **Overleg met de gebruiker** hoe acc beide branches krijgt. Voorstel: een lokale tijdelijke branch `acc/intake+werkinstructies` = `feature/intake-upload` + merge van `feature/werkinstructies`. Bundle met basis `^424d2bee`, daarna op acc `git checkout --detach`, fetch uit de bundle, checkout van die branch en `docker compose -f docker-compose.yml -f docker-compose.prod.local.yml -f docker-compose.acc.local.yml up -d --build`.
- [ ] **Step 4:** Rooktest op acc via de browser: upload de zes werkinstructies uit `pwndoc-templates/` in Data → Custom, voeg er twee toe aan een **testaudit** (geen klantaudit), vink per item, per hoofdstuk en alles af, controleer de live-update in twee tabs, download de PDF en bekijk hem. Er komen geen klantgegevens in screenshots of notities.
- [ ] **Step 5:** Pas na toestemming van de gebruiker: push `feature/werkinstructies` en open een PR naar `LBVDSEC/pwndoc` (zonder attributieregels).
