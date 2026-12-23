# Werkinstructies — ontwerp

Datum: 2026-12-18 · Branch: `feature/werkinstructies` (vanaf `main`)

## Waarom

LBVD moet voor het **CCV-keurmerk Pentesten** kunnen aantonen wat er per opdracht is getest. Daarvoor bestaan werkinstructies (checklists in Markdown). Nu worden die buiten PwnDoc bijgehouden. Doel: per audit in PwnDoc afvinken welke stappen uit welke werkinstructie zijn uitgevoerd, en daarvan een PDF maken voor het dossier, met de datum van vandaag en de naam van wie hem genereert.

## Doelen

- Een admin beheert werkinstructies (.md) in PwnDoc onder **Data → Custom → Werkinstructies**: uploaden, vervangen door een nieuwe versie, verwijderen.
- In een audit staat onder de secties (Onderzoeksvragen, Conclusie) een menu-item **Werkinstructies**. Daar voeg je één of meer werkinstructies aan de audit toe.
- **Eén checklist per audit**, die het team samen afvinkt. Afvinken per vraag, per hoofdstuk ("alles in dit hoofdstuk") en per hele instructie.
- **Alles in één keer afvinken**: per instructie, en met één knop voor alle instructies in de audit.
- **Live bijwerken**: vinkt een collega iets aan, dan zie je het meteen, zonder herladen.
- Per vinkje wordt opgeslagen wie het aanzette en wanneer. Dat staat als tooltip op het scherm, **niet** in de PDF.
- Knop per instructie: **PDF genereren**. Daarin: titel, bronbestand, auditnaam, bedrijfsnaam, datum van vandaag, "Performed by: <voornaam achternaam van de ingelogde gebruiker>", teller "Checked: x of y", en dan per hoofdstuk de vragen met een aangevinkt of leeg vakje.

## Niet-doelen

- De PDF wordt niet in PwnDoc opgeslagen: de gebruiker slaat hem op in het dossier, en hij kan altijd opnieuw worden gemaakt.
- Geen opmerkingen of bewijs per vraag (alleen vinkjes).
- De werkinstructie-bibliotheek gaat niet mee in de ingebouwde PwnDoc-backup (Data → Dump). De kopie in elke audit gaat wel mee, want die zit in het auditdocument. De bron-md's staan ook al buiten PwnDoc.
- De inhoud van de werkinstructies verbeteren valt hier buiten: dat wordt een aparte taak.

## Wat het niet mag worden (anti-doelen)

- Werkinstructies of klantgegevens in de publieke repo. Testfixtures gebruiken verzonnen, minimale md.
- Een wijziging aan een instructie in de bibliotheek mag het bewijs van een bestaande audit **niet** veranderen.
- Een PDF die er onbetrouwbaar uitziet: kapotte tekens, afgekapte regels of tekst die over de rand loopt.

## Beperkingen

- Geen nieuwe dependencies. Er zit geen PDF-library en geen LibreOffice in de containers, dus komt er een eigen minimale PDF-writer.
- MongoDB 4.2 (arrayFilters zijn beschikbaar), Mongoose, Express. Vue 3/Quasar `<script setup>` of options-API, zoals de omliggende code.
- Fork-conventies: nieuwe code zoveel mogelijk in nieuwe bestanden; wijzigingen in upstream-bestanden tussen `// BEGIN CUSTOM ADDITION` / `// END CUSTOM ADDITION` (in Vue-templates `<!-- BEGIN CUSTOM ADDITION -->`).
- Tests: backend Jest via `backend/tests/index.test.js`, frontend Vitest onder `frontend/tests/unit/tests/`.

## Aanpakken die zijn overwogen

**Waar de werkinstructies vandaan komen**
- A. Meebakken in de repo: eenvoudig, maar elke wijziging vraagt een uitrol, en de methodiek zou in de publieke repo komen te staan. *Afgewezen.*
- **B. Beheer in PwnDoc (Data → Custom), opslag in MongoDB.** *Gekozen door de gebruiker:* niets in de publieke repo en nieuwe versies zonder uitrol.

