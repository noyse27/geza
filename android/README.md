# Geza für Android

Schnelle Katalogsuche in der eigenen Geza-Instanz. Die App liest nur; geändert wird in Geza selbst.

- Suche nach Filmen, Serien und Personen (Besetzung, Regie)
- Karten mit Sternen, letzten Anschauungen, Reviews und Bucketlisten-Status
- Glocke mit den neuesten Kommentaren und Reaktionen; ein Tipp öffnet die Karte beim Review

Benachrichtigungen im Hintergrund gibt es nicht: Die Glocke aktualisiert sich beim Öffnen der Suche.

## Voraussetzungen

Eine Geza-Instanz mit der App-Schnittstelle (Migration `033_app_tokens.sql`) und Android 8 oder neuer.
Außerhalb des Heimnetzes ist HTTPS Pflicht.

## Bauen und installieren

```powershell
./gradlew testDebugUnitTest assembleDebug
```

Das APK liegt unter `app/build/outputs/apk/debug/app-debug.apk`.

## Anmeldung

Server-Adresse, Benutzername und Passwort des Geza-Admins eingeben. Die App speichert nicht das Passwort,
sondern ein Token, das ausschließlich die lesenden Endpunkte unter `/api/app/` öffnet. „Abmelden“ widerruft es;
nach 180 Tagen ohne Nutzung verfällt es. Bei verlorenem Gerät lassen sich alle Tokens in der Datenbank löschen:

```sh
docker compose exec db psql -U geza -d geza -c "DELETE FROM app_tokens"
```
