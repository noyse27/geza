# Geza bedienen

Die [README](../README.md) erklärt Installation, Sicherung und Verbindungen. Diese Anleitung führt durch die Bedienung und die Kontrolle des Plex-Abgleichs. Die beschriebenen Adminfunktionen stehen nach der Anmeldung zur Verfügung.

## Katalog, Tagebuch und Reviews

Über die Suche einen Film oder eine Serie öffnen. Auf der Detailseite lassen sich Bewertungen, Reviews und Anschauereignisse verwalten. Öffentliche Besucher sehen veröffentlichte Inhalte; das vollständige Anschautagebuch bleibt privat.

Unter öffentlichen Reviews können Besucher ohne persönliche Angaben mit einem von sechs Symbolen reagieren. Für einen Textkommentar sind Name und E-Mail-Adresse erforderlich; die Website ist optional. Neue Absender landen zunächst in der Moderation. Unter **Admin → Kommentare** lassen sich Beiträge veröffentlichen, ablehnen, als Spam markieren und Absender sperren. Aktivierung, Vertrauensschwelle und Datenschutzangaben werden zentral auf der Admin-Startseite gepflegt.

Die öffentliche Statistik zeigt Gesamtdaten und Ranglisten für Aufrufe, Reaktionen und veröffentlichte Kommentare. Auf der öffentlichen Startseite kann zwischen frisch besprochenen und zuletzt kommentierten Titeln gewechselt werden. Eigene Admin-Aufrufe und automatisierte Abrufe werden nicht mitgezählt.

Angemeldete Admins finden bei **Details bearbeiten** und **Datensatz löschen** auch **Teilen**. Unterstützt der Browser den nativen Teilen-Dialog, öffnet Geza ihn mit Titel und Detailadresse. Andernfalls wird die Adresse ohne Suchparameter oder Sprungmarke kopiert; „Link kopiert“ bestätigt den Vorgang. Geteilt wird ausschließlich die öffentliche Detailseite, nicht der private Tagebuchbereich.

Die Universalsuche auf der Startseite findet Titel und Personen im Katalog, in der History und auf der Bucketliste; nach der Anmeldung bezieht sie auch die Rumpelkammer ein. Für die mobile Suche steht zusätzlich die schreibgeschützte [Android-App](../android/README.md) mit einem eigenen, widerrufbaren Zugangstoken bereit.

## Speziallisten und Listenwartung

Unter **Sammlungen → Für Nerds** stehen frei benannte Speziallisten. Im Dialog **Details bearbeiten** können einem Film bis zu zwei Speziallisten zugewiesen werden. Die Reihenfolge lässt sich wie bei einer Filmreihe bearbeiten.

Unter **Admin → Wartung Listen** führen die Schaltflächen **Filmreihen** und **Spezial** zur jeweiligen Wartungsseite. Eine Echtzeitsuche filtert die Einträge. **Löschen** entfernt eine Liste und ihre Zuordnungen; derselbe Name kann später erneut angelegt werden. **Ändern zu** wandelt eine Filmreihe nach Bestätigung in eine Spezialliste um oder umgekehrt und erhält alle zugeordneten Filme. Die Themenblöcke auf der Admin-Startseite sind zunächst eingeklappt und öffnen sich bei Bedarf.

- [Reviews schreiben und Filme oder Personen verlinken](reviews.md)
- [Sammlungen und Filmreihen](sammlungen.md)
- [Ungeklärte Anschauereignisse nachpflegen](scrobbles.md)
- [Externe Reviewquellen](review-modules.md)
- [Demo ausprobieren und betreiben](demo.md)

## Läuft der Bibliotheks-Scan noch?