**Waar de afvinkstatus staat**
- **1. In het auditdocument (`audit.workInstructions`).** *Gekozen:* gaat mee met backup, export en verwijderen; de bestaande auditrechten en de EDIT-vergrendeling gelden meteen.
- 2. Een aparte collectie: rechten, verwijderen en backup moeten dan zelf gekoppeld worden, en dat levert niets op. *Afgewezen.*
- 3. JSON op schijf: past niet bij PwnDoc. *Afgewezen.*

**PDF**
- **Eigen minimale PDF-writer in de backend.** *Gekozen:* een echte download zonder nieuwe dependency.
- Afdrukken via de browser ("Opslaan als PDF"): geen echte knop met download en het resultaat verschilt per browser. *Afgewezen.*
- pdfkit: een nieuwe dependency. *Niet gekozen.*

**Wie staat er op de PDF:** één checklist per audit; op de PDF staat de ingelogde gebruiker die hem genereert (keuze van de gebruiker).

## Ontwerp

### Markdown-parser — `backend/src/lib/custom/work-instruction-parser.js`

Een pure functie `parseWorkInstruction(markdown) → { title, nodes }`.

- `# Tekst` → node `{type: 'h1', text}`. De eerste h1 is ook `title`. Een bestand kan meerdere h1's hebben (External heeft "External IP Range" en "Web Application Specific"): die blijven als h1-nodes in de lijst staan.
- `## Tekst` → `h2`, `### Tekst` → `h3`. Dieper (`####`) wordt ook `h3`.
- `- [ ] tekst` / `- [x] tekst` / `* [ ]` → `{type: 'item', text, depth}`. `depth` = inspringing / 4 (tabs tellen als 4), naar beneden afgerond en begrensd op 0..3. **De staat `[x]` in de bron wordt genegeerd**: alle vinkjes beginnen leeg (in de bronbestanden staan ze allemaal op `[x]`).
- Gewone lijstregels zonder vakje (`- tekst`) en losse tekstregels → `{type: 'text', text, depth}`: niet afvinkbaar, wel getoond en in de PDF.
- Lege regels en `---` worden genegeerd.
- Inline-opmaak wordt platte tekst. `[label](url)` wordt `label (url)`, of alleen `url` als label en url gelijk zijn, of alleen het label als het label de url al bevat. Backticks, `**`, `__` en `*` vallen weg. Witruimte wordt genormaliseerd. Er komt nooit HTML in de output: de frontend toont tekst als tekst, niet via `v-html`.
- Een bestand met nul items is ongeldig (`BadParameters`).
- Een bestand zonder h1: `title` = de naam van het bestand.

### Bibliotheek — model `WorkInstruction` (`backend/src/models/work-instruction.js`)

```
{ name: String (unique, required)   // weergavenaam, default = bestandsnaam zonder .md
  sourceFilename: String
  title: String                       // uit de eerste h1
  markdown: String (required)         // het origineel, max 512 KB
  itemCount: Number
  createdBy, updatedBy: ObjectId(User)
  timestamps }
```
De geparste nodes worden niet opgeslagen: ze worden uit `markdown` afgeleid op het moment dat een instructie aan een audit wordt toegevoegd.

Routes (`backend/src/routes/work-instruction.js`, geregistreerd in `app.js` met een CUSTOM ADDITION-marker):

| Methode | Pad | Permissie |
|---|---|---|
| GET | `/api/work-instructions` | `work-instructions:read` (lijst zonder `markdown`) |
| GET | `/api/work-instructions/:id` | `work-instructions:read` (met `markdown` en de geparste preview) |
| POST | `/api/work-instructions` `{name?, sourceFilename, markdown}` | `work-instructions:create` |
| PUT | `/api/work-instructions/:id` `{name?, sourceFilename?, markdown?}` | `work-instructions:update` |
| DELETE | `/api/work-instructions/:id` | `work-instructions:delete` |

De upload gebeurt in de frontend: het .md-bestand wordt met `FileReader` gelezen en als JSON-tekst verstuurd, dus geen multipart. Bij POST/PUT valideert de backend door te parsen. Een dubbele naam geeft een nette fout.

