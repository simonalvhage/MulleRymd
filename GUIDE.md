# Så hänger allt ihop

## Idén

Spelet är inte omskrivet. Det gjordes i Macromedia Director och består av **material** (bilder, ljud, filmer, texter) och
**regler** (små program i språket Lingo). Director går inte att köra på dagens datorer, så vi
1. packar upp materialet och reglerna ur skivans filer,
2. översätter reglerna automatiskt från Lingo till JavaScript,
3. kör dem på en egen **Director-ersättare** i webbläsaren.

Reglerna är alltså originalets, rad för rad. Arbetet har varit att få ersättaren att svara som Director gjorde.

```
din skiva ──► original/ ──► extracted/ ──────► web/public/assets/   bilder, ljud, film, register
                               │                                              │
                               └─ Lingo ──► web/src/generated/  ──► web/dist/ ◄┘   färdigt spel
                                               ▲
             i repot:  web/src/lingo (översättare) + web/src/runtime (Director-ersättare)
```

`original/`, `extracted/`, `web/public/`, `web/src/generated/` och `web/dist/` innehåller spelets material och ligger utanför Git.

## Byggstegen

`bygg.py` kör stegen i ordning och hoppar över det som är klart. Ändrar du ett verktyg görs dess steg om.

| Steg | Verktyg | Ger |
|---|---|---|
| Läsa skivan | `bygg.py` (`hdiutil`, `7zz` eller `bsdtar`) | `original/`, bara filerna som behövs |
| Bygga dekompilatorn | ProjectorRays, låst till en bestämd version | `tools/ProjectorRays/build` |
| Installera paket | `requirements.txt`, `package-lock.json` | `tools/.venv`, `web/node_modules` |
| Dekompilera | ProjectorRays, `unshield` för `Data.cst` i `data1.cab` | `extracted/dir` |
| Bilder | `tools/extract_bitmaps.py` | `extracted/gfx` |
| Filmer | `tools/build_video.py` (måste köras före nästa steg) | `web/public/assets/video` |
| Ljud, texter, register | `tools/build_assets.py`, `tools/export_scores.py` | `web/public/assets`, `manifest.json` |
| Skript och webbsida | `web/tools/build-scripts.ts`, Vite | `web/src/generated`, `web/dist` |
| Kontroll | `tools/facit.py` | jämförelse med `tools/facit.json` |

## Koden

- `web/src/lingo/`: parser och översättare Lingo → JavaScript.
- `web/src/runtime/`: Director-ersättaren.
  - `values`, `ops`, `chunks`: Lingos datatyper och regler. `builtins`: inbyggda funktioner och xtras.
  - `cast`, `sprite`, `image`, `text`, `swf`, `sound`: material och ritning.
  - `director`: filmbyten, bildrutor, mus och tangenter. `score`: startmenyn och eftertexterna.
  - `w3d`, `vec`: Shockwave 3D på three.js. `havok`: egen liten fysik.
  - `store`: sparade spel i webbläsaren (IndexedDB). `vst`: spelets datafiler. `speed`: spelklockan.
- `web/src/provspel.ts`: provläget.

## Ändra något

```sh
cd web
npm run dev      # http://127.0.0.1:5199, laddar om vid ändringar
npm run check    # typkontroll (kör inte samtidigt som build)
npm test         # enhetstester
npm run build    # ny web/dist
```

1. **Läs felet.** Webbläsarens konsol har `mulle.errors`, `mulle.log` och `mulle.run('goPlate(#Lab)')`, som hoppar till en plats.
2. **Läs originalskriptet** i `extracted/dir/**/*.ls`. Frågan är nästan alltid: *vad väntade sig skriptet att Director skulle göra?*
3. **Laga ersättaren eller verktygen**, aldrig `web/src/generated` eller `original/`. De skrivs över.
4. **Kör roboten** (nedan) och spela själv. Blinkningar, hack och svårighet syns bara för en människa.
5. **Ändrar du bilder, texter eller skript med avsikt:** kör `tools/.venv/bin/python tools/facit.py --skriv` och kontrollera med `git diff` att bara det du menade har ändrats.

## Prova

Provläge i adressen: `?prov=manen`, `mars`, `merkurius`, `europa` eller `asteroider` startar rymdspelet direkt.
`?film=Login` hoppar över startmenyn, `?snabb=8` kör spelet åtta gånger fortare och `?log` skriver spelets logg i konsolen.

Roboten styr en osynlig Chrome. Starta `npm run dev` eller `npm run preview` först. Kör högst sex webbläsare samtidigt.

```sh
cd web
# Alla platser: öppnas de utan fel? Skärmbilder i /tmp/rundtur
for i in 0 1 2 3; do PART=$i/4 LIMIT=110 node tools/smoke.mjs 'http://127.0.0.1:5199/?auto&film=Login' /tmp/rundtur tools/rundtur.mjs & done; wait
# Alla 767 händelsegrenar, cirka 12 minuter
for i in 0 1 2 3 4 5; do PART=$i/6 LIMIT=780 node tools/smoke.mjs 'http://127.0.0.1:5199/?auto&film=Login&snabb=8' /tmp/handelser tools/handelser.mjs & done; wait
```

Kända falsklarm i händelseprovet står i `docs/TEKNIK.md`. Ligger Chrome på en ovanlig plats anger du sökvägen i `CHROME`.
`node tools/server.mjs <mapp> <port>` är en provserver som skiljer på stora och små bokstäver, som de flesta webbhotell.

Undersökningsverktyg (körs från repots rot med `tools/.venv/bin/python`): `tools/survey.py` (vad varje fil innehåller),
`tools/extract_misc.py` (texter, flash, ljud var för sig), `tools/score.py`, `tools/sheet.py` (kontaktark), `tools/vst_to_json.py`.

## Lägga upp ändringar på GitHub

Bara egen kod och verktyg får läggas upp. `.gitignore` stänger ute spelets filer, men kontrollera ändå med `git status`
före varje commit. Tvinga aldrig in något med `git add -f`, och lägg inte upp skärmbilder från spelet.
