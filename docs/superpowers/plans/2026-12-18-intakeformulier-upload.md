# Intakeformulier-upload (fase 1: Word) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In "Create Audit" een ingevuld LBVD-intakeformulier (.docx) uploaden; de nieuwe audit wordt daaruit gevuld en 2.1/2.2/2.3 komen letterlijk als tabel in het rapport.

**Architecture:** Een backend-parser (`intake-parser.js`) zet de docx om in een neutraal voorstel-object (velden + tabellen als HTML + checkbox-antwoorden). Een apply-module (`intake-apply.js`) koppelt/maakt bedrijf, contactpersoon en gebruikers en schrijft het voorstel in een bestaande audit. Twee routes: parse (vóór aanmaken, alleen lezen) en apply (na aanmaken). html2ooxml leert colspan/rowspan zodat de tabellen in het rapport kloppen. De frontend stuurt het bestand als base64 (zelfde patroon als template-upload).

**Tech Stack:** Node/Express, Mongoose, pizzip + htmlparser2/domutils (bestaande dependencies), docx (html2ooxml), Vue 3/Quasar, Jest, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-18-intakeformulier-upload-design.md`

## Global Constraints

- Alleen .docx; maximaal 10 MB (gedecodeerd); bestand wordt nooit naar schijf of database geschreven.
- Geen echte intakeformulieren of klantgegevens in de repo (ook niet in tests, fixtures, commits of PR-teksten); tests bouwen een nepformulier in code.
- Fork-conventie: nieuwe code in `backend/src/lib/custom/` en wijzigingen in bestaande bestanden tussen `// BEGIN CUSTOM ADDITION` / `// END CUSTOM ADDITION` (Vue-templates: `<!-- CUSTOM ADDITION -->`).
- Parse-route vereist `audits:create`, apply-route `audits:update`; apply alleen voor audits van type `default` in state `EDIT`.
- Custom-field labels exact: `Projectnummer`, `Waar` (opties `Kantoor`, `Op locatie`), `Doelobjecten`, nieuw: `Reikwijdte en uitvoeringsvariant`, `Projectinformatie`; sectie-veld `ondzv` met `Onderzoeksvraag 1`..`Onderzoeksvraag 4`.
- Niet vullen: Test intern, Test extern, Privileged, Intrusief, Uitvoeringsvarianten (alleen melden met formulier-antwoord).
- Aankruisvakjes in HTML: `☒` (aangevinkt) en `☐` (niet aangevinkt).
- Placeholders overslaan: tekst die (na trim) leeg is, `-`, of een `<...>`-placeholder bevat (`<Naam>`, `<Datum>`, `&lt;Datum&gt;`), of exact `Organisatie`, `Persoon`, `Organization`, `Person`, of een projectnummer met `XXXX`.

## Review Focus

1. Leeg/onaangeroerd sjabloon geüpload → geen nepwaarden ("Organisatie", "26.XXXX", `<Datum>`) in de audit; alleen meldingen. (Task 2, test `skipsPlaceholders`.)
2. Willekeurige of kapotte .docx, of > 10 MB → nette 400 "Dit lijkt geen LBVD-intakeformulier" / "Bestand te groot" vóór er een audit bestaat. (Task 4, tests `rejectsNonIntake`, `rejectsTooLarge`.)
3. Aanmaker staat zelf als pentester of projectleider in het formulier → overslaan in plaats van de regel "reviewer mag geen creator/collaborator zijn" te breken. (Task 3, test `skipsCreatorInUsers`.)
4. Bedrijf bestaat al met andere hoofdletters/spaties ("klant  bv" vs "Klant BV") → koppelen, geen duplicaat. (Task 3, test `matchesCompanyCaseAndSpaces`.)
5. Apply faalt deels (bv. nieuw custom field nog niet aangemaakt) → audit blijft bestaan, overige velden wél gevuld, melding noemt het ontbrekende veld; gebruiker komt in de audit terecht. (Task 3, test `missingCustomFieldWarns`; Task 5, test `navigatesEvenWhenApplyFails`.)

---

### Task 1: html2ooxml – colspan/rowspan in tabellen

