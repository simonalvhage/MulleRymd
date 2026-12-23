# Mulle Meck: Upptäck rymden, webbport

Bygger en webbversion av spelet (2004, Director MX 2004) från användarens egen skiva. Skriv på svenska, enkelt.
Läs `GUIDE.md` för hur delarna hänger ihop och `docs/TEKNIK.md` före ändringar i `web/src/runtime` eller `tools/`.

## Kommandon
- `python3 bygg.py skiva.iso` bygger allt. `python3 bygg.py` fortsätter eller bygger om det som ändrats. `--spela`, `--kontrollera`, `--rent`.
- I `web/`: `npm run dev` (port 5199), `npm run check`, `npm test`, `npm run build`. Kör inte check och build samtidigt.
- Robotprov: `web/tools/rundtur.mjs` och `handelser.mjs` via `smoke.mjs`, se `GUIDE.md`.

## Regler
- **Spelets material får aldrig in i Git eller till någon tjänst.** Det gäller `original/`, `extracted/`, `web/public/`, `web/src/generated/`, `web/dist/`
  och skärmbilder. Översatta skript räknas som spelets material. Använd inte `git add -f`. Granska `git status` före varje commit.
- Crack-filer och kopieringsskydd används inte.
- Spelreglerna är originalets. Laga ersättaren (`web/src/runtime`), översättaren (`web/src/lingo`) eller verktygen, aldrig genererade filer.
- Bygget ska ge samma resultat för alla. Efter en ändring: `python3 bygg.py --kontrollera`. Är skillnaden avsiktlig, skriv nytt facit med
  `tools/.venv/bin/python tools/facit.py --skriv` och säg exakt vad som ändrades.
- Allt som behövs för bygget ska ligga i ett skript som `bygg.py` kör. Ett kommando som bara körs för hand i terminalen går förlorat.
- "Inga skriptfel" betyder inte att det fungerar. Händelser som fastnar tyst var de värsta felen. Kontrollera att spelet kommer vidare och titta på bilderna.
- Säg vad som är provat och inte. Skriv nya lärdomar i `docs/TEKNIK.md`.