Unter **Bibliotheken für den Plex-Abgleich** nur die gewünschten Bibliotheken auswählen. Die Auswahl gilt für Vorschau, manuelle und automatische Scans. Andere Bibliotheken werden nicht gelesen; ihre zuletzt gespeicherten Verfügbarkeiten und Einordnungen bleiben erhalten. **Alle Bibliotheken** aktualisiert den gesamten Bestand. Ist nichts ausgewählt oder wurde eine gewählte Bibliothek entfernt, erscheint eine Meldung und der Bestand bleibt unverändert.

Unter **Admin → Verarbeitung** den Bibliotheks-Scan öffnen. **Geplant** bezeichnet einen zukünftigen Termin, **Wartet** einen eingeplanten Auftrag, der noch nicht läuft. Erst **Läuft** bedeutet, dass ein Worker den Auftrag übernommen hat.

Startzeit und letzte Aktivität helfen bei der Einschätzung. Ein Laufbalken zeigt Aktivität; eine Zahl wie „420 / 629“ erscheint nur, wenn die Gesamtmenge bekannt ist. Ohne Gesamtmenge ist der Balken keine Prozentangabe. Bei ausbleibender Rückmeldung erscheint ein entsprechender Hinweis: Ein alter Status allein belegt nicht, dass noch gearbeitet wird.

Die Übersicht aktualisiert sich automatisch. Datum und Uhrzeit werden in Berliner Zeit angezeigt, zusätzlich gibt es relative Angaben wie „vor 3 Minuten“.

Die Vorschau nennt die tatsächlich geprüften Bibliotheken und bis zu 200 problematische Einträge mit Titel und Grund. Sie speichert keine Zuordnungen. Erst **Jetzt scannen** übernimmt die Ergebnisse. Fehlende IDs werden zunächst aus Plex-Detaildaten nachgeladen; fehlt weiterhin eine verlässliche Identität, wird nur dieser Titel ausgelassen. Den genannten Eintrag in Plex zuordnen und erneut scannen. Bei unklaren Einträgen wird kein früher bekannter Titel derselben Bibliothek allein aufgrund seines vermeintlichen Fehlens entfernt. Netzwerk- und Vollständigkeitsfehler verhindern weiterhin die Veröffentlichung eines unvollständigen Scans.

Neue Bibliothekseinträge lösen bei aktivem automatischem Scan auch ohne Gesehen-Wiederherstellung einen Abgleich aus, sofern Plex das Ereignis `library.new` per Webhook meldet. Die gespeicherte Bibliotheksauswahl gilt auch dabei.

## Ergebnisse eines Auftrags kontrollieren

1. **Alle Aufträge und Ergebnisse** öffnen oder einen Lauf direkt anklicken.
2. Den passenden Bibliotheks-Scan anhand der Startzeit auswählen. Für einen vollständigen Abgleich seinen Abschluss abwarten.
3. Die Ergebniszahlen anklicken, etwa **Neu**, **Aktualisiert**, **Übersprungen** oder **Nicht verarbeitet**.
4. In der Titelliste Ziel und Begründung lesen und bei Bedarf die verlinkte Detailseite öffnen.

**Ergebnisse heute** zählt Ergebnisse abgeschlossener Ausführungen seit Mitternacht in Berlin. Bei Reviews und Metadaten wird der Zustand vor und nach dem Abruf verglichen. Ein erfolgreicher Abruf kann daher **Unverändert** ergeben. Mehrere Änderungen desselben Titels in verschiedenen Läufen zählen mehrfach; die Zahlen sind keine Anzahl einzigartiger Filme.

Für Läufe vor dem Update existieren keine nachträglich berechneten Einzelergebnisse. Alte Gesamtzähler und historische Fehler sind entsprechend gekennzeichnet. Die Diagnosehistorie wird grundsätzlich 90 Tage aufbewahrt; relevante ungelöste Fehler bleiben erhalten. Das Ereignisprotokoll bewahrt Einträge 14 Tage auf.

## Ein Film fehlt in der Bucketliste

