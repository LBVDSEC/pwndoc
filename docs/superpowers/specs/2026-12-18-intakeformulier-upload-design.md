# Ontwerp: audit aanmaken vanuit een intakeformulier

Datum: 2026-12-18 · Status: goedgekeurd (fase 1: Word)

## Waarom

Na de intake vult de projectleider samen met de klant een intakeformulier in (Word). De onderzoeker
kopieert daarna met de hand drie onderdelen naar hoofdstuk 2 "Onderzoekswijze" van het rapport
(2.1 Reikwijdte en uitvoeringsvariant, 2.2 Projectinformatie, 2.3 Doelobjecten) en vult in PwnDoc
de auditgegevens (naam, klant, data, projectnummer, testvarianten, onderzoeksvragen) opnieuw in.
Dat is telkens dezelfde kopieer-en-plakactie. Het formulier bevat alle informatie om de audit
aan te maken.

## Doelen

- In het venster "Create Audit" een ingevuld intakeformulier (.docx) kunnen uploaden.
- Bij aanmaken wordt de audit zo volledig mogelijk gevuld uit het formulier.
- 2.1 en 2.2 komen **letterlijk** als tabel in het rapport (alle vragen en alle antwoordopties,
  inclusief aankruisvakjes ☐/☒), net als nu na kopiëren-plakken. 2.3 Doelobjecten idem.
- NL- en EN-versie van het formulier worden allebei herkend.

## Niet-doelen

- Geen "opgeschoonde" weergave met alleen gekozen antwoorden (expliciet gekozen: letterlijk).
- "Locatie (bij on-prem/-site)" en "Veld voor opmerkingen" gaan niet naar het rapport.
- Geen import in bestaande audits (alleen bij aanmaken). Kan later.
- Geen PDF in deze fase (gebruikersbesluit: eerst Word, PDF later als tweede stap). Het formulier
  gaat als PDF naar de klant, maar de projectleider maakt die PDF zelf uit Word; het Word-bestand
  bestaat altijd bij LBVD. De PDF's (macOS-export, zonder invulvelden of structuur) kunnen tabellen
  alleen bij benadering reconstrueren; fase 2 begint met een proef op echte PDF's. De upload-route
  wordt zo opgezet dat een tweede parser (PDF → zelfde voorstel-object) later kan worden toegevoegd.
- Geen Excel-formulieren.
- Nooit blind een audit vullen met verkeerde gegevens: wat niet eenduidig te herkennen is,
  wordt overgeslagen en gemeld, niet geraden.
- Het upload-bestand wordt niet bewaard (bevat contactgegevens en IP-adressen); alleen de
  uitgelezen waarden komen in de audit.
- Geen klantgegevens of echte intakeformulieren in de publieke repo (ook niet als testbestand):
  tests gebruiken een zelfgemaakt nepformulier met dezelfde structuur.

## Gekozen aanpak

Overwogen:
1. **Tabellen omzetten naar HTML in PwnDoc-tekstvelden** (gekozen). Bewerkbaar in PwnDoc, rapport
   gebruikt de tabelopmaak van de rapporttemplate (zoals Doelobjecten nu). Inhoud, indeling,
   kolomverhoudingen, samengevoegde cellen en regels per cel blijven behouden; lettertype en
   kleuren worden die van het rapport.
2. Word-tabel ongewijzigd (ruwe OOXML) in het rapport plakken. Identiek aan kopiëren, maar niet
   bewerkbaar in PwnDoc en kwetsbaar: het formulier gebruikt eigen stijlen ("Kop2", "Tabelraster")
   die de rapporttemplate niet kent. Afgewezen.

## Werking voor de gebruiker

```
┌ Create Audit ───────────────────────────────┐
│ (•) Default  ( ) Multi-Phases               │
│ [ ⭱ Intakeformulier uploaden (.docx) ]      │
│   ✓ <bestandsnaam> ingelezen                │
│ Name *            [ <Opdrachtgever> - 4701 ]│  vooraf ingevuld, aanpasbaar
│ Select Assessment [ ...                  ▾ ]│  gebruiker kiest (Pentest / DigiD Pentest)
│ Select Language   [ Dutch                ▾ ]│  uit "Taal testrapportage"
│                                [CANCEL] [CREATE]
└─────────────────────────────────────────────┘
```

- Upload is optioneel; zonder upload werkt het venster als nu. De knop is er alleen bij
  "Default", niet bij "Multi-Phases" (eigen keuze bouwer; later uit te breiden).
- Upload stuurt het bestand naar de backend, die het uitleest en een voorstel teruggeeft
  (naam, taal, alle overige velden, plus een lijst waarschuwingen). Er wordt nog niets opgeslagen.