**Files:**
- Modify: `backend/src/lib/html2ooxml.js` (td/th-opening rond r.172-180, td/th-sluiting rond r.281-295, table-sluiting rond r.296-330)
- Test: `backend/tests/lib.test.js` (describe `html2ooxml tests`)

**Interfaces:**
- Produces: HTML `<td colspan="N" rowspan="M" colwidth="a,b">` wordt een Word-cel met `w:gridSpan N` en verticale samenvoeging over M rijen. Tabellen zonder deze attributen leveren byte-identieke uitvoer als nu.

- [ ] **Step 1: Write the failing tests** in `lib.test.js`:
  - `Table with colspan` – input `<table><tr><th>A</th><th>B</th><th>C</th></tr><tr><td colspan="2">x</td><td>y</td></tr></table>`; expect ooxml bevat `<w:gridSpan w:val="2"/>` precies één keer en de tweede rij heeft 2 `<w:tc>`.
  - `Table with rowspan` – `<table><tr><td rowspan="2">a</td><td>b</td></tr><tr><td>c</td></tr></table>`; expect `<w:vMerge w:val="restart"/>` één keer en `<w:vMerge/>` (continue) één keer.
  - `Table without spans unchanged` – bestaande tabeltest(s) blijven slagen ongewijzigd.
- [ ] **Step 2: Run** `./pwndoc-cli test --backend` (op acc in `~/pwndoc-test`, zie projectgeheugen) – nieuwe tests FAIL.
- [ ] **Step 3: Implement** in html2ooxml: bewaar `colspan`/`rowspan` uit `tmpAttribs` in het cel-object; breedte = som van `colwidth` (komma-gescheiden) of `250 × colspan`; geef `columnSpan` door aan `docx.TableCell` en `rowSpan` (de docx-bibliotheek schrijft vMerge en de vervolgcellen zelf). Binnen CUSTOM-markers.
- [ ] **Step 4: Run tests** – PASS, volledige backend-suite groen.
- [ ] **Step 5: Commit** `feat(html2ooxml): support colspan and rowspan in tables`

### Task 2: Intake-parser (docx → voorstel)

**Files:**
- Create: `backend/src/lib/custom/intake-parser.js`
- Create: `backend/tests/intake-parser.test.js` (+ registreer in `backend/tests/index.test.js` met CUSTOM-marker)
- Create: `backend/tests/helpers/fake-intake.js` – bouwt een nep-docx (pizzip) met dezelfde structuur als het echte formulier

**Interfaces:**
- Produces: `parseIntake(buffer: Buffer) -> Proposal`, gooit `{fn:'BadParameters', message}` bij geen/kapotte docx of als koppen "Reikwijdte en uitvoeringsvariant"/"Execution variants and particulars" én "Doelobjecten"/"Targets" ontbreken.
- `Proposal` (alle velden optioneel behalve `warnings`, `formLocale`):
  ```js
  {
    formLocale: 'nl-NL'|'en-US',        // NL- of EN-koppen
    language: 'nl-NL'|'en-US',          // aangevinkte "Taal testrapportage"/"Language report"; niets aangevinkt → formLocale
    projectNumber: '0001'|null,         // deel na de laatste punt
    companyName: string|null, contactName: string|null, contactEmail: string|null,
    reviewerNames: string[],            // uit titelblok "Auteur(s)"/"Author(s)", rol-suffix " - ..." weg
    pentesterNames: string[],           // uit "Betrokken pentester(s) LBVD"/EN-equivalent, aanhef weg
    dateStart: 'YYYY-MM-DD'|null, dateEnd: 'YYYY-MM-DD'|null,
    waar: string[],                     // subset van ['Op locatie','Kantoor']
    answers: { transparency: string|null, credentials: string|null }, // gekozen optietekst, voor meldingen
    questions: string[],                // onderzoeksvragen (alleen regels die eindigen op '?', zonder "Subvraag")
    tables: { reikwijdte: html|null, projectinformatie: html|null, doelobjecten: html|null },
    warnings: string[]
  }
  ```
- `suggestedName(p: Proposal) -> string|null` = `${companyName} - ${projectNumber}` als beide bestaan.