Beispiel: „Dick und Jane“ steht in Plex, fehlt aber in Geza auf der Bucketliste. Zuerst prüfen, ob der aktuelle Scan bereits abgeschlossen ist. Ein noch wartender oder laufender Scan ist noch kein Nachweis für eine falsche Einordnung.

Im abgeschlossenen Lauf nach dem Titel suchen, gegebenenfalls über die Ergebnisfilter und weitere Listenseiten. Das Ergebnis nennt das Ziel und den Grund der Einordnung. Bei **Übersprungen** oder **Nicht verarbeitet** die Begründung prüfen. Ein ID-Konflikt braucht eine Korrektur; ein bewusst ausgeschlossener Titel kann über die manuelle Aufnahme in die Bucketliste wieder aufgenommen werden. Fehlende Einzelergebnisse aus der Zeit vor diesem Update erfordern einen neuen Scan.

## Widersprüchliche Anbieter-IDs korrigieren

1. Den Lauf mit offenen Konflikten oder einen älteren fehlgeschlagenen Lauf öffnen. Unter **Nicht verarbeitet** vergleicht die Konfliktansicht die eingegangenen IDs mit den möglichen Geza-Titeln.
2. Titel, Jahr und Anbieter-IDs prüfen. Die Konflikttabelle zeigt den damaligen Stand; die Korrekturformulare laden die aktuellen IDs.
3. Liefert Plex eine falsche ID, beim richtigen Geza-Titel **Diesen Datensatz dauerhaft verwenden** wählen. Die kanonischen IDs bleiben erhalten; künftige Abgleiche merken sich die Auswahl für diesen Plex-Eintrag. Sind dagegen die in Geza gespeicherten IDs falsch, diese im Formular korrigieren. Eine ID nicht allein deshalb löschen, weil sie einen Konflikt verursacht.
4. **Nach Korrektur erneut prüfen** wählen und den neuen Lauf kontrollieren. Speichern allein wiederholt den Auftrag noch nicht.

Wurde der Datensatz inzwischen geändert, die Seite neu laden und die aktuellen Werte erneut prüfen. Zusammengehörige IDs müssen denselben Film bzw. dieselbe Serie beschreiben; ein automatisches Zusammenführen widersprüchlicher Titel erfolgt nicht.

Ab Migration 029 hält ein einzelner ID-Konflikt die übrigen Filme nicht mehr auf. Der Lauf endet mit **Abgeschlossen mit offenen Konflikten**; die problematischen Titel und ihre bisherige Einordnung bleiben geschützt. Andere neue ungesehene Filme können auf der Bucketliste erscheinen. Bei einem Konflikt innerhalb einer Serie bleibt diese Serie unverändert. Technische Fehler oder unvollständige Bibliotheksantworten brechen den Scan weiterhin insgesamt ab.

Unter **Offene Importfälle → Gespeicherte Plex-Zuordnungen** kannst du Entscheidungen ansehen und aufheben. Sie bleiben auch nach einem Neustart bestehen und werden bei einem Installationstransfer mitgenommen. Ein anderer Plex-Server oder eine geänderte GUID verwendet die alte Entscheidung nicht. Beim Speichern wird der aktuelle Plex-Eintrag noch einmal geprüft; hat er sich seit dem Fehler geändert, zuerst einen neuen Scan ausführen.

Unter **Offene Importfälle prüfen** sind außerdem ungeklärte Anschauzeitpunkte und mehrfach zugeordnete Plex-IDs erreichbar. Der alte Importbericht bleibt eine historische Zusammenfassung und wird durch spätere Korrekturen nicht neu geschrieben.

## Webhooks und Fehler verstehen

**Admin → Ereignisprotokoll** zeigt Zeitpunkt, Alter, Bereich und eine verständliche Beschreibung. Verlinkte Titel und Ausführungen führen zum betroffenen Datensatz bzw. zum Ergebnis. Die technischen Rohdaten unter **Details** helfen bei einer weitergehenden Diagnose; für die Korrektur zuerst die Erklärung und die Verknüpfungen nutzen. Ein alter Fehler kann zu einem inzwischen erfolgreich wiederholten Lauf gehören.