- Bij CREATE: audit wordt aangemaakt (bestaande route) en daarna gevuld met het voorstel.
  De gebruiker komt op de pagina "General" van de nieuwe audit en ziet een melding met wat
  niet gevuld kon worden.

## Mapping formulier → audit

| Audit | Bron in formulier (NL / EN) | Regel |
|---|---|---|
| name | "Opdrachtgever (organisatie)" + projectnummer | `<organisatie> - <projectnummer na de punt>` (bestaande conventie, bv. "Klant - 0001"); aanpasbaar in venster |
| language | "Taal testrapportage" / "Language report" | gekozen optie Nederlands → nl-NL, Engels → en-US; geen keuze → taal van het formulier |
| auditType | — | gebruiker kiest in venster |
| template / alttemplate | — | zoals nu bij aanmaken (via audit type) |
| company | "Opdrachtgever (organisatie)" | exacte (hoofdletterongevoelige, spaties genormaliseerd) naammatch met bestaand bedrijf; anders **nieuw bedrijf aanmaken** (melden dat het nieuw is) |
| client | "Opdrachtgever (contactpersoon)" | match op voor-/achternaam binnen dat bedrijf; anders **nieuwe contactpersoon aanmaken** bij dat bedrijf (aanhef Dhr./Mevr. weglaten; melden dat het nieuw is) |
| date_start / date_end | "Op welke dagen wordt het onderzoek..." | vroegste / laatste ingevulde datum; placeholders `<Datum>` negeren |
| collaborators | "Betrokken pentester(s) LBVD" | match op naam met PwnDoc-gebruikers; geen match → melden |
| reviewers | "Auteur(s)" (projectleiders) | idem |
| CF Projectnummer | "Projectnummer" | deel na de punt ("26.0001" → "0001"), zoals in bestaande audits; zonder punt letterlijk |
| CF Waar | "Waar wordt het onderzoek..." | intern bij opdrachtgever → "Op locatie", extern bij LBVD → "Kantoor", beide → beide |
| CF Privileged | "Worden er inloggegevens verstrekt?" | **niet invullen**; melding noemt het gekozen antwoord (bv. "inloggegevens: ja, privileged") |
| CF Test intern / Test extern | "Hoeveel transparantie..." | **niet invullen**; melding noemt de gekozen transparantie (bv. "white-box") |
| sectie Onderzoeksvragen | lijst onder "Onderzoeksvragen" | vraag 1..4 in Onderzoeksvraag 1..4 (overig: melden) |
| CF **Reikwijdte en uitvoeringsvariant** (nieuw, general, text) | tabel onder die kop | letterlijke tabel als HTML |
| CF **Projectinformatie** (nieuw, general, text) | tabel onder die kop | letterlijke tabel als HTML |
| CF Doelobjecten (bestaand) | tabel onder "Doelobjecten" / "Targets" | tabel als HTML, volledig lege rijen weg |

Velden die leeg zijn of alleen een placeholder bevatten (`<Naam>`, `<Datum>`, "Organisatie",
"Persoon", "26.XXXX") worden overgeslagen.

## Bestaande velden (zoals ingericht in de database, 2026-12-18)

Allemaal custom fields met display `general` (geen koppeling aan audit type), opties per locale gelijk
in nl-NL en en-US tenzij vermeld:

| Veld | Type | Opties |
|---|---|---|
| Projectnummer | input | – |
| Waar | checkbox (array) | Kantoor, Op locatie |
| Test intern / Test extern | select (string) | Niet, Black-box, Grey-box, White-box |
| Intrusief | checkbox (array) | Intern, Extern |
| Privileged | checkbox (array) | Intern, Extern |
| Doelobjecten | text (HTML) | – |
| Uitvoeringsvarianten | select-multiple | drie perspectieven; niet gemapt (staat niet eenduidig in formulier) |

Custom section `ondzv` (Onderzoeksvragen) met velden Onderzoeksvraag 1–4 (input), Antwoord 1–4,
Risiconiveau 1–4. Alleen de vragen worden gevuld. De twee nieuwe velden worden custom fields
type text, display general, zoals Doelobjecten. "Beide" bij Waar = `["Kantoor","Op locatie"]`.
Intrusief wordt niet gemapt (staat niet in het formulier).

In de templates wordt Doelobjecten nu afgedrukt met `{#doelobjecten}{@text | convertHTML: ‘Normal-Linespacing’}{/}`
(geen filter, geen kolomverwachting); de nieuwe velden krijgen hetzelfde patroon met de kop
erboven alleen bij een gevuld veld. De Doelobjecten-tabel uit het formulier heeft dezelfde vier
kolommen als wat nu handmatig wordt geplakt; koppen worden letterlijk overgenomen.