Permissies: een nieuw blok in `backend/src/lib/permissions-catalog.js` (CUSTOM ADDITION), `key: 'work-instructions'`. `read` is core; `create`, `update` en `delete` zijn niet-core (admin heeft `*`). Deze rechten gelden alleen voor het **beheerscherm**. *(Keuze van de bouwer na de review.)* Core-permissies komen alleen bij de ingebouwde rol `user`, niet bij eigen rollen uit de database. Daarom haalt de auditpagina de keuzelijst via een audit-endpoint (`GET /api/audits/:auditId/work-instructions/available`, permissie `audits:read`), dat id, naam, titel en itemCount teruggeeft. Testers met een eigen rol kunnen dus kiezen zonder dat er rollen gemigreerd hoeven te worden.

### Audit — veld `workInstructions` (in `backend/src/models/audit.js`, CUSTOM ADDITION)

```
workInstructions: [{
  workInstruction: ObjectId(WorkInstruction)   // alleen ter referentie; mag later verdwijnen
  name, title, sourceFilename: String
  sourceUpdatedAt: Date                          // versie van de bibliotheek op het moment van toevoegen
  addedBy: ObjectId(User), addedAt: Date
  nodes: [{ type: 'h1'|'h2'|'h3'|'item'|'text', text: String, depth: Number,
            checked: Boolean (alleen item), checkedBy: ObjectId(User), checkedAt: Date }]
}]
```
Bij toevoegen wordt een **snapshot** gemaakt: de geparste nodes worden in de audit gekopieerd. Latere wijzigingen of verwijderingen in de bibliotheek veranderen bestaande audits niet. Dezelfde bibliotheekinstructie mag niet twee keer aan één audit worden toegevoegd.

Statics in het audit-model, of in een eigen helper `backend/src/lib/custom/audit-work-instructions.js` die het Audit-model krijgt. Toegang zoals bij secties: lezen = creator, collaborators of reviewers (of `audits:read-all`); wijzigen = creator of collaborators (of `audits:update-all`).

Routes (in een eigen bestand `backend/src/routes/audit-work-instructions.js`):

| Methode | Pad | Permissie |
|---|---|---|
| GET | `/api/audits/:auditId/work-instructions` | `audits:read` |
| POST | `/api/audits/:auditId/work-instructions` `{workInstructionId}` | `audits:update` |
| DELETE | `/api/audits/:auditId/work-instructions/:wiId` | `audits:update` |
| PUT | `/api/audits/:auditId/work-instructions/:wiId/items` `{nodeIds: [..], checked: bool}` | `audits:update` |
| GET | `/api/audits/:auditId/work-instructions/:wiId/pdf` | `audits:read` |

- Alle schrijvende routes: als reviews aan staan en de audit niet in `EDIT` staat → `Forbidden`, net als bij secties. Approvals worden **niet** gereset bij afvinken.
- `items`-update in één atomische `updateOne` met arrayFilters (`workInstructions.$[wi].nodes.$[n]`, met `n._id ∈ nodeIds` en `n.type == 'item'`). Zo overschrijven twee testers die tegelijk vinken elkaars werk niet. Bij aanvinken worden `checkedBy` = huidige gebruiker en `checkedAt` = nu gezet; bij uitvinken worden ze geleegd. Lege `nodeIds` of geen boolean → `BadParameters`. Het antwoord is de bijgewerkte instructie, met `checkedBy` gepopulated (voornaam en achternaam).
- Alles voor de hele audit: `PUT /api/audits/:auditId/work-instructions/items` `{checked: bool}` (`audits:update`) zet in één atomische update alle items van alle instructies van de audit, met dezelfde checkedBy- en checkedAt-regels.
- **Live:** na elke schrijvende route (toevoegen, verwijderen, afvinken) stuurt de backend via de bestaande socket.io-room van de audit (`io.to(auditId)`) een event `work-instructions:updated` met `{workInstructions}` (de volledige, bijgewerkte lijst), plus het bestaande `updateAudit`, zodat de teller in het menu ververst. De route-module krijgt daarvoor `io` mee, zoals `routes/audit.js`.
- "Alles in dit hoofdstuk" en "alles" binnen één instructie worden **in de frontend** omgezet naar de lijst item-ids. Een hoofdstuk loopt tot de volgende heading van hetzelfde of een hoger niveau. Daarna volgt dezelfde PUT.
- Een audit van het type `retest` krijgt geen werkinstructies: POST geeft `BadParameters` ("A retest has no work instructions"). `createRetest` blijft ongewijzigd en neemt dus niets over.
- **Nieuwere versie:** GET levert per instructie `outdated: true` als de bibliotheekinstructie nog bestaat en `updatedAt > sourceUpdatedAt`. De frontend toont dan een badge "Nieuwere versie beschikbaar". Overstappen gaat door te verwijderen en opnieuw toe te voegen; de vinkjes ben je dan kwijt. Er komt geen bijwerkknop (besluit van de gebruiker).
- `GET /api/audits/:id` levert `workInstructions` gewoon mee. Dat is klein, en het menu kan zo de teller tonen.