- [ ] **Step 1: Write fake-intake helper** `buildFakeIntake({locale, checked, values}) -> Buffer`: titelblok-tabel (Auteur(s), Review door, Projectnummer, Opdrachtgever (organisatie/contactpersoon)); kop `Kop2` per sectie; Reikwijdte-tabel met rijen Taal (w14-checkboxes + `w:sym` F0FE/F0A8), Inloggegevens, Transparantie (w14 + tekst `¨`/`þ`), Waar, Dagen (4 cellen via gridSpan), één cel met `gridSpan="3"`; Projectinformatie-tabel met een `vMerge restart`+`continue`-paar en contact-e-mail; Doelobjecten-tabel met 2 gevulde en 3 lege rijen. Placeholdermodus (`values: 'template'`) vult `Organisatie`, `26.XXXX`, `<Datum>`.
- [ ] **Step 2: Write failing tests** in `intake-parser.test.js`:
  - `parsesNlForm`: `language==='nl-NL'`, `projectNumber==='0001'`, `companyName==='Testklant'`, `contactName==='K. Test'`, `dateStart==='2026-11-30'`, `dateEnd==='2026-12-02'`, `waar` deep-equal `['Kantoor']` (bij "Extern bij LBVD"), `answers.transparency` bevat `white-box`, `questions.length===2`.
  - `parsesEnForm`: zelfde met EN-koppen/labels, `formLocale==='en-US'`.
  - `tablesAsHtml`: `tables.reikwijdte` bevat `<table`, `colspan="3"`, `☒` voor aangevinkte en `☐` voor niet-aangevinkte optie, geen losse `¨`, `þ`, U+F0A8 of U+F0FE; `tables.projectinformatie` bevat `rowspan="2"`; `tables.doelobjecten` heeft exact 3 `<tr>` (kop + 2).
  - `skipsPlaceholders`: placeholder-formulier → `companyName===null`, `projectNumber===null`, `dateStart===null`, en `warnings.length>0`.
  - `rejectsNonIntake`: willekeurige docx (alleen een alinea) → throws `BadParameters`.
  - `languageFallsBackToFormLocale`: geen taal aangevinkt in EN-formulier → `language==='en-US'`.
  - `bothSidesWaar`: "Zowel intern ... als extern" → `waar` bevat beide.
- [ ] **Step 3: Run** – FAIL (module ontbreekt).
- [ ] **Step 4: Implement** `parseIntake`: lees `word/document.xml` met pizzip (try/catch → BadParameters), loop top-level body-blokken in volgorde, onthoud laatste `Kop2`/`Heading2`-titel, koppel de eerste tabel erna aan die sectie; titelblok = eerste tabel met rij "Projectnummer"/"Project number". Checkbox-status uit `w14:checked`; glyph-tekst direct na een checkbox-sdt negeren. Datums: NL/EN maandnamen → ISO. Tabel → HTML: eerste rij `<th>`, `colspan` uit `w:gridSpan`, `rowspan` door `vMerge restart` + aantal `vMerge`-vervolgcellen in dezelfde gridkolom, `colwidth` uit `w:tblGrid` (som per span), alinea's als `<p>`, `<strong>`/`<em>` uit `w:b`/`w:i`, HTML-escapen. Lege doelobjectrijen weglaten.
- [ ] **Step 5: Run** – PASS.
- [ ] **Step 6: Commit** `feat(intake): parse LBVD intake form docx into a proposal`

### Task 3: Intake-apply (voorstel → audit)

**Files:**
- Create: `backend/src/lib/custom/intake-apply.js`
- Create: `backend/tests/intake-apply.test.js` (+ registreren in index.test.js)