## Uitlezen van het formulier

- Secties vinden op koptekst (stijl Kop2/Heading2), NL- en EN-titels; de eerste tabel na de kop
  is de sectietabel. Titelblok-tabel (Auteur(s), Projectnummer, Opdrachtgever) apart.
- Aankruisvakjes: Word-inhoudsbesturingselementen (`w14:checkbox` met `w14:checked`) zijn leidend;
  het zichtbare teken ervoor staat er als tekst (¨/þ) of als `w:sym` (F0A8/F0FE, Wingdings) en wordt
  niet dubbel meegenomen. Losse Wingdings-tekens zonder checkbox: ¨/F0A8 = leeg, þ/F0FE = aangevinkt → ☐ / ☒ in de HTML. Voor de mapping
  bepaalt "aangevinkt" de gekozen optie.
- Tabel → HTML: `<table>` met `<tr>`/`<td>`, eerste rij als kopregel (`<th>`), `colspan` uit
  `w:gridSpan`, `rowspan` uit `w:vMerge`, `colwidth` uit `w:tblGrid`, meerdere alinea's per cel
  als meerdere `<p>`, vet/cursief behouden.
- Bestand: alleen .docx, maximaal 10 MB, uitgelezen in het geheugen en niet opgeslagen.

## Rapport

- **html2ooxml** krijgt ondersteuning voor `colspan` (w:gridSpan) en `rowspan` (w:vMerge) in
  tabellen. Zonder dit verschuiven de kolommen (het formulier gebruikt 17+ samengevoegde cellen).
  In CUSTOM-markers; bestaande tabellen zonder samengevoegde cellen blijven gelijk.
- **Templates** (Pentest NL/EN, DigiD Pentest NL/EN; staan alleen op de servers, bewerkte kopieën
  lokaal buiten de repo; worden door ons aangepast en op acc getest): de TODO-tekst onder 2.1 en 2.2 vervangen
  door de nieuwe velden, op dezelfde manier als Doelobjecten nu. Leeg veld → geen lege tabel.
- **Editor**: de bestaande tabelondersteuning (pwndoc-ng-port) moet colspan/rowspan tonen
  en bewaren; nagaan en zo nodig aanzetten.

## Rechten en veiligheid

- Upload-route vereist `audits:create`. Alleen lezen en teruggeven; geen schrijfacties.
- Zip/XML veilig uitlezen (grootte-limiet, geen externe entiteiten); onbekende structuur → nette
  foutmelding "Dit lijkt geen LBVD-intakeformulier".
- Gemaakte bedrijven/koppelingen gaan via de bestaande modellen en rechten.

## Tests

- Backend: nepformulier (NL en EN) in de tests gebouwd, nagemaakt van de structuur van het echte
  formulier (Kop2-koppen, tabelstijl, w14-checkboxes en Wingdings-tekens, gridSpan/vMerge) zonder echte gegevens, met dezelfde structuur; tests voor sectie-
  herkenning, checkboxes, colspan/rowspan, placeholders, mapping en waarschuwingen.
- html2ooxml: tests voor gridSpan/vMerge.
- Frontend: unit-test voor de uploadknop en het vooraf invullen van het venster.
- End-to-end op acceptatie met het echte formulier (niet in repo).

## Besluiten van de gebruiker (2026-12-18)

- Alleen Word (.docx); de PDF is altijd een export van het Word-bestand dat bij LBVD bestaat.
- Onbekend bedrijf of contactpersoon wordt nieuw aangemaakt.
- "Waar wordt het onderzoek tot uitvoering gebracht?" zegt alleen waar de pentester zit, niet of
  het een interne of externe test is (getoetst aan een echte audit: "Extern bij LBVD" maar intern
  én extern getest). Daarom alleen CF Waar vullen; Test intern/extern en Privileged leeg laten en
  in de melding de antwoorden uit het formulier noemen, zodat de onderzoeker alleen intern
  en/of extern hoeft aan te klikken. Intrusief en Uitvoeringsvarianten worden niet gevuld.
- De onderzoeker vult in PwnDoc aan wat ontbreekt; de melding na het aanmaken noemt die velden.
- 2.1 en 2.2 letterlijk als tabel (alle opties en vakjes), niet opgeschoond.

## Aan de bouwer

- Bestandsindeling (bv. `backend/src/lib/custom/intake-parser.js`, route in
  `backend/src/routes/audit.js` of een nieuw custom-routebestand), CUSTOM-markers volgens de
  fork-conventie.
- Keuze XML-parser binnen bestaande dependencies (pizzip, htmlparser2/domutils).
- Exacte teksten van meldingen (NL/EN via i18n).
