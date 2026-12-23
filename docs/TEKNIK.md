# Teknik: filformat, Directors regler och lösta fel

Det här är det som var dyrast att ta reda på. Slutsatser som inte bygger på dokumentation är märkta *(slutsats)*.

## Fel som är lösta, och var lösningen sitter

| Fel | Orsak | Lösning |
|---|---|---|
| Bilkartan blinkade | Rutor på halva pixlar gav glipor, och rutor laddades först när de syntes | `sprite.ts` ritar på hela pixlar, `preloadNearTiles` i `director.ts` |
| Introt med Levande Böcker hackade | 79 bilder hämtades en och en när de skulle visas | `warmScore` i `director.ts` laddar i förväg; filmen väntar högst 8 s |
| Muspekaren saknades i startmenyn | Systemets pekare doldes innan spelets ritades | Klassen `egenpekare` sätts bara när spelets pekare ritas |
| Muspekaren försvann i omgångar | Pekaren räknades som oanvänd och bilden frigjordes | `drawCursor` i `sprite.ts` markerar den som använd |
| Svart skärm efter avsluta och starta om | Förra omgången låg kvar i minnet | Sidan laddas om när sparningen är klar (`main.ts`) |
| Flaskposten syntes inte och spelet stod still | Flash-animationer som spelar sig själva stegades aldrig | Flaggorna `plays` och `loop` ur medlemmens spec |
| Varje landning blev en krasch | Berget krockade med sin rektangel | `intersects` använder konturen för matte-ink *(slutsats)* |
| Parabolspelet startade inte | `value("x" & i)` såg inte anroparens variabler | Kodgeneratorn skickar med dem |
| Svarta scener | Skräp i alfakanalen | Alfa används bara om useAlpha är satt |
| Brus i vissa ljud | Rå PCM är big-endian | `sndh` i `build_assets.py` |
| Rosa "Barnlandet" och frågetecken i startmenyn, fel färg på stjärnor, randigt hål i sandstormen på Mars | Directors inbyggda paletter ersattes med Mac-paletten | `BUILTIN` i `extract_bitmaps.py` |
| Eftertexternas sida 1 och 3 stod till vänster | Justeringen lästes från fel fält | `paragraphs` i `xmed.py` |
| Intro, outro och resfilmer saknades vid ombygge | Konverteringen till mp4 fanns inte i något skript | `build_video.py` |
| Skript kunde få annan ordning på en annan dator | Mappar lästes osorterade; första hanteraren med ett namn vinner | Sortering i `build-scripts.ts` |
| Trasiga sökvägar på webbhotell | Absoluta sökvägar, stora och små bokstäver | `--base=./`, provat med `server.mjs` |

## Källfilerna (Windows-skivan)

- `ToHD/Movies/*.dxr`, `*.cxt`: Director MX 2004, skyddade. `MulleScripts.cxt` är spelmotorn, `Graphics.cxt` de flesta bilderna.
- `ToHD/Sound/`: cirka 1 400 lösa ljudfiler. `ToHD/Data/Mulle.vst`: alla platser och händelser.
- `.swf`-filerna är intro, outro och rymdresor. `outro_a001v0.swf` ligger i `Movies/` på skivans översta nivå.
- `Data.cst` (spelarnas startdata) finns bara i `data1.cab`.
- `Car.dxr` och `car.cxt` skriver över varandra på Mac om de dekompileras till samma mapp.

## Spelets uppbyggnad

Spelet styrs av data: 49 platser ("plates") med händelser i `Mulle.vst`. En plats har `#Views` (bakgrund, knappar, ytor att släppa saker på)
och `#Events` (`#Trigger`, `#question` och `#Answers` med kommandorader som `talk`, `showPic`, `goPlate`, `startGame`).
`CEventExecutor` kör kommandona, `CGfxManager` ritar och `CPrioritizer` har kön av händelser.
Spelet börjar i filmen LbMenu (`#Next:"LBMenu"` i `MulleRymd.ini`).

## vList-formatet (.vst), big-endian u32