**Interfaces:**
- Consumes: `Proposal` uit Task 2.
- Produces: `applyIntake(auditId: string, userId: string, proposal: Proposal) -> Promise<{ warnings: string[], created: { company?: string, client?: string } }>`.
  - Bedrijf: match `Company` op genormaliseerde naam (lowercase, witruimte samengevoegd, trim); anders `Company.create({name})`, `created.company = name`.
  - Contactpersoon: match `Client` op `contactEmail` (exact, lowercase), anders op achternaam + eerste letter voornaam binnen het bedrijf; anders aanmaken met `{email, firstname, lastname, company}` – zonder e-mail niet aanmaken (Client.email is verplicht) → melding.
  - Gebruikers: `User` enabled, achternaam gelijk (hoofdletterongevoelig) en voornaam begint met de initiaal; precies één match vereist. Creator nooit als reviewer of collaborator; niemand in beide (reviewer wint niet: bij dubbel → alleen collaborator, melding).
  - Custom fields: zet `text` op de audit-entry waarvan het CustomField-label exact overeenkomt (`Projectnummer`, `Waar`, `Doelobjecten`, `Reikwijdte en uitvoeringsvariant`, `Projectinformatie`); ontbreekt het veld → melding "Veld <label> bestaat niet in PwnDoc".
  - Sectie `ondzv`: `Onderzoeksvraag i` = `questions[i-1]` voor i=1..4; meer vragen → melding.
  - `date_start`, `date_end`, `company`, `client`, `collaborators`, `reviewers` direct op het audit-document; één `save()`.
  - Altijd meldingen toevoegen: transparantie en inloggegevens uit `answers` ("Vul Test intern/extern zelf in (formulier: white-box)", "Vul Privileged zelf in (formulier: ja, privileged)") en niet-gevonden gebruikers.
  - Weigert (BadParameters) als audit niet `type==='default'` of niet `state==='EDIT'`.

- [ ] **Step 1: Write failing tests** (met de bestaande test-DB-setup):
  - `fillsAuditFromProposal`: maak audittype + audit; apply proposal → audit heeft company-naam `Testklant`, CF `Projectnummer` = `0001`, CF `Waar` = `['Kantoor']`, ondzv `Onderzoeksvraag 1` gevuld, `date_start`.
  - `matchesCompanyCaseAndSpaces`: bestaand bedrijf `Testklant  BV`, proposal `testklant bv` → geen nieuw bedrijf, `created.company` undefined.
  - `createsCompanyAndClient`: onbekend bedrijf + contact met e-mail → beide aangemaakt, `created` gevuld.
  - `clientWithoutEmailWarns`: onbekende contactpersoon zonder e-mail → `audit.client` leeg, melding bevat contactnaam.
  - `skipsCreatorInUsers`: creator staat in `reviewerNames` en `pentesterNames` → niet toegevoegd, geen fout.
  - `missingCustomFieldWarns`: zonder CF `Projectinformatie` → overige velden gevuld, melding noemt `Projectinformatie`.
  - `neverFillsTestFields`: CF's `Test intern`, `Test extern`, `Privileged` onveranderd; meldingen bevatten de formulier-antwoorden.
- [ ] **Step 2: Run** – FAIL.
- [ ] **Step 3: Implement** volgens Interfaces.
- [ ] **Step 4: Run** – PASS.
- [ ] **Step 5: Commit** `feat(intake): apply intake proposal to an audit`

### Task 4: Routes

**Files:**
- Modify: `backend/src/routes/audit.js` (na `app.post("/api/audits", ...)`, CUSTOM-markers)
- Test: `backend/tests/audit.test.js` of nieuw `backend/tests/intake-routes.test.js` (bestaand supertest-patroon volgen)

**Interfaces:**
- Produces:
  - `POST /api/audits/intake/parse` (`audits:create`), body `{file: base64}` (met of zonder `data:`-prefix) → `200 {status:'ok', datas: {name, language, warnings, formLocale}}` (alleen wat het venster nodig heeft).
  - `POST /api/audits/:auditId/intake` (`audits:update`), body `{file: base64}` → parse opnieuw + `applyIntake(auditId, decodedToken.id, proposal)` → `200 {datas: {warnings, created}}`.
  - Beide: `400` bij ontbrekend/ongeldig bestand, `400 "Bestand te groot"` boven 10 MB, `400` uit parser door laten.