Sind Webhook-Geheimnis, Account-ID und Server-UUID eingerichtet, weist der Admin-Bereich nach 48 Stunden ohne empfangenes Plex-Ereignis darauf hin. Wurde noch nie ein Webhook empfangen, kurz eine Wiedergabe in Plex starten. Bleibt auch danach der Eingang aus, zuerst die in Plex hinterlegte Webhook-Adresse und anschließend das Ereignisprotokoll prüfen.

**Jellyfin:** Sichtungen aus Jellyfin kommen über das Plugin „Webhook“ an (Admin → Jellyfin, [Anleitung](jellyfin.md)). Auch hier hilft das Ereignisprotokoll (Quelle `jellyfin-webhook`) bei der Fehlersuche. Laufen unter **Admin → Aufträge** keine Aufträge mehr durch, prüfe, ob der Worker läuft und ob im Ereignisprotokoll „Hintergrundprozess gestört“ steht; das Feld `phase` nennt dann den Schritt, an dem er hängt.

Für schwer nachvollziehbare Plex-Zugriffe lässt sich unter **Admin → Fehlerdiagnose** die erweiterte Protokollierung für 1, 6 oder 24 Stunden aktivieren; sie endet automatisch. Der JSON-Export der letzten sechs Stunden bündelt das Ereignisprotokoll, Plex-Zugriffszahlen und zugehörige Auftragsläufe. Tokens, Secrets und vollständige Webhook-Inhalte werden nicht aufgenommen. Die Diagnose nur während der Fehlersuche einschalten und den Export bei einer Supportanfrage mitsenden.

## Fehlende Gesehen-Markierungen in Plex wiederherstellen

Unter **Admin → Verbindungen** die Option **Gesehen-Status aus Geza in Plex wiederherstellen** aktivieren und **Verbindungen speichern** wählen. Sie ist standardmäßig ausgeschaltet. Plex-URL, Token, Server-UUID und Account-ID müssen eingerichtet sein; der Token muss zum gewünschten Plex-Benutzer gehören.

Bei neuen Bibliothekseinträgen und beim Scan werden Filme und einzelne Episoden mit einem Anschauereignis in Geza in Plex als gesehen markiert, sofern die Zuordnung eindeutig ist. Eine Scan-Vorschau zeigt die geplante Anzahl, schreibt aber noch nichts nach Plex. Erst die Übernahme erzeugt Aufträge, die der Worker verarbeitet. Deren Status lässt sich unter **Gesehen-Status** kontrollieren.

Dies stellt die Gesehen-Markierung wieder her, nicht die ursprünglichen Anschauzeitpunkte in Plex. Gezas Anschauhistorie bleibt erhalten. Die Funktion entfernt keine Gesehen-Markierungen und bleibt im Demomodus gesperrt. Bei einem Serverwechsel oder geänderten IDs erneut scannen, statt alte Aufträge ungeprüft zu wiederholen.

## Länder und Genres ordnen

Im Adminbereich **Länder und Genres** öffnen. Schreibweisen können einem gemeinsamen Ziel zugeordnet und Zuordnungen später wieder gelöst werden. Dafür bewahrt Geza die Originalwerte auf. Nach dem Update kann einmalig eine Quellenprüfung laufen; fehlende Originale werden als offen angezeigt. Erst deren Klärung ermöglicht betroffene Änderungen. [Details zur Wiederherstellung und reversiblen Zuordnung](reversible-facets.md).

## Aktualisieren und sichern

Vor dem Update eine Sicherung erstellen und die [Updateanleitung](../README.md#sicherung-und-updates) befolgen. App und Worker gemeinsam aktualisieren. Migrationen laufen beim Start automatisch. [Releasehinweise zu v1.9.0](releases/v1.9.0.md) beschreiben den Umfang und die Datenbankänderungen.
