# Jellyfin-Anbindung

Geza nimmt Sichtungen aus Jellyfin über das Plugin [jellyfin-plugin-webhook](https://github.com/jellyfin/jellyfin-plugin-webhook) entgegen, zeigt laufende Jellyfin-Wiedergaben bei „Now Playing“ an und kann den Gesehen-Status zwischen Plex und Jellyfin weitergeben. Geza ist dabei die zentrale Stelle: Plex und Jellyfin sprechen nie direkt miteinander.

Die Anbindung gilt für **genau einen Jellyfin-Benutzer** (Filme und Episoden). Ereignisse anderer Benutzer werden verworfen.

## Einrichtung

1. In Jellyfin unter **Dashboard → API-Schlüssel** einen Schlüssel für Geza anlegen.
2. In Geza unter **Admin → Jellyfin** URL, API-Key und Benutzer eintragen. **Verbindung testen** prüft die Zugangsdaten und füllt die Benutzerauswahl (die Benutzer-ID wird so nicht von Hand gesucht). Danach **Jellyfin speichern**.
3. **Webhook-Secret generieren** und die angezeigte Webhook-Adresse kopieren. Sie enthält das Secret und gehört nur dir.
4. In Jellyfin das Plugin „Webhook“ installieren (Dashboard → Plugins → Katalog) und ein **Generic Destination** anlegen:
   - Webhook URL: die Adresse aus Geza
   - Notification Type: **Playback Stop** und **User Data Saved**
   - User Filter: dein Benutzer, Item Type: **Movies** und **Episodes**
   - „Send All Properties“ aus, Template wie in Geza angezeigt (Content-Type `application/json`)

Das Template enthält bewusst nur Kennungen und keine Freitextfelder. Titel, Provider-IDs, Serie, Staffel und Episode holt Geza selbst über die Jellyfin-API, daher sind URL und API-Key nötig.

## Was als Sichtung zählt

| Jellyfin-Ereignis                                                                             | Ergebnis in Geza                                                        |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Playback Stop mit `PlayedToCompletion`                                                        | neue Sichtung mit Empfangszeit                                          |
| User Data Saved mit `SaveReason = TogglePlayed` und `Played` (manuell „als gesehen markiert“) | neue Sichtung, **nur wenn Geza den Titel noch nicht als gesehen kennt** |
| alles andere (Fortschritt, Bewertung, Import …)                                               | ignoriert                                                               |

„User Data Saved“ wird von Jellyfin auch während der Wiedergabe gesendet; deshalb zählt nur die ausdrückliche Markierung. Eine Sichtung innerhalb von 15 Minuten nach einer vorhandenen (etwa aus Plex) wird nicht doppelt angelegt. Unbekannte Titel legt Geza über ihre TMDB-/IMDb-/TVDB-IDs an und reichert sie wie gewohnt an; Episoden werden über Serie, Staffel- und Episodennummer zugeordnet. Mehrdeutige oder widersprüchliche IDs führen wie bei Plex zu einem fehlgeschlagenen Auftrag, der im Aufgabenprotokoll sichtbar ist.

## Weitergabe zwischen Plex und Jellyfin

- **Jellyfin → Plex:** Nach einer neuen Jellyfin-Sichtung wird der Plex-Eintrag als gesehen markiert. Das nutzt die vorhandene Funktion „Gesehen-Status aus Geza in Plex wiederherstellen“ (Admin → Verbindungen) und ist ausgeschaltet, solange diese Option aus ist.
- **Plex → Jellyfin:** Option „Sichtungen aus Geza und Plex in Jellyfin als gesehen markieren“ unter Admin → Jellyfin. Nach einer manuellen Sichtung in Geza oder einer neuen Plex-Sichtung (Webhook, Sicherheitsabgleich oder Bibliotheksscan) markiert Geza den Titel in Jellyfin mit dem Sichtungsdatum, falls er dort noch nicht als gesehen gilt.

Beide Richtungen setzen nur den Status. Eine Markierung, die Geza selbst gesetzt hat, erzeugt in der Gegenrichtung keine weitere Sichtung: Das „als gesehen markiert“-Echo wird nicht als neue Sichtung gezählt, und Plex-Echos der Wiederherstellung werden bereits unterdrückt. „Ungesehen“ wird nie übertragen, und nichts im Tagebuch wird gelöscht.

## Erster Abgleich: Jellyfin auf Gezas Stand bringen

**Admin → Jellyfin → Abgleich jetzt starten** markiert alle Filme und Episoden, die Geza als gesehen kennt (Anschauereignisse, aber auch Trakt-Importe ohne Datum und Plex-„gesehen“-Markierungen), in Jellyfin als gesehen – mit dem letzten bekannten Datum. Schon gesehene Titel bleiben unverändert, nichts wird zurückgesetzt, der Abgleich lässt sich beliebig wiederholen. Titel, die in Jellyfin nicht vorkommen oder sich nicht über IDs bzw. Staffel/Episode zuordnen lassen, werden im Aufgabenprotokoll aufgeführt (jeweils die ersten 50). Bei zehn Fehlern in Folge bricht der Lauf ab.

## Now Playing

Die Home-Seite fragt Plex und Jellyfin getrennt ab. Jede Sitzung erscheint als eigene Karte mit Quellenangabe und farbiger Kante (Plex gelb, Jellyfin violett). Ist ein Dienst nicht erreichbar, bleiben die Karten des anderen sichtbar. Nur Sitzungen des eingetragenen Jellyfin-Benutzers werden gezeigt. Katalogtreffer liefern Link und Cover; sonst lädt eine admin-geschützte Route das Jellyfin-Cover, ohne den API-Key weiterzugeben.

## Sicherheit und Betrieb

- Der API-Key wird wie alle Zugangsdaten verschlüsselt gespeichert; Webhook-Adressen werden in Logs geschwärzt.
- Webhook-Secret werden bei einem Serverumzug nicht exportiert; nach der Wiederherstellung wird ein neues erzeugt und muss im Plugin eingetragen werden.
- Im Demomodus ist die Anbindung deaktiviert.
- Aufträge: `jellyfin` (Webhook-Ereignis), `jellyfin-push` (Plex → Jellyfin), `jellyfin-sync` (Abgleich). Der Webhook-Empfang erscheint im Ereignisprotokoll unter der Quelle `jellyfin-webhook`.
- Zum Markieren nutzt Geza `POST /UserPlayedItems/{id}` und fällt bei älteren Servern auf `POST /Users/{userId}/PlayedItems/{id}` zurück.

## Prüfung

```sh
npm run test:unit        # u. a. tests/jellyfin.test.ts
npm run test:jellyfin    # scripts/jellyfin-check.ts, benötigt DATABASE_URL
```

`test:jellyfin` legt eine temporäre Datenbank sowie Fake-Server für Jellyfin und Plex an und prüft Webhook-Verarbeitung, Duplikat- und Echoschutz, beide Weitergaberichtungen und den ersten Abgleich.