### PDF — `backend/src/lib/custom/work-instruction-pdf.js`

`buildWorkInstructionPdf({ title, sourceFilename, auditName, companyName, dateText, userName, nodes }) → Buffer`

- Een zelfgeschreven PDF 1.4: A4 staand, standaardfonts Helvetica en Helvetica-Bold (WinAnsiEncoding, niets ingebed). De tekst wordt naar WinAnsi (cp1252) omgezet. Tekens die daar niet in zitten worden vervangen: `✓`→`v`, `→`→`->`, `≥`→`>=`, en de rest wordt `?`. Escapen van `\ ( )`.
- Regels afbreken op woordgrenzen met de Helvetica-breedtetabel (AFM-breedtes voor cp1252 32–255, als constante in het bestand). Een te lang woord, zoals een URL, wordt hard afgebroken.
- Kop alleen op pagina 1: titel (bold, groot), "Work instruction: <titel>", "Source: <bestand>", "Audit: <naam>", "Company: <naam>" (weggelaten als die er niet is), "Date: dd-mm-jjjj", "Performed by: <maker van de audit en alle collaborators, kommagescheiden; zonder bekende teamleden de genererende gebruiker>", "Checked: x of y". Daaronder een lijn.
- Body: h1 = bold 13pt, h2 = bold 11pt, h3 = bold 10pt, items = 10pt met een vierkant vakje (getekend met `re`) en bij aangevinkt een vinkje (twee lijnen) erin. Inspringing per `depth`. Text-nodes zonder vakje.
- Paginering: automatisch nieuwe pagina's. Een heading komt nooit als laatste regel onderaan een pagina te staan. Voettekst op elke pagina: "Page n of N" en de titel.
- Labels in het Engels (besluit van de gebruiker: werkinstructies geheel in het Engels). Datum: vandaag in Europe/Amsterdam (`Intl.DateTimeFormat('nl-NL', {timeZone:'Europe/Amsterdam'})`), dus niet de serverdatum in UTC.
- Gebruikersnaam: `firstname lastname` uit de user (via `req.decodedToken.id`; de token bevat die velden ook).
- Response: `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="Work-Instruction-<onderwerp>-v<versie>.pdf"` (uit de bronbestandsnaam; geen datum, die staat in de inhoud). Geen klantnaam in de bestandsnaam: alleen in de inhoud.
- Testbaar: de output begint met `%PDF-1.4`, de xref-offsets kloppen, het aantal `/Type /Page` is goed, en de tekststrings staan erin (ongecomprimeerde streams, dus in tests te doorzoeken).

### Frontend

