# Folge dem Stern – Weihnachtsweg Dackenheim

Kleine Web-App (PWA) zum Weihnachtsweg in Dackenheim: Karte mit den 7 Stationen,
eigener GPS-Standort, Infos zu jeder Station und Fortschrittsanzeige.
Reines HTML, CSS und JavaScript – kein Build-Schritt nötig.

## Veröffentlichen mit GitHub Pages

1. Alle Dateien aus diesem Ordner in das Repository hochladen (oberste Ebene oder Ordner `docs/`).
2. Im Repository: **Settings → Pages → Build and deployment → Source: Deploy from a branch**,
   Branch `main` und Ordner `/ (root)` (bzw. `/docs`) wählen, speichern.
3. Nach ein bis zwei Minuten ist die App unter `https://<benutzername>.github.io/<repository>/` erreichbar.

GPS funktioniert nur über HTTPS – GitHub Pages liefert das automatisch.

## Auf dem Handy installieren

- **iPhone (Safari):** Teilen → „Zum Home-Bildschirm“.
- **Android (Chrome):** Menü ⋮ → „App installieren“ bzw. „Zum Startbildschirm hinzufügen“.

Nach dem ersten Öffnen funktioniert die Karte auch ohne Internet.

## Inhalte ändern

- Texte der Stationen: oben in `app.js` im Array `STATIONS`.
- Weg und Positionen der Stationen: `data/route.json` (Koordinaten als `[Längengrad, Breitengrad]`).
- Nach Änderungen in `sw.js` die Versionsnummer `CACHE = 'sternenweg-v1'` hochzählen, damit Handys die neue Version laden.

## Druckvorlagen

Im Ordner `druck/` liegen die Karten als PDF (A4 mit 2× A5 und einzelnes A5).

## Quellen und Lizenzen

- Kartendaten: © OpenStreetMap-Mitwirkende, Open Database License (ODbL) – https://www.openstreetmap.org/copyright
- Karte: Leaflet 1.9.4 (BSD-2-Clause), siehe `vendor/leaflet/LICENSE`
- Schriften: Gilda Display und Poppins (SIL Open Font License), siehe `fonts/`