- Huvud på 92 byte. Symboltabell: `7, antal, 1`, sedan `0x103, längd med nollbyte, text` per symbol.
- `1` heltal · `2` symbol (index från 1) · `3`/`0x103` sträng i cp1252 · `6` flyttal 8 byte · `0x27` flyttal 4 byte
- `7` lista: antal, djup, element · `0x0a`/`0x10a` proplista: antal, djup, par · `0x3d` rect · `0x3e` point

## Directors filformat

- Skripttext är MacRoman. Medlemsnamn och texter är cp1252.
- **Bitmap-spec:** byte 22 bit 0x10 = useAlpha. Har bilden useAlpha men ingen ALFA-del ligger alfa i kanal 0. Byte 23 = färgdjup.
- **Paletter:** byte 24–27 är bildbank och palett. Över 0 = palettmedlem. Annars inbyggd, lagrad som Directors nummer + 1:
  0 = Mac, −2 = gråskala, −101 = Windows (Director 5 och senare).
- **Text (XMED):** avsnitt 2 text, 4 stilbyten, 5 styckebyten, 6 stilar, 7 styckemallar, 8 typsnitt. En styckemall är 54 fält plus 4 per tabb
  (fält 29 = antal tabbar). Fält 0 är justeringen: 0 vänster, 1 mitten, 2 höger. Fält 20 är bara en räknare.
- **Flash-medlem**, spec efter `FLSH`: ord 16 = spelar själv, ord 19 = slingar. Figurerna har 0 och stegas av skript.
- **Ljud utan mp3** (sndH/sndS): rå PCM, 16 bitar big-endian.
- **Score (VWSC version 13):** 1006 kanaler à 48 byte, lagrade som ändringar. Kanal 0 = skript, 1 = tempo (byte 6 med tecken: under 0 vänta sekunder,
  −128 vänta på klick), 3 = ljud, 6 och uppåt = sprites. Ink-byte bit 0x80 = sträckt till scorens storlek. Detaljer i `export_scores.py`.

## Directors regler som avgjorde

- `go(1, "film")` byter film direkt: `prepareMovie` körs innan `go` returnerar.
- VOID är mindre än alla tal vid `<`, `>` och `>=`, men `VOID <= 0` är sant. En tom lista jämförs som 0.
- Bara sprites med skript tar emot musklick. `prepareFrame` och `enterFrame` skickas varje bildruta.
- `puppet = 0` lämnar tillbaka kanalen till scoren (ink 36, medlemmen Dummy).
- Matte (ink 8) krockar med sin kontur, andra med rektangeln.
- Shockwave 3D: plan 1×1 med framsidan mot −z, klot med radie 25, `translate`/`rotate` gäller `#self`, Euler-ordning som three.js `ZYX`, kamerans fov 34,516.
  3D-medlemmarna är tomma, eftersom världarna byggs i kod.
- Havok: bara Initialize, shutDown, step, gravity, make*RigidBody, rigidBody, registerInterest, deleteRigidBody och kropparnas läge och fart används.
  Krafterna i `havok.ts` är uppskattade, men svårigheten är godkänd vid provspelning. Ändra dem inte utan anledning.

## Webbläsaren

- Ljud kräver ett klick, därav Starta-knappen.
- Typsnitten är datorns egna (Verdana, Arial), inte skivans. Text kan därför se lite olika ut på olika datorer.
- Sparade spel ligger i IndexedDB `mulle-rymden` och hör till adressen. Byter du port eller domän syns de inte.

## Kända falsklarm i händelseprovet

- Att gå in på samma plats igen (Houston → Houston), och två resor som startas samtidigt.
- `NÅDDES INTE` för ListDialog, som väljs i tur och ordning, och grenar som inte går att nå i spel (Daisy innan uppdrag 1 är givet).
- Erik `S_Wait` i `CheckGotWoodbox` väntar på en animation som slingar. Originalets skript gör likadant.

## Kvar

- Inget är jämfört med originalet i en virtuell maskin.
- Theatre pekar på `Theatre.dxr`, som inte finns på skivan. `newMesh` saknas i ersättaren men används bara av död kod.