- [ ] **Step 1: Failing tests**: `parseReturnsName` (nep-docx → `datas.name==='Testklant - 0001'`, `language==='nl-NL'`), `rejectsNonIntake` (400), `rejectsTooLarge` (11 MB base64 → 400), `applyRequiresAuth` (zonder token 401), `applyFillsAudit` (na `POST /api/audits` → apply → GET general toont projectnummer).
- [ ] **Step 2: Run** – FAIL. **Step 3: Implement.** **Step 4: Run** – PASS (volledige backend-suite).
- [ ] **Step 5: Commit** `feat(intake): parse and apply routes`

### Task 5: Frontend – upload in Create Audit

**Files:**
- Modify: `frontend/src/pages/audits/list/index.vue` (dialoog r.199-260), `frontend/src/pages/audits/list/audits-list.js` (`createAudit`, `cleanCurrentAudit`, data)
- Modify: `frontend/src/services/audit.js` (twee methoden)
- Modify: `frontend/src/i18n/en-US/index.js` (+ andere locales met Engelse tekst als ze sleutels verplichten)
- Test: `frontend/tests/unit/tests/pages/audits-list.test.js`

**Interfaces:**
- Consumes: routes uit Task 4.
- Produces: `AuditService.parseIntake(file: string)` → `api.post('audits/intake/parse', {file})`; `AuditService.applyIntake(auditId, file)` → `api.post(\`audits/${auditId}/intake\`, {file})`.
- UI: `q-file` (accept `.docx`, label `$t('uploadIntakeForm')`) direct onder de radio's, alleen `v-if="currentAudit.type === 'default'"`. Na kiezen: base64 lezen, `parseIntake`, `currentAudit.name`/`language` vullen (gebruiker kan wijzigen), bestand bewaren in `intakeFile`; fout → negatieve Notify, `intakeFile` leeg. `createAudit`: na succesvolle create en als `intakeFile` → `applyIntake`; meldingen tonen als één Notify (type `warning`, `multiLine`, `timeout: 0`, sluitknop) met `created`-regels ("Nieuw bedrijf aangemaakt: X"); daarna altijd `router.push` naar de audit, ook als apply faalt (dan negatieve Notify). `cleanCurrentAudit` wist `intakeFile`.
- i18n-sleutels: `uploadIntakeForm` ("Upload intake form (.docx)"), `msg.intakeApplied`, `msg.intakeFailed`.

- [ ] **Step 1: Failing tests**: `showsIntakeUploadForDefaultOnly` (multi → niet zichtbaar), `fillsNameAndLanguageFromIntake` (gemockte `parseIntake` → velden gevuld), `appliesIntakeAfterCreate` (gemockte create + apply aangeroepen met audit-id), `navigatesEvenWhenApplyFails`.
- [ ] **Step 2: Run** `./pwndoc-cli test --frontend-unit` – FAIL. **Step 3: Implement.** **Step 4: Run** – PASS (volledige suite).
- [ ] **Step 5: Commit** `feat(intake): upload intake form in Create Audit dialog`

### Task 6: Templates, velden en acceptatie

Buiten de repo (templates staan alleen op de servers; kopieën in `/Users/pquesada/Claude/pwndoc-templates`).

- [ ] **Step 1:** Op acc twee custom fields aanmaken via de UI of mongo: `Reikwijdte en uitvoeringsvariant` en `Projectinformatie`, `fieldType: 'text'`, `display: 'general'`, na `Doelobjecten`.
- [ ] **Step 2:** In Pentest NL/EN en DigiD Pentest NL/EN de alinea's `TODO insert reikwijdte en uitvoeringsvariant` en `TODO insert projectinformatie` vervangen door hetzelfde patroon als Doelobjecten (`{#reikwijdteenuitvoeringsvariant}` / `{@text | convertHTML: ‘Normal-Linespacing’}` / `{/}`, resp. `projectinformatie`); XML valideren.
- [ ] **Step 3:** Branch op acc uitrollen (bundle, rebuild), templates installeren, met het echte ingevulde formulier (lokaal, niet in repo) een audit aanmaken; controleren: velden, meldingen, en gegenereerd rapport (2.1/2.2/2.3 tabellen, samengevoegde cellen, ☐/☒).
- [ ] **Step 4:** PR openen (zonder klantnamen), na akkoord gebruiker naar productie (custom fields + templates + `update-prod.sh`).
