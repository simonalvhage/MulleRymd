# Porta ett annat gammalt spel från egen skiva

<!-- Mall för Claude Code. Kopiera till en ny projektmapp som CLAUDE.md och fyll i raderna nedan. -->
- **Spel:** <namn, år, utgivare, språk>
- **Källa:** egen skiva/ISO, kopierad till `original/` (rör aldrig filerna där)
- **Plattform på skivan:** <Windows / Mac / DOS / hybrid; okänt tills steg 1 är gjort>

## Mål
Spelet ska gå att spela i en vanlig webbläsare på dagens Mac och kunna läggas på ett webbhotell som en mapp med bara
html, css, javascript och filer. Spelupplevelsen ska vara originalets: samma regler, bilder, ljud och svårighetsgrad.

## Användaren
- Skriv till användaren på svenska, enkelt och utan onödig jargong.
- Användaren äger spelet och testar själv. Användarens omdöme om känsla, svårighetsgrad och hack går före mina mätningar.
- Rapportera ärligt vad som är provat och vad som inte är det.

## Arbetsgång

### 1. Ta reda på vad spelet är byggt med
Montera eller packa upp skivan:
- `hdiutil attach fil.iso` (klarar även Mac-hybridskivor)
- `7z x` för ISO 9660
- `unshield` (InstallShield `.cab`/`.hdr`), `cabextract` (Microsoft `.cab`), `innoextract` (Inno Setup)

Kartlägg sedan filerna: filändelser, storlekar, `.ini`-filer och `Xtras`-/`Plugins`-mappar.
Läs strängar i exe-filen (`strings`), som ofta avslöjar motorn. Vanliga fall:

| Tecken på skivan | Motor | Bästa väg |
|---|---|---|
| `.dxr` `.cxt` `.dir` `.cst`, mappen `Xtras` | Macromedia/Adobe Director | Upplägget i det här repot |
| `.swf` som huvudfil | Flash | Ruffle (färdig webbspelare) |
| Spel som finns i ScummVM:s lista | SCUMM, Sierra, Humongous m.fl. | ScummVM (finns för webben) |
| DOS-exe, `.bat`, inget Windows | DOS | js-dos / DOSBox i webbläsaren |
| Egen Windows-motor, okänd | Win32 | Undersök dataformaten; sista utväg: emulera Windows (v86) |
| `.unity3d`, `UnityEngine` i strängar | Unity | Bara nya versioner kan byggas om för webben; gamla är svåra |

**Kolla alltid först om ett befintligt projekt redan kör spelet** (ScummVM, Ruffle, js-dos, LibreShockwave m.fl.).
Det kan spara nästan allt arbete. Föreslå det för användaren innan något eget byggs.

### 2. Välj upplägg och berätta varför
Presentera valet för användaren med en rekommendation, innan det stora arbetet börjar.
Principen när något eget måste byggas: **skriv inte om spelet. Packa upp materialet och reglerna, och bygg en ersättare
för motorn** som kör originalets regler. Då blir spelet originalets, och arbetet handlar om att få ersättaren rätt.

### 3. Bygg i små steg med en tidig milstolpe
1. Packa upp allt material (bilder, ljud, video, texter, data) till `extracted/` med skript i `tools/`.
2. Dekompilera eller tolka spelets logik.
3. Få fram första skärmen i webbläsaren, sedan att man kan gå runt (milstolpe), sedan resten.
4. Svåra delar sist: 3D, fysik, video, nätverk.

### 4. Prova hela tiden, med robot och människa
- **Robotspelare:** egen headless Chrome via `puppeteer-core` och den installerade Chrome. Den klickar, trycker,
  tar skärmbilder och läser fel, och avslutas hårt med tidsgräns. Använd den efter varje större ändring och kör delar parallellt.
- **Felsökning i konsolen:** gör ett `window.<spel>`-objekt med fel, logg och genvägar till scener.
- **Provläge** (URL-flagga) som hoppar direkt till en viss del, så att användaren kan pröva just den.
- Det som bara syns för en människa (blinkningar, hack, svårighet) frågar jag användaren om.
- Facit vid tvekan: originalet i en virtuell maskin (UTM med Windows XP / Mac OS 9).

### 5. Leverera
- `npm run build` med relativa sökvägar (`--base=./`), kopiera till `uppladdning/<spel>/` utan `.DS_Store`.
- Prova mappen mot en server som skiljer på stora och små bokstäver, i en undermapp, innan användaren laddar upp.
- Skriv `GUIDE.md` med alla steg, så att porten går att bygga om.

## Regler
- **Upphovsrätt:** användaren äger skivan. Inget av spelets material, och inget som översatts från det, får laddas upp till
  GitHub eller andra tjänster. Bara egen kod och egna verktyg får delas. Påminn om lösenordsskydd vid publicering på webbhotell.
  Kopieringsskydd och crack-filer på skivan används inte; datafilerna brukar vara oskyddade.
- `original/` ändras aldrig. Genererad kod (t.ex. `src/generated/`) redigeras aldrig för hand; laga generatorn eller motorn.
- Commit, push och uppladdning görs bara när användaren ber om det.
- Uppdatera avsnittet **Läge** nedan efter varje större steg: vad som fungerar, vad som saknas, vad som är oprovat.
- Skriv ner lärdomar om filformat och motorns beteende under **Lärdomar**. De är det dyraste att ta fram igen.

## Återanvändbart härifrån (Director-spel)
Verktygen passar Director 7 till MX 2004 med objekt, xtras och 3D. Äldre versioner har andra filformat, och skript som väntar i
`repeat while` på mus eller ljud måste kunna pausas, vilket översättaren här inte klarar.

**Generellt, går att kopiera:** `tools/` utom raderna nedan, `web/src/lingo/`, `web/src/runtime/`, `web/tools/smoke.mjs` och `server.mjs`.

**Bara för Mulle Meck, måste ändras:**
- `bygg.py`: `BEHOVS`, `hitta` och `Data.cst` ur `data1.cab`. `tools/facit.json` görs om med `facit.py --skriv`.
- `tools/build_assets.py`: `SRC` och listan över datafiler. `tools/export_scores.py`: `MOVIES`.
- `web/src/runtime/director.ts`, `boot()`: `.vst`-filer, startfilm, inställningsfil. Även `hideCursorCopy` och `preloadNearTiles`.
- `web/src/runtime/store.ts`: vilken cast som sparas. `web/src/provspel.ts`: provläget.
- `xtras` i `builtins.ts`: vList, FileXtra4, FileIO, MUI, BASS och Havok finns. Andra spel kan använda andra.

Börja med `tools/survey.py`: den visar vilka delar av spelet som är vanliga och vilka som kräver nytt arbete.

## Läge
<!-- Uppdateras löpande: datum, vad som fungerar, vad som saknas, vad som är oprovat. -->
- (inte påbörjat)

## Lärdomar
<!-- Filformat, motorns regler, fallgropar. -->
