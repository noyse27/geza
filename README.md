# Geza

[![CI](https://github.com/noyse27/geza/actions/workflows/ci.yml/badge.svg)](https://github.com/noyse27/geza/actions/workflows/ci.yml)

Selbst gehostetes Film- und Serienportal: ein öffentlicher Katalog mit Bewertungen und Reviews und ein privates Anschautagebuch. Besucher stöbern, suchen und lesen ohne Anmeldung; nach dem Login siehst nur du das vollständige Tagebuch samt Statistik und Bearbeitung. Next.js, PostgreSQL und Docker Compose. Die Schrift Syne wird lokal ausgeliefert.

**Aktuelle Version: v1.10.0** · [Releases](https://github.com/noyse27/geza/releases) · [Changelog](#changelog)

## Funktionen im Überblick

| Bereich                    | Was Geza kann                                                                                                                                                                                                                      |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Katalog**                | Universalsuche, Detailseiten, [Sammlungen](#sammlungen-und-filmreihen) (Filmreihen, „Für Nerds“, Genres, FSK, Länder, Jahre, Bewertungen, Regie, Besetzung), [Serien mit Staffeln und vollständigem Episodenkatalog](#serien-staffeln-und-serienkatalog) |
| **Bewerten und schreiben** | Zehnerbewertung und Reviews je Film, Serie und Staffel; öffentliche Reviews unterstützen moderierte Kommentare und Reaktionen                                                                                                      |
| **Teilen**                 | Teilen-Button auf Admin-Detailseiten, [Link-Vorschau](#link-vorschau) mit Cover, Bewertung und Review-Teaser; [RSS-Feed „ABO“](#rss-feed-abo) für neue Bewertungen und Reviews                                                     |
| **Friends of Geza**        | [Befreundete Instanzen](#friends-of-geza) zeigen sich gegenseitig Bewertung und „Review vorhanden“                                                                                                                                 |
| **Tagebuch**               | Anschauereignisse, History, öffentliche Statistik, [Trakt-Import](#trakt-import), Plex-Webhook, [Jellyfin-Anbindung](#jellyfin) und [Now Playing](#metadaten-und-plex)                                                                                              |
| **Ordnung**                | [Bucketliste](#metadaten-und-plex) für Ungesehenes, [Rumpelkammer](#rumpelkammer) für Titel ohne Aktivität                                                                                                                         |
| **Andere Perspektiven**    | [Externe Reviews und Anbieterbewertungen](#externe-reviews-und-anbieterbewertungen) (TMDB, IMDb via Plex, Filmdienst, wortvogel.de, eigene Quellen)                                                                                |
| **Betrieb**                | [Android-App](android/README.md), [Demomodus](#demomodus), [Serverumzug und Sicherung](#sicherung-und-updates), [Hosting mit Sitemap](#hosting-und-google)                                                                       |

## Inhalt

[Bedienungsanleitung / Manual](docs/manual.md) · [Review-Anleitung](docs/reviews.md) · [Film- und Personenverweise in Reviews](#film--und-personenverweise-in-reviews)

[Lokal starten](#lokal-starten) · [Demomodus](#demomodus) · [Sichtbarkeit](#sichtbarkeit) · [Sammlungen](#sammlungen-und-filmreihen) · [Serien und Staffeln](#serien-staffeln-und-serienkatalog) · [Link-Vorschau](#link-vorschau) · [RSS-Feed](#rss-feed-abo) · [Friends of Geza](#friends-of-geza) · [Rumpelkammer](#rumpelkammer) · [Trakt-Import](#trakt-import) · [Metadaten und Plex](#metadaten-und-plex) · [Externe Reviews](#externe-reviews-und-anbieterbewertungen) · [Hosting](#hosting-und-google) · [Sicherung](#sicherung-und-updates) · [Prüfungen](#prüfungen) · [Changelog](#changelog)

## Lokal starten

Voraussetzung: Docker mit Compose. Kein separates Node.js oder PostgreSQL erforderlich.

```powershell
# Windows, im Projektordner
./setup.ps1
```

```sh
# Linux / macOS
sh setup.sh
```

Die Skripte erzeugen `.env` mit zufälligen Zugangsdaten und bauen das Image. Vorhandene Einstellungen
bleiben erhalten. Ohne vorhandenes Admin-Konto zeigt Geza beim ersten Start automatisch die Auswahl
„Neu einrichten“ oder „Geza wiederherstellen“. Danach ist diese Einrichtung gesperrt und `/login` ist die normale Anmeldung.

- Anwendung: <http://localhost:3080>
- Erster Admin und Anmeldung: <http://localhost:3080/login>
- Provider-Zugänge: nach Anmeldung unter **Admin**

Die lokale App ist nur an `127.0.0.1` gebunden. Der Datenbankport ist im normalen Betrieb geschlossen; `compose.dev.yaml` stellt bei Bedarf PostgreSQL auf `127.0.0.1:5439` bereit.

## Demomodus

Seit **v1.2.0** lässt sich Geza als öffentliche Demo für die eigene Website installieren:

```powershell
# Windows
./setup.ps1 -Mode demo
```

```sh
# Linux / macOS
sh setup.sh demo
```

|                                     | Produktion                           | Demo                                            |
| ----------------------------------- | ------------------------------------ | ----------------------------------------------- |
| Installation                        | `./setup.ps1` / `sh setup.sh`        | `./setup.ps1 -Mode demo` / `sh setup.sh demo`   |
| Lokale Adresse                      | `http://localhost:3080`              | `http://localhost:3081`                         |
| Konfiguration                       | `.env`                               | `.env.demo`                                     |
| Adminzugang                         | Bei der Einrichtung selbst festlegen | **admin / admin**                               |
| Ausgangsdaten                       | Leer oder eigene Wiederherstellung   | Automatisch aus [demo.geza](demo.geza)          |
| Trakt-Upload                        | Import                               | Vorschau ohne Datenbankänderung                 |
| Provider und Geza-Wiederherstellung | Verfügbar                            | Gesperrt; Verbindungen zeigen Fantasieschlüssel |
| Zurücksetzen                        | Kein automatischer Reset             | Standardmäßig alle 60 Minuten                   |

Die Demo verwendet eine eigene Datenbank und zwölf Medieneinträge mit lokalen Film- und Seriencovern sowie erfundene Bewertungen, Reviews und drei offene Scrobbles zur Nachpflege. Reviews, Bewertungen und Bearbeitung können ausprobiert werden. Alle Besucher teilen denselben Datenbestand; beim Reset verschwinden Änderungen und Anmeldungen. Bitte keine persönlichen Daten eingeben.

Demo und Produktion immer getrennt installieren. Für die Website `PUBLIC_URL` in `.env.demo` setzen; iframe-Einbettung lässt sich mit `DEMO_FRAME_ANCESTORS` auf die eigene Domain beschränken. Details zu Hosting, Reset, Uploadlimits und Tests stehen in [Installation und Website-Einbindung](docs/demo.md).

## Sichtbarkeit

**Öffentlich:** Katalog, Suche, Sammlungen, Detailseiten, Zehnerbewertungen, Reviews, Kommentare, Reaktionen, Statistik, RSS-Feed und die Bewertungsauskunft für befreundete Instanzen (ohne Review-Text). Neue und importierte Reviews sind standardmäßig öffentlich; ein Review kann im Editor bewusst als Entwurf gespeichert werden. Die History zeigt ohne Login nur Anschauereignisse mit mindestens einer Bewertung oder einem öffentlichen Review; alle anderen Einträge sind ausgeblendet.

**Nach Login:** Alle Anschauereignisse ohne Filterung, Home, Data, Bearbeitung, Export sowie Kommentar-Moderation und die zentrale Konfiguration. Ein erneuter Import behält die bestehende Review-Sichtbarkeit bei.

Öffentliche Reviews können mit sechs Symbolen ohne Namens- oder E-Mail-Angabe bewertet werden. Textkommentare benötigen Name und E-Mail-Adresse; die Website ist optional. Neue Absender werden zunächst moderiert und nach der im Adminbereich festgelegten Anzahl freigegebener Beiträge automatisch veröffentlicht. Honeypot, Zeitprüfung, Ratenbegrenzung sowie pseudonyme Browser- und Netzwerkmerkmale erschweren Spam. Kommentare, Reaktionen und der nötige Browser-Cookie lassen sich zentral unter **Admin** deaktivieren.

Die öffentliche Statistik zeigt unter anderem die meistaufgerufenen, meistkommentierten und am häufigsten mit Reaktionen versehenen Filmseiten. Aufrufe werden ohne Analyse-Cookie täglich pro Titel und pseudonymer Browser-/Netzwerkkombination entdoppelt. Die dafür verwendeten HMAC-Werte werden nach spätestens 48 Stunden gelöscht; dauerhaft bleiben nur Summen. Betreiber- und Hostingangaben für die eigene Datenschutzseite werden zentral im Adminbereich gepflegt.

## Film- und Personenverweise in Reviews

Beim Schreiben eines Reviews lassen sich Filme, Regisseure und Darsteller aus dem eigenen Geza-Katalog auswählen:

| Eingabe            | Sucht nach                  | Im gespeicherten Review               |
| ------------------ | --------------------------- | ------------------------------------- |
| `@mHellraiser`     | Filmtitel und Originaltitel | Anklickbarer Titel zur Geza-Filmseite |
| `@rTony Randel`    | Regisseuren                 | Unterstrichener Name mit Filmvorschau |
| `@aSophie Marceau` | Darstellern                 | Unterstrichener Name mit Filmvorschau |

Ab zwei Suchzeichen hinter dem Kürzel erscheinen bis zu sechs Treffer am Cursor. Mit Pfeiltasten und Enter oder per Klick auswählen; Escape schließt die Liste. Nach der Auswahl bleibt nur der lesbare Titel oder Name im Text. Beim Darüberfahren über einen Personenverweis, auf dem Handy per Tippen, erscheinen bis zu fünf Filme der Person in der ausgewählten Rolle, nach Geza-Bewertung sortiert.

Die Suche verwendet ausschließlich den lokalen Katalog, startet nach einer kurzen Tipppause und speichert Ergebnisse zwischen. Migration **025** ergänzt Suchindizes für Filmtitel. Personen werden über die vorhandenen Namen in Regie und Besetzung zugeordnet, Filme über ihre Datensatz-ID.

Die [Review-Anleitung](docs/reviews.md) beschreibt das Schreiben, Verknüpfen und Bearbeiten Schritt für Schritt.

## Sammlungen und Filmreihen

Unter **Sammlungen** führen Kacheln für **Filmreihen, Genres, FSK, Länder, Erscheinungsjahre, GEZA-Bewertungen und „Für Nerds“** zu Unterkacheln mit Filmanzahlen. „Für Nerds“ steht am Ende der Übersicht und enthält frei benannte Speziallisten. Ein Klick öffnet die entsprechende Filmliste. Jahr, Altersfreigabe, Länder, Genres, GEZA-Bewertung und Filmreihe sind auch auf der Detailseite direkt anklickbar.

Im Dialog **Details bearbeiten** kann ein Film einer Filmreihe und bis zu zwei Speziallisten zugeordnet werden. Beide Listentypen besitzen eine eigene Reihenfolge. Unter **Admin → Wartung Listen** lassen sich Filmreihen und Speziallisten durchsuchen, löschen oder nach Bestätigung ineinander umwandeln; bestehende Filmzuordnungen bleiben bei der Umwandlung erhalten.

Die Listen zeigen **50 Filme pro Seite**. Mit „Weitere 50“ und „Vorherige 50“ sind alle Treffer erreichbar; Suche und Sortierung gelten für die gesamte ausgewählte Sammlung. Jeder Film erscheint einmal, unabhängig von seinen Anschauereignissen. Filmreihen verwenden standardmäßig ihre gespeicherte Reihenfolge, die Admins weiterhin bearbeiten können.

Ein Film aus einer Sammlung öffnet seine vollständigen Details **im Modal**, einschließlich Reviews und der nach Login verfügbaren Bearbeitung. Beim Schließen bleiben Suche, Sortierung und Scrollposition erhalten. „Vorheriger“ und „Nächster“ wechseln innerhalb der aktuellen Ergebnisseite. Ein Kategorienklick im Modal führt zur neuen Sammlung; Browser-Zurück führt zur vorherigen Liste. „Detailseite öffnen“ sowie ein direkt aufgerufener oder neu geladener Filmlink öffnen die normale Detailseite.

Ergebnisse stammen aus der lokalen Datenbank und warten nicht auf externe Anbieter. Migration **011** ergänzt passende Indizes; vollständige Details werden erst beim Öffnen geladen. Änderungen im Modal aktualisieren anschließend die Liste und deren Anzahl. Technische Hinweise und Testmessungen stehen in [Sammlungen](docs/sammlungen.md).

## Serien, Staffeln und Serienkatalog

Auf Serien- und Staffelseiten wechselt die Auswahl unter dem Cover zwischen der gesamten Serie und ihren bekannten Staffeln, numerisch sortiert. Der Staffellink einer Episode öffnet direkt die zugehörige Staffel. Jede Staffel hat eigene Bewertungen und Reviews (sie bleiben an die Staffel gebunden) sowie darunter ihre Episodenliste; die Seite nennt Serienname und Staffelnummer. Fehlt ein Staffelcover, erscheint das Seriencover. Migration 020 ergänzt fehlende Staffeldatensätze aus vorhandenen Episoden; neue Trakt-Importe, Plex-Ereignisse und Zuordnungskorrekturen legen sie künftig selbst an. Bewertungen, Reviews und Plex-Verfügbarkeit werden dabei nie von der Serie übernommen.

**Serienkatalog:** Ein TMDB-Abgleich ergänzt für Serien die vollständige Staffel- und Episodenstruktur, unabhängig von Plex-Verfügbarkeit und Gesehenstatus. Er wird atomar veröffentlicht und schützt manuelle Zuordnungen. Ohne TMDB-Zugang gilt alles nur für lokal bekannte Folgen; ein Abruffehler bricht ab, statt einen unvollständigen Katalog zu speichern.

**Gesamtsichtungen:** Beim Anlegen einer manuellen Serien- oder Staffelsichtung ist die Übertragung auf noch unbelegte Folgen vorausgewählt. Später erscheinende Folgen und bestehende Sichtungen bleiben ausgenommen. Folgen lassen sich direkt in der Staffelliste nachtragen; vorhandene Ereignisse können nachträglich auf fehlende Folgen angewendet werden. Gemeinsam ergänzte Sichtungen folgen Datumsänderungen und Löschungen ihres Ursprungsereignisses; individuell korrigierte Folgen lösen sich davon. Bewertungen und Reviews werden nicht vererbt. Migration 021 merkt bestehende Serien für den Worker vor; sie führt selbst keinen Netzwerkzugriff aus. Details: [Refactoring-Plan](docs/refactoring-import-plex.md).

## Link-Vorschau

Angemeldete Admins können eine Detailseite über **Teilen** neben den Bearbeitungsaktionen weitergeben. Unterstützt der Browser die Web-Share-API, öffnet Geza den nativen Systemdialog. Andernfalls kopiert der Button die aktuelle Detailadresse ohne Suchparameter oder Sprungmarke und bestätigt dies kurz mit „Link kopiert“. Der geteilte Link führt zur öffentlichen Ansicht; private Tagebuchdaten werden nicht in den Link oder die Vorschau aufgenommen.

Film- und Personenverweise werden im Share-Text als lesbare Namen ausgegeben. Facebook-/Meta-Abrufe und Facebooks In-App-Browser erhalten die Metadaten vollständig im HTML-Kopf; die übrigen von Next.js unterstützten Vorschau-Bots bleiben berücksichtigt. Welche Informationen Facebook in seiner App tatsächlich anzeigt und wie lange ältere Vorschauen zwischengespeichert bleiben, entscheidet weiterhin Facebook.

Detailseiten liefern Open-Graph- und Twitter-Karten für das Teilen: Der Share-Titel enthält Jahr, die vorhandene Geza-Bewertung als Punkte sowie Laufzeit und FSK. Die Beschreibung enthält weiterhin Sterne und einen Teaser des eigenen öffentlichen Reviews (160 Zeichen). Das Share-Bild im Format **1200 × 630** zeigt ein kleineres Cover sowie Titel, Filmdaten, Bewertung und einen Review-Auszug (bis zu 180 Zeichen) direkt im Bild. Dadurch bleiben die Informationen auch sichtbar, wenn eine App das Beschreibungsfeld ausblendet. Spoiler-Reviews und private Entwürfe werden nicht als Auszug verwendet; ersatzweise erscheint die Inhaltsangabe, als solche gekennzeichnet. Ohne Bewertung steht im Bild „Noch nicht bewertet“. Die Filmseite selbst bleibt unverändert. Voraussetzung ist eine gesetzte `PUBLIC_URL`, damit Bild und Kanonisierung absolute Adressen erhalten.

## RSS-Feed (ABO)

Öffentlich unter `/feed.xml` (Tab „ABO“ neben „Sammlungen“; nur mit gesetzter `PUBLIC_URL`, im Demomodus abgeschaltet). Der Feed nennt neue Bewertungen und Reviews live gepflegter Titel mit Cover, Sternen und vollständigem Review-Text samt Link zum Geza-Datensatz; Spoiler-Reviews sind gekennzeichnet. Aufgenommen werden Änderungen über die Admin-Oberfläche und den Plex-Webhook, nicht Trakt-Import, Rumpelkammer-Sammelaktionen, Entwürfe oder Bucketlisten-/Rumpel-Titel.

Eine **Karenzzeit** (Admin → Verbindungen → Feed-Karenzzeit, Standard 30 Minuten, 0 = sofort) fasst Änderungen zusammen: Wer eine Bewertung mehrfach ändert, erzeugt erst nach Ablauf der Karenz einen einzigen Eintrag mit dem letzten Stand; kehrt sie zum veröffentlichten Wert zurück, erscheint nichts. Änderungen an bereits veröffentlichten Titeln erscheinen als „Aktualisiert: …“ (bei Bewertungen mit „vorher n/10“). Die Feed-Tabelle `feed_entries` gehört nicht zum Serverumzug; nach einer Wiederherstellung beginnt der Feed leer.

## Friends of Geza

Befreundete Geza-Instanzen zeigen sich gegenseitig, ob sie zu einem Titel eine Bewertung oder ein Review haben. Auf der Detailseite erscheint ein Kästchen „Bei befreundeten Instanzen“ mit dem Nickname der Instanz (Link zu deren Datensatz), der Zehnerbewertung und – falls vorhanden – dem Hinweis „Review vorhanden“. Der Review-Text wird nie übertragen; Entwürfe, Bucketlisten- und Rumpel-Titel werden nicht beantwortet.

- **Verbinden:** Admin → Friends of Geza → Adresse der anderen Instanz eintragen und „Freundschaft beantragen“. Bei der anderen Instanz erscheint ein Hinweis am Admin-Link und eine Anfrage, die angenommen oder abgelehnt wird. Beim Annehmen überträgt die Instanz ihren Nickname und ein zufälliges gemeinsames Geheimnis; danach fragen sich beide Seiten mit diesem Geheimnis ab. „Beenden“ löst die Freundschaft bei beiden Seiten.
- **Nickname:** Admin → Verbindungen → Instanz-Nickname; bei der Ersteinrichtung optional abgefragt. Ohne Angabe gilt die Domain aus `PUBLIC_URL`.
- **Voraussetzungen:** `PUBLIC_URL` muss gesetzt sein; im Demomodus ist die Funktion abgeschaltet. Zuordnung über Medientyp plus TMDB- oder IMDb-ID (Filme und Serien, nicht Staffeln oder Episoden).
- **Sicherheit:** Anfragen anderer Instanzen werden erst nach einem Rückruf an die angegebene Adresse angenommen (kein Fälschen fremder Adressen). Ausgehende Verbindungen laufen nur über HTTPS, weisen private, lokale und Link-Local-Adressen auch beim Verbindungsaufbau ab, folgen keinen Weiterleitungen und sind auf 2–3 Sekunden und 64 KB begrenzt. Antworten werden 6 Stunden zwischengespeichert (Fehler 15 Minuten); eine langsame oder ausgefallene Freund-Instanz verzögert die Seite höchstens um zwei Sekunden. Für Heimnetz- oder Testbetrieb erlaubt `FEDERATION_ALLOW_PRIVATE=1` HTTP und private Adressen.
- **Umzug:** Freundschaften (`friend_instances`) gehören nicht zum Serverumzug, weil ihre Geheimnisse an das `SESSION_SECRET` der Installation gebunden sind; nach einer Wiederherstellung neu verbinden.

## Rumpelkammer

Die gemeinsame Einordnung trennt Herkunft, Sichtungsbelege, ausdrückliche Wünsche und aktuelle Plex-Verfügbarkeit. Ohne Aktivität oder Wunsch bleibt ein Titel in der **Rumpelkammer**. Sichtungen, Bewertungen, Reviews, manuelle Friend-Reviews, Filmreihen und Speziallisten begründen das **Archiv**; ungesehene Wünsche erscheinen auf der **Bucketliste**. Eine Serie kann im Archiv stehen und ihre ungesehene nächste Staffel auf der Bucketliste. Datenbank-Trigger berechnen die Zuordnung auch nach Sichtungskorrekturen neu. Rumpel-Titel sind öffentlich nicht erreichbar; als Admin bleiben sie bearbeitbar.

Typische Herkunft: reine `collection-*.json`-Einträge aus Trakt ohne Aktivität. Eine Collection oder Plex-ID beweist keine aktuelle Plex-Verfügbarkeit. Herkunft und Zuordnungsgrund stehen im Admin an jedem Titel. Unter **Admin → Rumpelkammer** (`/admin/rumpelkammer`) lassen sich Titel einzeln oder gesammelt bearbeiten:

- **Bearbeiten**: öffnet die Titelseite mit Editor. Nur Metadaten zu ändern lässt den Titel in der Rumpelkammer; eine Bewertung, ein Review oder eine Sichtung macht ihn zum Archiv-Eintrag.
- **Bewerten** (auch für die Auswahl): vergibt eine Bewertung, der Titel wandert ins Archiv.
- **In die Bucketliste verschieben**: als manuellen Wunsch bis zur Sichtung speichern. Auf der Titelseite lässt sich ein Titel ausdrücklich ausschließen oder wieder automatisch berücksichtigen. Ein ausgeschlossener Titel wird beim nächsten Scan nicht sofort erneut aufgenommen.
- **Löschen**: entfernt den Titel (bei Serien samt Staffeln und Episoden) und merkt ihn in `rumpel_deleted` vor. Trakt-Import und Plex-Scan legen ihn danach nicht erneut an. Die Sperre endet nur, wenn der Import zu diesem Titel wieder Sichtungen, Bewertungen oder Kommentare enthält (bzw. der Plex-Scan ihn als gesehen meldet). Auch das reguläre Löschen einer Waise über die Titelseite wird vorgemerkt. Die Vormerkungen sind Teil des Serverumzugs.

**Plex-Abgleich:** Ein gemeinsamer Lauf liest die ausgewählten Film-/Serienbibliotheken samt Episoden mit Vollständigkeitsprüfung und gleicht den gesamten Bestand ab. Erst danach werden Verfügbarkeit und Zuordnung zusammen veröffentlicht. Transport- und Vollständigkeitsfehler verhindern die Veröffentlichung. Fehlende Episodennummern werden aus Episoden-/Staffelmetadaten nachgeladen; Zahlen als Text werden akzeptiert. Bleibt eine Serie unklar, wird ihr bisheriger Stand einschließlich Prüfdatum erhalten und der übrige Bestand verarbeitet. Admin und Ereignisprotokoll weisen solche Serien aus. Der bisherige separate Lauf um 04:00 Uhr entfällt. Filter und Massenaktionen nutzen die zuletzt erfolgreich geprüfte Verfügbarkeit.

Alle Aktionen betreffen ausschließlich Titel, die gerade wirklich in der Rumpelkammer liegen; Archiv-Einträge werden serverseitig übersprungen.

## Trakt-Import

Nach der Anmeldung unter **Admin → Trakt-Export importieren** die ZIP-Datei aus dem Trakt-Export
hochladen. Geza entpackt die ZIP in ein temporäres Verzeichnis, übernimmt nur passende JSON-Dateien
für History, Gesehen-Zusammenfassungen, Watchlist, Bewertungen, Kommentare und Sammlung und entfernt die temporären Dateien danach wieder.

Plex muss nicht vorher eingerichtet sein. Ohne Plex werden reine Collection-Titel zunächst in die Rumpelkammer einsortiert; die Watchlist liefert ausdrückliche Wünsche. Optional lassen sich Collection-Titel als Wünsche übernehmen, ohne Verfügbarkeit zu behaupten. Mit eingerichteter Plex-Verbindung wird nach dem Import ein Abgleich eingeplant. Wird Plex später verbunden, geschieht derselbe Abgleich ohne erneuten Trakt-Import. Gesehen-Zusammenfassungen bleiben als Belege erhalten, ohne erfundene historische Sichtungsereignisse zu erzeugen.

Als CLI-Alternative den entpackten Export in `data/trakt-export-noyse` ablegen:

```sh
docker compose exec -T worker node --import tsx scripts/import.ts /imports/trakt-export-noyse
```

Importiert werden History, Bewertungen, Kommentare und Bibliotheksobjekte. Trakt-Ereignis-IDs verhindern doppelte Importe; Wiederholungen bleiben erhalten. UTC-Zeitstempel werden für Berlin angezeigt. Der Epoch-Platzhalter von 1970 bleibt als unbekannter Zeitpunkt mit Originalwert erhalten. Mehrdeutige externe IDs werden im Importbericht gemeldet und nicht automatisch zusammengeführt. Auch Kommentare mit `review: false` bleiben erhalten, Antworten sind gekennzeichnet.

Exporte, Zugangsdaten, Backups und lokale Protokolle sind von Git und Docker-Builds ausgeschlossen.

## Metadaten und Plex

Die private Home-Seite zeigt mit „Now Playing“ aktive Film- und Episodenwiedergaben des verbundenen Plex-Servers. Beim Öffnen der Home-Seite wird `/status/sessions` genau einmal abgefragt; weitere Plex-Abfragen erfolgen nur über den Aktualisieren-Button oben rechts am Wiedergabeblock. Die angezeigte Fortschritts- und Restzeit läuft lokal weiter. Der Block zeigt Titel, Staffel/Episode und während der Wiedergabe die geschätzte Endzeit in Berlin. Pausierte und puffernde Wiedergaben sind gekennzeichnet; mehrere Sitzungen erscheinen als einzelne Karten. Angezeigt werden alle aktiven Sitzungen des verbundenen Servers, ausschließlich nach Admin-Anmeldung. Ohne Wiedergabe, ohne Plex-Konfiguration oder bei Verbindungsfehlern bleibt der Block ausgeblendet und wird erst beim nächsten Aufruf der Home-Seite erneut geprüft. Eindeutige Katalogtreffer erhalten Detail-Link und vorhandenes Katalog-Cover; fehlt ein Katalog-Cover, verwendet ausschließlich dieser private Block das Plex-Cover als Fallback (bei Episoden bevorzugt das Serienposter). Das Bild wird über eine admin-geschützte Route ohne Weitergabe des Plex-Tokens geladen und nicht im Katalog gespeichert. Es sind weder neue Webhooks noch eine Migration erforderlich.

Auf Episoden- und Staffelseiten können angemeldete Admins über **Zuordnung korrigieren** eine vorhandene Serie suchen und Staffel sowie Episodennummer ändern. Cover, Jahr, Datensatz-ID und ein Link zur Serienansicht helfen bei gleichnamigen Treffern. Anschauereignisse, Bewertungen und Reviews bleiben am bisherigen Datensatz erhalten; erneute Trakt-Importe überschreiben die korrigierte Zuordnung nicht. Die Funktion führt keine doppelten Episoden zusammen.

Regressionstest mit einer automatisch angelegten und anschließend entfernten Testdatenbank: `node --import tsx scripts/assignment-check.ts` (benötigt `DATABASE_URL` und Berechtigung zum Anlegen einer Datenbank).

Unter **Admin → Verbindungen** den TMDB Read Access Token und optional TVDB API-Key/PIN eintragen. Geza verschlüsselt gespeicherte Zugangsdaten mit `SESSION_SECRET`. Leere Felder behalten bestehende Werte. Alternativ funktionieren die Umgebungsvariablen aus `.env.example`.

Danach **Fehlende Metadaten laden** wählen. Priorität je Feld: manuelle Korrektur → Plex → TVDB bei Serien → TMDB. Jüngste Anschauereignisse werden zuerst bearbeitet. Der Hintergrundprozess wiederholt Fehler; Suche und History warten nicht auf Provider. Cover stammen ausschließlich von TMDB, ersatzweise TVDB. Angepasste Plex-Cover werden weder importiert noch bei Webhooks übernommen; bereits importierte Plex-Cover werden durch Migration 007 entfernt und zur Neuanreicherung vorgemerkt.

### Plex verbinden

Die Anmeldung über Plex ist optional. Sie verbindet Geza mit deinem Medienserver. Für den Geza-Adminbereich verwendest du weiterhin deinen bisherigen Login.

1. Unter **Admin → Verbindungen** auf **Mit Plex verbinden** klicken.
2. Im neuen Fenster bei Plex anmelden und Geza den Zugriff erlauben. Falls der Browser das Fenster blockiert, den angezeigten Anmeldelink öffnen.
3. Zurück in Geza einen eigenen Plex-Server auswählen. Geza prüft die HTTPS-Verbindung und die Server-UUID, speichert die Zugangsdaten und startet den Bibliotheks-Scan.

Über **Verbindung testen** kannst du Konto, Server und beide IDs prüfen. Unter **Erweiterte Plex-Einstellungen · manuelle Einrichtung** kannst du URL, Token, Account-ID und Server-UUID auch selbst eintragen, etwa für eine interne Docker-Adresse.

**Bestehende Installationen** benötigen keine erneute Anmeldung. Beim nächsten Historienabgleich ermittelt Geza die lokale Account-ID automatisch und speichert die Zuordnung für diese Verbindung. Die bisherige Account-ID bleibt erhalten. Bei einem Serverwechsel prüfe die Bibliotheksauswahl und aktiviere die Wiederherstellung des Gesehen-Status bei Bedarf erneut.

### Plex-Webhooks

Bei der Plex-Anmeldung übernimmt Geza Account-ID und Server-UUID und erzeugt bei Bedarf ein Webhook-Geheimnis. Bei manueller Einrichtung diese Werte selbst setzen. In beiden Fällen die Adresse aus **Admin → Plex-Webhook** kopieren und in Plex als Webhook hinterlegen.

```text
https://<url>[:<port>]/api/plex/DEIN-WEBHOOK-GEHEIMNIS
```

Unterstützt sind `media.scrobble` und `media.rate`. `userRating` wird als 0–10 interpretiert; 0 entfernt die Bewertung. Ohne verlässlichen Ereigniszeitpunkt wird die Empfangszeit als geschätzt gekennzeichnet. Die tatsächlichen Payloads des eigenen Plex-Servers müssen bei der Einrichtung geprüft werden.

Unter **Admin → Ereignisprotokoll** (`/admin/logs`) stehen Webhook-Empfang und Ablehnungsgründe, Anbieterabfragen mit URL/HTTP-Status sowie Job-Ergebnisse und Wiederholungsversuche. Über die Anfrage-ID lässt sich ein Webhook bis zur Verarbeitung verfolgen. Filter und ältere Einträge sind verfügbar; zum Nachladen die Seite aktualisieren. Zugangsdaten, Cookies und vollständige Request-Bodies werden nicht gespeichert. Der Worker löscht stündlich Einträge, die älter als 14 Tage sind. Bei Datenbankausfällen schreibt der Logger ersatzweise in die Container-Konsole; deren Aufbewahrung richtet sich nach der Docker-Konfiguration. Anfragen, die Geza gar nicht erreichen, können hier nicht erscheinen. Bestehende alte Jobfehler erhalten nachträglich keine zusätzlichen Details.

Unter **Admin → Fehlerdiagnose** lässt sich die erweiterte Plex-Protokollierung für 1, 6 oder 24 Stunden aktivieren. Sie endet automatisch und ergänzt Plex-Abfragen um ihren Auslöser sowie bei „Now Playing“ um eine zufällige Browser-Instanz, damit mehrere offene Tabs erkennbar werden. Ein bereinigtes JSON-Diagnosepaket enthält das Ereignisprotokoll, Plex-Zugriffszahlen und zugehörige Auftragsläufe der letzten Stunden, aber keine Tokens, Secrets oder vollständigen Webhook-Inhalte.

### Gesehen-Status aus Geza in Plex wiederherstellen

Unter **Admin → Verbindungen** lässt sich **Gesehen-Status aus Geza in Plex wiederherstellen** einschalten und speichern (standardmäßig aus). Anschließend kann **Jetzt scannen** bereits verlorene Markierungen nachholen. Der tägliche Bibliotheks-Scan und das Webhook-Ereignis `library.new` stoßen weitere Abgleiche an. Ohne aktivierten täglichen Scan funktioniert weiterhin der manuelle Scan und der Auslöser über den Webhook.

Geza bleibt die Quelle: Existiert für einen Film oder eine einzelne Episode ein Anschauereignis in Geza, wird ein eindeutig zugeordneter, in Plex ungesehener Eintrag über die Plex-API als gesehen markiert. Das gilt auch für importierte Anschauereignisse ohne bekanntes Datum und mehrere Bibliothekskopien. Titel werden über ihre Medien-IDs zugeordnet, nicht über ihren Namen. Eine teilweise gesehene Serie wird niemals pauschal als vollständig gesehen markiert. Bloße Bewertungen oder Serienmarkierungen ersetzen kein Anschauereignis der konkreten Episode.

**Geza-Watched-Einträge werden dabei weder überschrieben noch gelöscht oder neu datiert.** Der Sync liest die Anschauhistorie ausschließlich. Auch ein manuelles „ungesehen“ in Plex wird beim nächsten Abgleich wieder auf „gesehen“ gesetzt, solange Geza ein Anschauereignis besitzt. Eine gewünschte Korrektur muss deshalb manuell in Geza erfolgen. Wiederhergestellt wird der Gesehen-Status, nicht das ursprüngliche Plex-Anschau-Datum oder die Anzahl der Wiedergaben.

URL, Token, Server-UUID und Account-ID müssen eingerichtet sein. Der Token bestimmt den Plex-Benutzer und muss zum selben Benutzer gehören, dessen Historie Geza führt; es findet kein Abgleich anderer Benutzer statt. Vorschauen senden keine Änderungen an Plex. Der Worker prüft vor jeder Wiederherstellung den Server, die aktuelle Medien-GUID und das weiterhin vorhandene Geza-Anschauereignis. Fehlgeschlagene Aufträge werden wiederholt und protokolliert. Unklare Zuordnungen und Einträge ohne Plex-GUID werden nicht automatisch wiederhergestellt. Im Demomodus bleibt die Funktion deaktiviert.

Die Markierung verwendet den auch von [Python PlexAPI verwendeten Scrobble-Endpunkt](https://python-plexapi.readthedocs.io/en/latest/_modules/plexapi/mixins/played_unplayed.html). Neue Bibliothekseinträge meldet Plex über [seine Webhooks](https://support.plex.tv/articles/115002267687-webhooks/).

**Neue Plex-Reviewtexte:** Ihre automatische Übernahme ist weiterhin offen, weil kein dokumentierter Review-Webhook vorliegt. Trakt-Reviews und in Geza geschriebene Reviews funktionieren unabhängig davon.

**Plex-Bibliotheks-Scan und Bucketliste:** Standardmäßig täglich um 03:00 Uhr (Europe/Berlin); Automatik und Stunde sind im Admin einstellbar. Gespeicherte frühere Einstellungen bleiben erhalten. Ungesehene vorhandene Filme und vollständig ungesehene Serien kommen auf die Bucketliste. Bei begonnenen Serien erscheinen nur vorhandene Staffeln ohne gesehene Episode, einschließlich Specials (Staffel 0). Teilweise vorhandene Staffeln zählen als vorhanden, leere Staffeln nicht. Trakt-/Geza-Sichtungen zählen mit; Bewertungen allein gelten nicht als gesehene Episode. Die Bibliotheksauswahl bestimmt, welche Bibliotheken gelesen und abgeglichen werden. Nicht ausgewählte Bibliotheken behalten ihren bisherigen Stand. Manuelle Wünsche bleiben bei Wegfall aus Plex erhalten; rein automatische Einträge werden nach vollständigem Abgleich neu zugeordnet, niemals gelöscht. Abschalten des täglichen Scans führt selbst keine Umsortierung aus.

„Änderungen vorab prüfen“ zeigt bis zu 200 Vorher-/Nachher-Zuordnungen und rollt die Vorschau zurück. „Jetzt scannen“ verarbeitet den dann aktuellen Bestand. Bestehende manuelle Bucketlisteneinträge werden durch Migration 019 geschützt; alte automatische Einträge bleiben bis zum nächsten vollständigen Scan erhalten. Auf der Bucketliste können weiterhin per TMDB-Suche manuelle Wünsche ergänzt werden. Weitere technische Entscheidungen und Abnahmekriterien stehen im [Refactoring-Plan](docs/refactoring-import-plex.md).

## Jellyfin

Neben Plex kann Geza Sichtungen aus Jellyfin übernehmen: über das Plugin [jellyfin-plugin-webhook](https://github.com/jellyfin/jellyfin-plugin-webhook) (für genau einen Jellyfin-Benutzer), mit eigener „Now Playing“-Karte für laufende Jellyfin-Wiedergaben und optionaler Weitergabe des Gesehen-Status zwischen Plex und Jellyfin. Ein einmaliger Abgleich markiert alles, was Geza als gesehen kennt, auch in Jellyfin. Einrichtung unter **Admin → Jellyfin**; Details, Ablauf und Prüfung in der [Jellyfin-Anleitung](docs/jellyfin.md).

## Verarbeitung und Fehler prüfen

Fehlende IDs in einer Plex-Liste werden aus den Detaildaten nachgeladen. Kann ein einzelner
Eintrag weiterhin nicht zugeordnet werden, erscheinen Titel, Bibliothek und Grund in der
Vorschau bzw. den Ergebnissen; andere Filme werden weiter verarbeitet. Ältere IMDb-/TMDB-/TVDB-
Agent-IDs und NFO-IDs werden ebenfalls erkannt. Neue Bibliothekseinträge können bei aktivem
automatischem Scan über `library.new` einen Abgleich auslösen, auch ohne Gesehen-Wiederherstellung.

Im Adminbereich zeigt **Verarbeitung** geplante, wartende und laufende Aufträge mit
Zeitangaben und einer Laufleiste. Beim Bibliotheksscan werden Phase und Anzahl bereits
geprüfter Titel angezeigt, sobald die Gesamtzahl bekannt ist. Ein Lebenszeichen des
Workers wird getrennt vom letzten fachlichen Fortschritt angezeigt; nach 90 Sekunden
ohne Lebenszeichen erscheint „Keine aktuelle Rückmeldung“. Fehler zeigen zusätzlich
ihr Alter, etwa „vor 3 Tagen“; genaue Zeitangaben verwenden Europe/Berlin.

**Aufträge und Ergebnisse** führt zur Ausführung und ihren Titeln. Abgeschlossene
Scans nennen neue bzw. anders eingeordnete Filme und Serien, ihr Ziel (Bucketliste,
Archiv oder Rumpelkammer) und übersprungene Fälle. Die Ergebnisliste enthält auch
Titel, die noch nicht in Geza angelegt wurden. Bei einem Zuordnungskonflikt zeigt sie
die widersprüchlichen Anbieter-IDs und ermöglicht deren Korrektur mit anschließendem
erneutem Prüfen. Sichtungen und Bewertungen werden dabei nicht zusammengeführt.

Bei wiederkehrenden falschen Plex-IDs lässt sich **Diesen Datensatz dauerhaft verwenden**
wählen. Migration **029** speichert die Entscheidung für Plex-Server, Bibliotheksschlüssel
und GUID; die Anbieter-IDs des gewählten Geza-Titels bleiben erhalten. Unter
**Offene Importfälle → Gespeicherte Plex-Zuordnungen** lassen sich Entscheidungen aufheben.
Einzelne ID-Konflikte brechen den Scan nicht mehr ab: Die betroffenen Titel bzw. Serien
bleiben geschützt, andere Titel werden übernommen. Der Lauf zeigt „Abgeschlossen mit
offenen Konflikten“. Unvollständige Plex-Antworten oder technische Fehler brechen weiterhin
den gesamten Scan ab. Mehrere IDs desselben Anbieters werden ausdrücklich als Konflikt angezeigt.

Für Plex-Reviews und Metadaten werden tatsächliche Änderungen statt erfolgreicher
Abfragen gezählt. „Ergebnisse heute“ gilt seit 00:00 Uhr Berlin und zählt pro
abgeschlossener Ausführung; ein unveränderter erneuter Abruf zählt nicht als neuer
Eintrag. Scan-Ergebnisse werden mit den Änderungen in derselben Transaktion gespeichert.

Unter **Offene Importfälle** stehen die aktuell ungeklärten Anschauzeitpunkte und
mehrfach vergebenen Plex-IDs. Die Zahlen unter „Letzte Importe“ bleiben historische
Importberichte. Das Ereignisprotokoll verlinkt Titel, Aufträge und Ausführungen;
Rohdaten bleiben ergänzend aufklappbar.

Die Laufhistorie beginnt mit Migration **028**; fehlende historische Startzeiten oder
Ergebnisse werden nicht nachträglich erfunden. Erfolgreiche ältere Ausführungen werden
nach 90 Tagen bereinigt, der jüngste Lauf je Auftrag und ungelöste Fehler bleiben erhalten.
Wie das Ereignisprotokoll wird die Laufhistorie nicht im Geza-Umzugsexport übertragen.
Gezielte Datenbanktests: `npm run test:jobs` (erstellt eine eigene temporäre Datenbank
über `DATABASE_URL`).

## Externe Reviews und Anbieterbewertungen

Unter den eigenen Reviews stehen öffentliche Blöcke „Reviews bei Freunden“. Als Admin lassen sich mit „＋ Neu“ weitere Quellen mit Name, HTTPS-Link und optionaler Bewertung samt Skala anlegen. Zum Entfernen den Link leeren. Für eigene Quellen gibt es keine automatischen Abrufe; manuelle Angaben bleiben bei Hintergrundläufen erhalten.

Filmdienst und wortvogel.de werden für aufgerufene Filme im Hintergrund gesucht. Geza speichert nur Link und Sterne, keine fremden Review-Texte; wortvogel.de liefert keine Sternebewertung, nur den Link. Titel und Produktionsjahr beziehungsweise eine passende IMDb-ID dienen zur Zuordnung. Bei wortvogel.de wird nach `<Filmtitel> "kino kritik"` gesucht und nur ein Artikel übernommen, dessen Titel „Kino Kritik: <Filmtitel>“ eindeutig zu Titel und Produktionsjahr passt. Höchstens drei Kandidaten werden geprüft; unsichere oder mehrdeutige Treffer werden nicht veröffentlicht. Zwischen Abrufen liegen je Anbieter mindestens zehn Sekunden. Treffer bleiben gespeichert, fehlende Treffer werden frühestens nach 30 Tagen, Fehler nach einem Tag erneut geprüft. Geänderte robots.txt-Sperren stoppen die automatische Suche. Die vorhandenen Plex-Aufgaben laufen davon unabhängig.

Detailseiten zeigen TMDB-Durchschnittsbewertungen sowie ausdrücklich als IMDb gekennzeichnete Plex-Bewertungen mit Quellenlink. Diese Werte werden lokal gespeichert; aufgerufene Titel werden frühestens nach sieben Tagen erneut zur Metadatenanreicherung vorgemerkt. TVDBs API-score ist ein Popularitätswert und wird nicht als Sternebewertung ausgegeben. Fehlende Anbieterwerte werden entsprechend bezeichnet. Externe Reviews und Anbieterbewertungen sind im Admin-JSON-Export und Datenbank-Backup enthalten.

## Hosting und Google

Auf dem Zielserver in `.env` setzen:

```text
PUBLIC_URL=https://<url>[:<port>]
```

**Pflicht bei jedem Zugriff über einen Domainnamen** (eigener Reverse-Proxy, Plesk, Caddy, etc.), nicht nur
für Sitemap/Hosting: Login, Setup-Assistent und alle anderen verändernden Anfragen vergleichen den
`Origin`-Header des Browsers mit `PUBLIC_URL` und lehnen bei Abweichung mit „Ungültige Anfrage“ ab. Ohne
Domain funktioniert nur der lokale Zugriff über `localhost`/`127.0.0.1`. Der Wert muss exakt Schema, Host
und – falls verwendet – Port enthalten, wie ihn der Browser tatsächlich aufruft (z. B. `https://geza.example.com`
ohne Port bei Standard-HTTPS). Nach einer Änderung `docker compose up -d`, damit sie wirksam wird.

Ein vorhandener HTTPS-Reverse-Proxy kann auf `127.0.0.1:3080` weiterleiten. Ohne vorhandenen Proxy gibt es eine optionale Caddy-Konfiguration:

```sh
docker compose -f compose.yaml -f compose.hosted.yaml up -d
```

Dafür müssen DNS sowie TCP-Port **80** für die Zertifikatsvalidierung und **777** für HTTPS erreichbar sein. Port 80 darf nicht bereits belegt sein. Das tatsächliche Hosting erfordert noch den Zielserverzugang.

Bei gesetzter `PUBLIC_URL` werden `/sitemap.xml` und auf jeweils 10.000 URLs aufgeteilte `/sitemaps/0`, `/sitemaps/1` usw. aktiviert. Nur öffentliche Detailseiten werden eingetragen; Canonicals behalten den Port. Ohne Domain-Konfiguration liefert die Sitemap 404 und die lokale Vorschau ist `noindex`. Private Seiten und Suchergebnisse werden nicht indexiert.

## Sicherung und Updates

### Vollständiger Serverumzug

1. Alte und neue Installation auf dieselbe Geza-Version aktualisieren. Unter **Admin → Sicherung und Umzug**
   den Wiederherstellungsschlüssel erzeugen und **separat** sichern, anschließend die `.geza`-Datei herunterladen.
2. Geza auf dem Zielserver mit **leerer Datenbank**, neu erzeugter `.env` und passender `PUBLIC_URL` installieren.
   Beim ersten Aufruf **Geza wiederherstellen** wählen, Exportdatei hochladen und Schlüssel prüfen.
3. Admin-Konto, API-Zugänge und automatische Reviewmodule unabhängig auswählen. Die Vorschau zeigt Datum
   und Datensatzanzahlen. Bei falschem oder fehlendem Schlüssel erneut versuchen oder ausdrücklich
   **Ohne Konten und Zugangsdaten fortfahren** wählen.
4. Import starten. Danach mit dem bisherigen Admin-Passwort anmelden oder im selben Browser einen neuen
   Admin anlegen. Bis zum Abschluss bleibt die Installation einschließlich APIs und Worker gesperrt.
5. Unter **Admin** die Verbindungen prüfen und die **neue Webhook-Adresse in Plex eintragen**. Pausierte
   Reviewmodule lassen sich dort wieder aktivieren. Bei Bedarf Metadatenabfragen und Plex-Review-Abgleich neu starten.

Als CLI-Alternative zum Browser-Upload, etwa wenn ein vorgeschalteter Reverse-Proxy (z. B. Plesk) große
Uploads abbricht oder puffert: die `.geza`-Datei nach `data/` legen und direkt gegen die Datenbank einspielen.
Zeigt jeden Schritt (Datei lesen, entschlüsseln, Tabellen prüfen, Einspielen) sofort in der Konsole:

```sh
docker compose exec -T worker node --import tsx scripts/restore.ts /imports/DEINE-DATEI.geza --key DEIN-WIEDERHERSTELLUNGSSCHLUESSEL
```

Ohne Schlüssel stattdessen `--without-key` setzen; danach fehlt das Admin-Konto und wird wie gewohnt mit
`scripts/finish-restore.ts` angelegt. `--no-api-keys` beziehungsweise `--no-modules` lassen sich einzeln
weglassen. Nur für eine leere Zielinstallation, wie beim Browser-Import.

Enthalten sind alle Medienfelder und Zuordnungen, History samt Originalzeiten, Bewertungen, eigene Reviews
einschließlich Entwürfen, externe Reviews, Anbieterbewertungen, gespeicherte Cover, Filmreihen mit Reihenfolge,
Reviewanbieter, Importberichte und Aufgaben einschließlich ungeklärter Scrobbles. Der Export ist ein konsistenter
Datenbankschnappschuss. Neue Ereignisse nach diesem Zeitpunkt gehören nicht zum Export: Für den abschließenden
Umzug die Einspeisung am alten Server pausieren und erst danach exportieren.

Konten (mit Passwort-Hashes) und verwendete Provider-Zugänge, auch aus Umgebungsvariablen, werden mit AES-256-GCM
und einem zufälligen 256-Bit-Wiederherstellungsschlüssel geschützt. Auf dem Zielserver werden Zugangsdaten mit
dem **neuen** Installationsschlüssel gespeichert. Mediendaten sind absichtlich ohne Schlüssel lesbar, damit der
Import ohne Zugangsdaten möglich bleibt; dies umfasst auch private History und Entwürfe. Die Prüfsumme erkennt
Beschädigungen, belegt aber nicht die Vertrauenswürdigkeit einer fremden Datei.

Sitzungen, Loginversuche, technische Ereignisprotokolle, Datenbank-/Sitzungsgeheimnisse und das alte
Webhook-Geheimnis werden nicht übertragen. Offene Hintergrundjobs werden erhalten, aber pausiert; Reviewmodule
starten nur entsprechend der gewählten Option. Eine Wiederherstellung in vorhandene Datenbestände ist ausgeschlossen.
Fehler während der Übernahme rollen sämtliche importierten Tabellen zurück. Dateiformat und Datenbankschema müssen
unterstützt sein; der bisherige JSON-Medienauszug ist **kein** vollständiges Umzugsbackup.

Der Browserimport unterstützt maximal **256 MiB komprimiert / 512 MiB entpackt**. Der Server benötigt ausreichend
Arbeitsspeicher für die Verarbeitung; gegebenenfalls das Uploadlimit und Timeout des Reverse-Proxys anpassen.
Für größere Installationen bleibt die nachfolgende PostgreSQL-Sicherung verfügbar. Exportdateien und Schlüssel
werden nicht auf dem Geza-Server als Dateien abgelegt. Die Einrichtungssitzung bleibt sieben Tage im ursprünglichen
Browser verfügbar; die Admin-Einrichtung direkt nach dem Import abschließen.

Falls diese Browsersitzung verloren geht, lässt sich ausschließlich eine bereits importierte, noch nicht
abgeschlossene Wiederherstellung am Zielserver beenden:
`docker compose exec -it app node --import tsx scripts/finish-restore.ts`.
Das Skript fragt Benutzername und Passwort interaktiv ab (Passwort unsichtbar) und ersetzt niemals einen vorhandenen Admin.

Automatische Umzugstests: `npm run test:unit` und `npm run test:transfer`. Letzteres benötigt `DATABASE_URL`
und das Recht, eine temporäre Testdatenbank anzulegen; vorhandene Anwendungsdaten werden nicht verändert.
Nach `npm run build` prüft `npm run test:transfer:http` zusätzlich echte HTTP-Aufrufe und große Uploads.

### PostgreSQL-Sicherung

Sicherung: `./scripts/backup.ps1` auf Windows oder `sh scripts/backup.sh` auf Linux. **Zusätzlich `.env` sicher aufbewahren**, weil ihr Schlüssel für die Provider-Zugangsdaten benötigt wird. Datenbanksicherungen enthalten auch gespeicherte Poster. Im Adminbereich gibt es zusätzlich einen JSON-Export.

Wiederherstellung in eine **leere** Zieldatenbank:

```sh
docker compose stop app worker
docker compose cp backups/DEIN-BACKUP.dump db:/tmp/restore.dump
docker compose exec -T db pg_restore -U geza -d geza --exit-on-error /tmp/restore.dump
docker compose up -d app worker
```

Eine vorhandene Datenbank nicht ungeprüft überschreiben. Updates nach Sicherung:

```sh
git pull --ff-only
docker compose build app
docker compose up -d
```

Migrationen laufen vor App und Worker. Das benannte Datenbankvolume überlebt Containerwechsel. `docker compose down -v` löscht es. Ein Code-Rollback allein macht Migrationen nicht rückgängig.

## Prüfungen

Mit lokalem Node.js: `npm ci`, `npm run lint`, `npm run test:unit`, `npm run db:migrate`, `npm run test:integration`, `npm run test:collections`, `npm run test:rumpel`, `npm run build`. Zusätzlich prüfen `npm run test:feed` (RSS-Feed, Karenzzeit) und – nach dem Build – `npm run test:federation` (zwei echte Instanzen: Freundschaft, Fälschungsschutz, Abfrage) die neuen Funktionen; beide legen eigene temporäre Datenbanken an. Datenbankbefehle benötigen `DATABASE_URL` für eine Testdatenbank. Der Sammlungstest prüft unter anderem exakte Filter, Duplikatfreiheit, Paging mit mehr als 50 Filmen und die Reihenfolge vorhandener Filmreihen.

Die GitHub-CI : Typprüfung, Tests, Build, Trivy, Gitleaks, CodeQL und Image-Scan. Dependabot prüft npm, Docker und GitHub Actions montags in Europe/Berlin mit gruppierten Minor-/Patch-Updates. Entwicklungscompiler und Paketmanager werden nicht im Laufzeitimage ausgeliefert.

```sh
node --import tsx scripts/http-check.ts
docker compose exec -T app node --import tsx scripts/benchmark.ts
docker compose exec -T app node --import tsx scripts/scale-check.ts
```

Der HTTP-Test nutzt die lokale Admin-Zugangsdatei. Der Skalierungstest erzeugt und entfernt ausschließlich seine eigene temporäre Testdatenbank. Siehe [Abnahmehinweise](docs/ABNAHME.md).

Lokaler HTTP-Funktionstest für zusätzliche Quellen: `npx tsx scripts/friend-check.ts` (nutzt den lokalen Adminzugang, legt eine temporäre Testquelle an und entfernt sie wieder).

## Changelog

### v1.10.0

- **Jellyfin:** Webhook-Anbindung für einen Jellyfin-Benutzer (fertig gesehene Wiedergaben und manuelle „gesehen“-Markierungen), eigene Jellyfin-Karte bei „Now Playing“, optionale Weitergabe des Gesehen-Status Plex ↔ Jellyfin über Geza und ein erster Abgleich, der Jellyfin auf Gezas Stand bringt. Siehe [docs/jellyfin.md](docs/jellyfin.md). Keine Migration.
- **Worker-Fix:** Das stündliche Aufräumen blockiert die Jobverarbeitung nicht mehr (zuvor Endlosschleife bei Zeitüberschreitung, dadurch blieben auch Webhooks unverarbeitet); alte Protokolleinträge werden in Portionen gelöscht.
- **History-Fix:** Der Browser-Cache überdeckt neue Sichtungen aus Webhooks nicht mehr.
- Abhängigkeiten aktualisiert (u. a. Next.js 16.5.3, TypeScript 7.1.2).
- Neue [Releasehinweise](docs/releases/v1.10.0.md).

### v1.9.0

- **Universalsuche und Bucketliste:** Die Startseite durchsucht Katalog, History, Bucketliste und – nach Anmeldung – Rumpelkammer gemeinsam. Die Bucketliste wurde für die tägliche Arbeit neu geordnet.
- **Android-App:** Die neue schreibgeschützte Begleit-App durchsucht Filme, Serien und Personen und zeigt Bewertungen, Sichtungen, Reviews, Bucketlisten-Status sowie neue Kommentare und Reaktionen. Eigene, widerrufbare App-Tokens halten den Zugriff von Websitzungen getrennt. Migration 033.
- **„Für Nerds“:** Filme können bis zu zwei frei benannten Speziallisten zugeordnet werden. Die neue Sammlungskategorie steht am Ende der Übersicht; Reihenfolge und Zuordnung lassen sich wie bei Filmreihen pflegen. Migration 034.
- **Listenwartung:** Filmreihen und Speziallisten lassen sich in einer durchsuchbaren Adminansicht löschen oder mit erhaltenen Filmzuordnungen ineinander umwandeln. Alle Themenblöcke der Admin-Startseite sind standardmäßig eingeklappt.
- **Zuverlässiger Plex-Abgleich:** Ein regelmäßiger Sicherheitsabgleich fängt ausgebliebene Webhooks ab. Provider-ID-Fallbacks, begrenzte Plex-Anfragen sowie reparierte Staffelabschlüsse und Auftragsaufbewahrung erhöhen die Stabilität. Migration 032.
- **Sicherheit und Wartung:** Next.js wurde auf 16.4.6 aktualisiert und weitere Abhängigkeiten wurden angehoben.
- Neue [Releasehinweise](docs/releases/v1.9.0.md) mit Details zu Update und Migrationen.

### v1.8.0

- **Kommentare und Reaktionen:** Besucher können öffentliche Reviews mit sechs Symbolen bewerten oder Textkommentare verfassen. Neue Absender werden moderiert; nach einer konfigurierbaren Zahl freigegebener Beiträge ist eine automatische Veröffentlichung möglich. Migration 030.
- **Zentrale Moderation:** Kommentarfreigabe, Spam-Einstufung, Sperren und sämtliche Schalter liegen im Adminbereich. Name und E-Mail sind für Textbeiträge erforderlich, eine Website bleibt optional.
- **Öffentliche Statistik:** Aufrufzahlen für öffentliche Detailseiten sowie Top-10-Listen nach Aufrufen, Reaktionen und veröffentlichten Kommentaren. Die Startseite ergänzt „Zuletzt kommentiert“. Migration 031.
- **Datensparsame Reichweitenmessung:** tägliche HMAC-Entdoppelung ohne Analyse-Cookie, Bot- und Prefetch-Filter sowie automatische Löschung der kurzlebigen Deduplizierungswerte.
- **Datenschutz:** neue öffentliche Datenschutzseite mit zentral gepflegten Betreiber- und Hostingangaben.
- Neue [Releasehinweise](docs/releases/v1.8.0.md) mit Details zu Update und Migration.

### v1.7.0

- **Verlässlicher Plex-Abgleich:** Bibliotheksgrenzen werden strikt eingehalten, unvollständige Metadaten isoliert und gespeicherte Zuordnungsentscheidungen bei späteren Läufen wiederverwendet. Migration 029.
- **Schnellere Verarbeitung:** gemeinsame Scanregeln, gebündelte Ergebnisse und gezieltere Metadatenabfragen reduzieren unnötige Plex-Aufrufe.
- **Diagnose und Kontrolle:** optionales Plex-Diagnoseprotokoll mit sicherem Export, verlinkte Konflikte und ein Admin-Hinweis auf ausbleibende Webhooks. Veraltete Protokolle werden automatisch bereinigt.
- **Reviews und Teilen:** aus Plex übernommene Review-Bewertungen werden zuverlässig gespeichert; Admins können Detailseiten über den nativen Systemdialog teilen oder den Link kopieren.
- Neue [Releasehinweise](docs/releases/v1.7.0.md) mit Details zu Update und Migration.

### v1.6.0

- **Nachvollziehbare Jobs:** Fortschritt, Startzeit, letzte Aktivität, Fehleralter und verlinkte Ergebnisse pro Titel mit Ziel und Begründung; tatsächliche Review- und Metadatenänderungen statt bloßer Gesamtzähler.
- **Fehler abarbeiten:** Anbieter-ID-Konflikte vergleichen und korrigieren, Aufträge erneut prüfen und offene Importfälle bearbeiten. Migration 028; detaillierte Laufhistorie entsteht ab dem Update.
- **Plex-Gesehen-Status:** fehlende Markierungen optional aus Gezas Anschauhistorie wiederherstellen; standardmäßig deaktiviert. Anschauzeitpunkte zusätzlich manuell aus Plex laden.
- **Länder und Genres:** Zuordnungen reversibel lösen, Originalwerte bewahren und fehlende Quellen einmalig wiederherstellen. Migrationen 026–027.
- **Reviews und Teilen:** Covervorschau an Filmverweisen sowie Bewertung und Reviewauszug im Social-Media-Vorschaubild; verbesserte Vorschau-Metadaten.
- Aktualisierte Abhängigkeiten und Sicherheitskorrekturen. Neue [Bedienungsanleitung](docs/manual.md) und [Releasehinweise](docs/releases/v1.6.0.md).

### v1.5.0

- Neu: **Film- und Personenverweise in Reviews** – per `@m`, `@r` und `@a` Filme, Regisseure und Darsteller aus dem eigenen Katalog verlinken; Personenverweise zeigen eine Filmvorschau. Migration 025. Siehe [Review-Anleitung](docs/reviews.md).
- **Länder und Genres** aus Plex, TMDb und TVDb werden normalisiert; Dubletten lassen sich im Admin (`/admin/facetten`) zusammenführen. Plex-Tags mit Semikolon werden in einzelne Genres aufgeteilt. Migration 024.
- **Anbieter-IDs** (TMDB, IMDb usw.) sind in den Mediendetails bearbeitbar; Anbieterbewertungen lassen sich direkt aktualisieren.
- Neue Admin-Kategorie **Automatische Jobs** (Plex-Scan mit Startzeit, letztem Lauf und Ein/Aus-Schalter); Social-Share-Titel zeigen zusätzlich Laufzeit und FSK.
- Friends of Geza: Button „Freundschaft beantragen“ nicht mehr überdehnt.
- Laufzeitumgebung auf **Node.js 26** angehoben (CI, Docker, `engines`); GitHub Actions auf v7.

### v1.4.0

- Neuer öffentlicher **RSS-Feed** (`/feed.xml`, Tab „ABO“) für neue Bewertungen und Reviews mit einstellbarer Karenzzeit gegen Wankelmut; Änderungen erscheinen als „Aktualisiert“. Migration 022.
- Neu: **Friends of Geza** – befreundete Instanzen zeigen Bewertung und „Review vorhanden“ zu einem Titel samt Link; Freundschaftsanfragen im Admin, Instanz-Nickname (Einstellung und optional bei der Ersteinrichtung). Migration 023.
- **Staffeln direkt auswählen**, bewerten und mit Episoden anzeigen; Migration 020 ergänzt fehlende Staffeldatensätze.
- **Serienkatalog** per TMDB und gemeinsame Sichtungen für Serien und Staffeln; Migration 021.
- **Einheitliche Einordnung** von Trakt- und Plex-Beständen mit Bucketlisten für ungesehene Staffeln, Import-/Scan-Vorschau und dauerhaften Ausschlüssen; Migration 019. Der Plex-Scan übersteht unvollständige Episodennummern.
- Neue **Rumpelkammer** (Admin → Rumpelkammer) für Titel ohne Sichtung, Bewertung, Review und Bucketlisten-Eintrag; Plex-Abgleich mit Bibliotheksangabe; Migrationen 017 und 018.
- **Link-Vorschau** für Detailseiten mit Cover, Bewertung und Review-Teaser.
- Das Demo-Reset leert auch die neuen Feed- und Friends-Tabellen.

### v1.3.0

- Neuer Plex-Bibliotheks-Scan (nächtlich um 03:00 Uhr oder manuell in Admin → Plex-Bibliotheks-Scan) erkennt gesehene/ungesehene Filme und Serien; einzelne Bibliotheken sind gezielt auswählbar.
- Neue Bucketliste (eigener Tab, Filme-/Serien-Umschaltung) für noch ungesehene Titel; per Checkbox steuerbar, ob sie statt im Katalog dort gesammelt werden. Titel mit Bewertung/Review bleiben immer im Katalog.
- Bucketliste-Einträge lassen sich per „+“ und TMDB-Titelsuche auch manuell hinzufügen, inklusive sofort geladener FSK, Regie, Besetzung, Genres, Laufzeit und TMDB-Bewertung; Übernahme öffnet die Detailseite im Bearbeitungsmodus.
- Titel verlassen die Bucketliste automatisch, sobald sie per Plex-Scrobble oder manuellem Anschau-Datum als gesehen gelten.
- Plex-Admin-Bereiche (Webhook, Bibliotheks-Scan, Review-Abgleich) erscheinen erst nach gespeicherter Plex-URL und -Token.
- Absturzursache durch unbehandelte Datenbankverbindungsfehler bei inaktiven Verbindungen behoben.

### v1.2.1

- Setup ergänzt fehlende oder leere Pflichtwerte in vorhandenen `.env`-/`.env.demo`-Dateien und erhält vorhandene Einstellungen. Dadurch funktioniert die Demo-Installation auch nach dem vorherigen Eintragen von `PUBLIC_URL`.
- Setup-Meldungen nennen die tatsächlich verwendete Datei; widersprüchliche Modusangaben werden vor Änderungen abgewiesen. Die Demo zeigt keine zusätzliche Produktionsadresse mehr an.

### v1.2.0

- Separat installierbarer Demomodus mit `admin / admin`, automatischer Einspielung von `demo.geza`, erfundenen Beispieldaten und offenen Scrobbles.
- Konfigurierbarer automatischer Reset einschließlich Sitzungen; Schutz vor dem Überschreiben vorhandener Daten und versehentlichem Start einer Demo-Datenbank als Produktion.
- Trakt-Vorschau ohne Datenbankänderung mit Uploadlimits; Geza-Wiederherstellung, Providerzugriffe und Änderungen an Zugangsdaten in der Demo gesperrt.
- Gezielte iframe-Freigabe für die eigene Website, sichtbarer Demohinweis und Ausschluss der Demo von Suchmaschinen.
- Docker-/HTTP-Integrationstests für Importvorschau, Bearbeitung, Scrobble-Nachpflege und den tatsächlichen Worker-Reset; Schutz vorhandener Daten zusätzlich in der CI geprüft.
- Worker-Image wird bei einer frischen Compose-Installation mitgebaut; `PUBLIC_URL` als Voraussetzung für Zugriffe über einen Domainnamen dokumentiert.
- Filmdienst-Titelsuche und Abgleich des Produktionsjahrs korrigiert.

- CLI-Alternative `scripts/restore.ts` zum Browser-Import bei der Wiederherstellung, mit Fortschrittsausgaben in der Konsole; nützlich wenn ein vorgeschalteter Reverse-Proxy große Uploads abbricht.
- Vollständiger verschlüsselter Konten-/Zugangsdatenexport mit allen Nutzdaten und Erststart-Assistent für Serverumzüge; optionale Konten-, API- und Reviewmodulübernahme, atomare Wiederherstellung und neue Plex-Webhook-Adresse.

- Now Playing verwendet bei fehlendem Katalog-Cover das Plex-Poster über eine geschützte Bildroute. Diese Ausnahme betrifft nur den privaten Wiedergabeblock; Plex-Cover werden weiterhin nicht importiert.

- Now Playing ergänzt fehlende externe IDs aus den Plex-Bibliotheksmetadaten, damit vorhandene Katalog-Cover auch bei unvollständigen Sitzungsdaten gefunden werden. Ein fehlgeschlagener zusätzlicher Abruf blendet die Wiedergabe nicht aus; mehrdeutige Treffer bleiben unzugeordnet.

- Offene Scrobbles können nach dem Speichern im selben Dialog weiter zugeordnet werden; die History wird erst beim Schließen aktualisiert.
- Serientreffer bei der Scrobble-Zuordnung zeigen die Anzahl ihrer bereits zugeordneten Katalogepisoden.
- Die private Home-Seite zeigt aktive Plex-Wiedergaben mit Katalog-Cover, Fortschritt, Restlaufzeit, geschätzter Endzeit und Pausenstatus; Plex wird einmal beim Seitenaufruf und danach nur manuell aktualisiert.

### v1.1.1

- Migrationen laufen nicht mehr in den 8s-Statement-Timeout der App; verhinderte auf größeren Produktivbeständen den Abschluss von Migration 013

### v1.1.0

- Neuer Bereich Sammlungen mit Filmreihen, Genres, FSK, Ländern, Erscheinungsjahren und GEZA-Bewertungen
- Klickbare Detailangaben führen direkt zu passenden Filmlisten; Suche, Sortierung und Paging mit 50 Filmen pro Seite
- Vollständige Filmdetails als Modal innerhalb von Sammlungen, mit erhaltener Scrollposition, Vorheriger/Nächster und aktualisierten Listen nach Änderungen
- Filmreihen mit Zuordnung und bearbeitbarer Reihenfolge; bestehende Reihen werden in Sammlungen übernommen
- Filmicon als Favicon und im Footer
- Datenbankmigration 011 für schnelle Sammlungsabfragen und neue Regressionstests in der CI
- Neue Sammlungen für Regie und Besetzung, direkt aus den Filmdetails klickbar
- FSK-Angaben werden beim Anbieterabgleich und bei manueller Bearbeitung einheitlich auf „FSK <Wert>" normalisiert; Filme ohne Altersangabe erscheinen in einer eigenen Sammlung „Keine Altersangabe" statt zu fehlen

### v1.0.2

- Titel-Links in Reviews grün hervorgehoben (Akzentfarbe mit Pfeil), analog zu den anderen Geza-Links

### v1.0.1

- Footer zeigt Copyright-Hinweis mit Link auf PolzeSoft; Kontaktblock mit Mailadresse unter „Daten & Quellen"
- Interne Titel-Links in Reviews zeigen statt der nackten URL den Filmtitel als Link

### v1.0

- Öffentlicher Katalog mit Suche, Detailseiten, Zehnerbewertungen und Reviews; privates Anschautagebuch nach Login
- Trakt-Import per ZIP-Upload im Admin oder CLI für History, Bewertungen, Kommentare und Sammlung
- Plex-Webhook-Sync für Anschauereignisse sowie persönliche Reviews via community.plex.tv, mit Schutz vor doppelten Reviews
- Zuordnungskorrektur für Episoden/Staffeln und Löschen von Mediendatensätzen im Admin
- Externe Reviews und Anbieterbewertungen über pluggable Provider-Module (TMDB, TVDB, Filmdienst, Wortvogel, eigene Quellen)
- History-Filter im Adminmodus: nach Typ, Monat und (neu) „Nur mit Review"
- Docker-Compose-Setup mit Sicherung/Wiederherstellung, Erstadmin-Einrichtung und CI mit Typprüfung, Tests, Trivy, Gitleaks, CodeQL und Image-Scan
