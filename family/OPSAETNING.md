# Sukkerstorm familie-rangliste – opsætning i Cloudflare

Du skal ikke bruge terminal. Alt foregår i browseren på dash.cloudflare.com. Det er gratis på Cloudflares Free-plan.
Regn med ca. 15 minutter. Du skal bruge de to filer `schema.sql` og `worker.js` fra mappen `family`.

> Knapnavnene er de engelske navne, som Cloudflares dashboard brugte i december 2026. Hvis en knap har flyttet sig, så brug søgefeltet øverst i dashboardet.

---

## 1. Opret en konto eller log ind
Gå til **dash.cloudflare.com** og log ind, eller vælg **Sign up** og lav en gratis konto. Bekræft din email, hvis du bliver bedt om det.

**Når det virker:** Du ser Cloudflares forside med en menu i venstre side.

## 2. Opret databasen `sukkerstorm-family`
1. I menuen til venstre: **Storage & Databases** → **D1 SQL database**.
2. Tryk **Create Database**.
3. Skriv navnet `sukkerstorm-family`. Placering (location) kan du lade stå, eller vælge **Western Europe**.
4. Tryk **Create**.

**Når det virker:** Du står på databasens side og kan se navnet `sukkerstorm-family` øverst.

## 3. Lav tabellerne med `schema.sql`
1. På databasens side: vælg fanen **Console**.
2. Åbn `schema.sql`, markér alt og kopiér det. Sæt det ind i konsolfeltet.
3. Tryk **Execute**.

**Når det virker:** Der står at kommandoerne blev kørt uden fejl. Under fanen **Tables** kan du se `families` og `players`.
Filen kan køres igen uden at slette noget.

## 4. Opret Workeren `sukkerstorm-family`
1. I menuen til venstre: **Compute (Workers)** → **Workers & Pages**.
2. Tryk **Create application** → **Start with Hello World!** → **Get started**.
3. Giv den navnet `sukkerstorm-family`.
4. Tryk **Deploy**.

**Når det virker:** Du ser "Congratulations" eller en side med en adresse, der ender på `.workers.dev`.

## 5. Indsæt `worker.js` og deploy
1. Tryk **Edit code** (ikonet `</>` øverst til højre på Workerens side).
2. I editoren: markér al koden i filen (den hedder `worker.js`) og slet den.
3. Åbn vores `worker.js`, kopiér alt og sæt det ind.
4. Tryk **Deploy** (øverst til højre i editoren).

**Når det virker:** Der kommer en grøn besked om, at versionen er deployet. Gå tilbage til Workerens side med pilen øverst til venstre.

## 6. Forbind databasen (D1-binding med navnet `DB`)
1. På Workerens side: vælg fanen **Bindings**.
2. Tryk **Add binding** → vælg **D1 database** → **Add binding**.
3. **Variable name:** skriv `DB` (med store bogstaver, præcis sådan).
4. **D1 database:** vælg `sukkerstorm-family`.
5. Tryk **Add binding**.

**Når det virker:** Under **Bindings** står `DB` → `sukkerstorm-family`.

## 7. Deploy igen
Nogle gange beder Cloudflare dig selv om at deploye efter en ny binding. Hvis ikke:
gå til fanen **Deployments**, vælg den nyeste version under **Version History** → **Deploy version** → **Deploy**.

**Når det virker:** Den øverste version i listen står som aktiv (100 %).

## 8. Kopiér adressen
Øverst på Workerens side (eller under **Settings** → **Domains & Routes**) står en adresse som
`https://sukkerstorm-family.DIT-NAVN.workers.dev`. Kopiér den.

## 9. Test adressen
Sæt `/api/health` bag på adressen og åbn den i browseren, fx
`https://sukkerstorm-family.DIT-NAVN.workers.dev/api/health`

**Når det virker:** Du ser en linje tekst som `{"ok":true,"service":"sukkerstorm-family","db":true,"week":"2026-W52"}`.
- Står der `"db":false`: bindingen i trin 6 mangler, eller tabellerne fra trin 3 er ikke lavet. Ret det og deploy igen (trin 7).
- Ser du en fejlside: tjek at koden fra trin 5 er gemt og deployet.

## 10. Sæt adressen ind i spillet
1. Åbn `index.html` (fx på GitHub: tryk på filen → blyanten **Edit this file**).
2. Søg efter `FAMILY_API_URL` (det står ca. 200 linjer nede, i kassen "FAMILIE-RANGLISTE").
3. Ret linjen, så den bliver
   `const FAMILY_API_URL = "https://sukkerstorm-family.DIT-NAVN.workers.dev";`
   Uden `/api/health` til sidst. Der må ikke stå andet end adressen – ingen nøgler eller koder.
4. Gem (på GitHub: **Commit changes**).

Indtil adressen er sat ind, virker spillet helt normalt, og Familie-skærmen siger bare, at den ikke er klar.

## 11. Test før familien får koden
Brug to browser-profiler (eller en almindelig og en privat fane, eller to telefoner):
1. Første browser: **Indstillinger → Familie**, skriv et kaldenavn og tryk **Opret familie**. Du får en kode som `ABCD-EFGH`.
2. Anden browser: **Familie**, skriv et andet navn og koden, tryk **Join**.
3. Begge skal nu stå på ranglisten. Vind en bane i den ene, tryk **Opdatér** i den anden – stjernerne skal være steget.
4. Prøv **Skift navn**, og prøv **Forlad familie** i den ene. Dine baner og stjerner bliver liggende.

Virker det, kan du dele koden med **Del**-knappen.

---

### Godt at vide
- Der gemmes kun kaldenavn, højeste bane, stjerner, ugens stjerner og hvornår der sidst blev spillet. Ingen email, adgangskode, IP-adresse eller lokation.
- Familie-koden og telefonernes nøgler gemmes kun som hash i databasen. Mister du koden, kan den ikke findes frem igen – så lav en ny familie.
- Højst 30 spillere i en familie.
- Mister en telefon sit familie-medlemskab (fx hvis appen slettes), joiner man bare igen med koden. Den, der oprettede familien, kan så fjerne den gamle række med **Fjern**.
- Ugen følger dansk tid og starter mandag.