- **Menu** (`frontend/src/pages/audits/edit/index.vue`): na de `v-for` over `audit.sections` een `q-item` naar `/audits/:id/work-instructions`, met icoon `checklist`, label `$t('workInstructions')` en als `side` "x/y" afgevinkt over alle instructies samen. Getoond bij `default` en `multi`, **niet bij `retest`**: een hertest heeft geen werkinstructies (besluit van de gebruiker). Een multi-audit heeft een eigen checklist; die telt niets op uit de onderliggende audits.
- **Route** (`frontend/src/router/routes.js`): child `work-instructions`, name `workInstructions`.
- **Service** `frontend/src/services/work-instruction.js`: bibliotheek-CRUD en audit-endpoints. De PDF wordt als `responseType: 'blob'` opgehaald en gedownload. Volg daarbij het patroon van de bestaande rapportdownload, inclusief het uitlezen van de bestandsnaam uit `Content-Disposition`.
- **Auditpagina** `frontend/src/pages/audits/edit/work-instructions/index.vue`:
  - Bovenaan: een select met bibliotheekinstructies die nog niet zijn toegevoegd, plus een knop "Toevoegen".
  - Per toegevoegde instructie een uitklapbare kaart met de titel, de bron en "x van y". Daarin de knoppen "Alles afvinken" / "Alles uitvinken", "PDF genereren" en "Verwijderen" (met bevestiging).
  - Daarin de nodes: headings als kopjes met een kleine knop "hoofdstuk afvinken/uitvinken"; items als `q-checkbox` met inspringing per depth, en tooltip "<naam> · <datum tijd>" als aangevinkt; text-nodes als grijze tekst.
  - Read-only (checkboxen en knoppen disabled, behalve de PDF-knop) als `frontEndAuditState !== EDIT`. PDF genereren mag altijd.
  - Bovenaan ook "Alles afvinken" en "Alles uitvinken" voor alle instructies samen (met bevestiging bij uitvinken).
  - Luistert naar `work-instructions:updated` en vervangt dan de lijst. Registreer met een eigen handler en meld die bij unmount af met `$socket.off('work-instructions:updated', handler)`, zodat er niets lekt. De pagina meldt zich ook aan met `$socket.emit('menu', {menu: 'workInstructions', room})`, voor de aanwezigheidsweergave.
  - Optimistische update van de checkbox. Bij een fout terugdraaien en een notify tonen.
  - Bij `outdated` een badge "Nieuwere versie beschikbaar", met als tooltip: verwijder de instructie en voeg hem opnieuw toe om over te stappen (de vinkjes vervallen).
- **Data → Custom** (`frontend/src/pages/data/custom/index.vue`): een extra tab "Werkinstructies", zichtbaar met `work-instructions:read`. Bij voorkeur als eigen component `frontend/src/pages/data/custom/work-instructions.vue`, zodat het grote bestand weinig verandert. Een tabel met naam, titel, aantal vinkjes en laatst gewijzigd. Uploaden van één of meer .md-bestanden (`q-file`, `accept=".md"`), "Vervangen" per rij (nieuwe md), "Verwijderen" (met bevestiging), en een preview van de geparste structuur in een dialoog. Beheerknoppen alleen zichtbaar met `create`/`update`/`delete`.
- **i18n**: nieuwe keys in `en-US`. Andere talen vallen terug op Engels, zoals de bestaande custom-onderdelen.

### Tests

- Backend (`backend/tests/work-instruction.test.js`, geregistreerd in `index.test.js`):
  - parser-unit-tests op h1, h2, h3, items, depth, de genegeerde `[x]`, links en code, text-nodes en de fout bij nul items
  - PDF-unit-tests: header, xref, pagina's, escaping, WinAnsi-vervanging, afbreken van lange regels, meerdere pagina's
  - API-tests voor bibliotheek-CRUD en permissies (een gewone user mag lezen, niet aanmaken)
  - API-tests voor de audit: toevoegen (snapshot), dubbel toevoegen geweigerd, afvinken en uitvinken met checkedBy en checkedAt, een bulk-update, de snapshot blijft gelijk na een bibliotheekwijziging, geen toegang voor een niet-lid, Forbidden buiten EDIT als reviews aan staan, toevoegen aan een retest geweigerd, `outdated` na een bibliotheekwijziging, de `available`-lijst bereikbaar met alleen auditrechten, de audit-brede afvinkactie, PDF-download (content-type en de naam van de gebruiker en de bedrijfsnaam in de PDF)
- Frontend (Vitest): een service-test, een test van de auditpagina (renderen, hoofdstuk afvinken stuurt de juiste ids, alles afvinken, het socket-event vervangt de lijst, read-only buiten EDIT) en een test van de Data → Custom-tab (upload stuurt de md-tekst).

## Aan de bouwer overgelaten (kleine keuzes)

- De precieze opmaak en maten van de PDF binnen de schets hierboven.
- Of de audit-statics in `audit.js` komen of in een helper in `lib/custom/`. Kies wat de diff in upstream-bestanden het kleinst houdt.
- Het exacte icoon en de Quasar-componentkeuze.

## Uitrollen

Acc draait nu `feature/intake-upload` (nog niet gepusht, andere sessie). Voor de acceptatietest moet acc beide functies draaien. Dat wordt bij het uitrollen met de gebruiker afgestemd. De voorkeur is een tijdelijke acc-branch waarin beide branches samen staan, zonder dat de twee feature-branches zelf vermengd raken. De bundlebasis is `^424d2bee`.
