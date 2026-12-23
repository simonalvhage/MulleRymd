# Upptäck rymden med Mulle Meck, i webbläsaren

Verktyg som bygger en webbversion av **Upptäck rymden med Mulle Meck** (2004) från **din egen skiva**.
Resultatet är en mapp med html, javascript och filer som spelas i en vanlig webbläsare, utan Windows och utan Director.

**Inget av spelet finns i det här repot.** Du behöver en egen skiva eller en ISO-fil av den. Bilder, ljud, filmer och
spelets översatta skript skapas på din dator och ska stanna där.

*In English: tools that build a browser version of the Swedish 2004 game from your own Windows disc. No game files are
included. Run `python3 bygg.py your-disc.iso`, then `python3 bygg.py --spela`.*

## Gör så här

**1. Installera programmen som behövs** (Mac med [Homebrew](https://brew.sh)):

```sh
brew install cmake ninja boost mpg123 unshield ffmpeg node python
```

Python 3.12+ och Node 20.19+ eller 22.12+ krävs. Räkna med 2 GB ledigt utrymme.

**2. Hämta repot och bygg från din skiva:**

```sh
git clone <adressen till repot> mullerymd-web
cd mullerymd-web
python3 bygg.py ~/Downloads/mullerymd.iso
```

Du kan ange en ISO-fil, en monterad skiva (`/Volumes/...`) eller en mapp med skivans innehåll. Bygget tog under en minut
på en nyare Mac. Avbryts det fortsätter `python3 bygg.py` där det slutade.

**3. Spela:**

```sh
python3 bygg.py --spela
```

**4. Lägg det på ett webbhotell (om du vill):** ladda upp innehållet i `web/dist`. Det fungerar i en undermapp och kräver
ingen serverkod. Spelet är upphovsrättsskyddat, så lösenordsskydda mappen. Sparade spel ligger i webbläsaren hos den som spelar.

## Blir resultatet likadant?

Ja, och det kontrolleras. Sist i bygget jämförs skivan och resultatet med `tools/facit.json`, som innehåller checksummor
från versionen som är provspelad. Stämmer allt står det "identiskt med facit". Kör kontrollen igen med
`python3 bygg.py --kontrollera`.

- **Rätt skiva:** Windows-skivan, svensk utgåva. Mac-skivan saknar de lösa ljudfilerna och går inte att använda.
- **En annan utgåva** ger en lista över filer som skiljer. Bygget fortsätter, men resultatet är oprovat.
- **Kopieringsskyddet** (SafeDisc) sitter bara på exe-filen, som inte används.
- **.bin/.cue** måste först göras om till .iso.

## Vad är provat?

| | |
|---|---|
| Mac med Apple-processor | Hela bygget, från ISO till spel |
| Linux | Ska fungera, men är **inte provat**. Paketnamnen visas om något saknas |
| Windows | Inte provat. Använd WSL och följ Linux |
| Spelet | Alla platser, alla 16 minispel och 767 händelsegrenar är körda av en robot. Landningarna och asteroidfältet är provspelade |
| Jämfört med originalet i Windows | Nej |

Kända luckor: platsen Theatre pekar på en fil som inte finns på skivan, och 13 repliker saknas redan i originalet.

## Läs mer

- [GUIDE.md](GUIDE.md): hur allt hänger ihop, steg för steg, och hur man felsöker.
- [docs/TEKNIK.md](docs/TEKNIK.md): filformaten, Directors regler och alla fel som är lösta.
- [docs/NYTT-SPEL.md](docs/NYTT-SPEL.md): använd verktygen till ett annat gammalt spel.
- [CLAUDE.md](CLAUDE.md): instruktioner för Claude Code.

## Tack till

[ProjectorRays](https://github.com/ProjectorRays/ProjectorRays) (MPL 2.0) dekompilerar Director-filerna och hämtas av bygget.
[ScummVM](https://www.scummvm.org) har dokumenterat Directors inbyggda paletter. [three.js](https://threejs.org) ritar 3D-delarna.

Projektet har ingen koppling till Levande Böcker, Pan Vision eller andra rättighetshavare till Mulle Meck.
