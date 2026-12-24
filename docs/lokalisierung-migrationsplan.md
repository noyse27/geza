# Migrationsplan: Lokalisierung (de, en)

Stand: 2026-10-15 · Basis: v1.7.0 · Nächste Migration: `030_*.sql`

## 1. Ziel

- Geza kennt eine **Systemsprache** pro Instanz. Anfangs `de` (Default) und `en`.
- Die Sprache wird **bei der Ersten Einrichtung** (Admin anlegen) abgefragt und ist **später im Admin-Bereich** änderbar.
- UI-Texte, Datums-/Zahlenformate und **Metadaten der Provider** (TMDB, TVDB, Plex) folgen der Systemsprache.
- Weitere Sprachen sollen später ohne Architekturänderung ergänzbar sein (neue Wörterbuchdatei + Provider-Mapping).

Nicht-Ziele (vorerst): Sprache pro Benutzer/Besucher, Sprachpräfix in URLs, Übersetzung von Nutzerinhalten (Reviews), Übersetzung der Handbücher.

## 2. Ist-Zustand (Befund)

| Bereich | Befund |
| --- | --- |
| UI-Texte | Alles hartkodiert deutsch in ~60 Komponenten/Seiten (`src/components`, `src/app`), ca. 12,8k LOC. Kein i18n-Layer. |
| Fehlertexte | `Error('…')` auf Deutsch in `src/lib/*` und API-Routen, werden teils direkt im UI angezeigt. |
| Formate | 67 Stellen mit `'de-DE'`, `toLocaleLowerCase('de')`, `Europe/Berlin` (u. a. `admin.tsx`, `history.tsx`, `stats/page.tsx`, `job-display.ts`). |
| HTML/SEO | `<html lang="de">` in `src/app/layout.tsx`, OG-`locale: 'de_DE'` in `title/[id]/page.tsx`, `metadata` deutsch, `public/feed.xsl`, `feed.xml`, Sitemaps. |
| TMDB | `language=de-DE` fest in `providers.ts` (Z. 162, 206, 227, 342) und `series-catalog.ts` (Z. 43, 49); Fallback-Overview `en-US`. |
| TVDB | Übersetzung fest `…/translations/deu`, Zertifizierung `deu`/`de`. |
| Plex | Liefert Metadaten in der Sprache der Plex-Bibliothek; hat in `mergeMetadata` die **höchste Priorität** (plex 3 > tvdb 2 > tmdb 1). |
| Datenmodell | `media.title/summary/genres/countries/…` sind **einsprachig**; `field_sources` + `locked_fields` steuern Merge/manuelle Edits. |
| Facetten | Genres kanonisch **deutsch** (`src/lib/genres.ts`), Aliase/Reversibilität in `facet_terms`/`facet_aliases` (Migrationen 024–027). Länder sind ISO-Codes (`countries.ts` kennt de+en Namen). |
| Zertifizierung | `certification.ts` normalisiert fest auf „FSK x“ (Region DE). |
| Setup | `proxy.ts` leitet bis zur Admin-Anlage auf `/login`; `LoginForm` (`setupRequired`) → `createInitialAdmin()` in `setup.ts`. Auch Restore-/Transfer-Pfad (`/api/setup/transfer`). |
| Settings | Key/Value-Tabelle, Schlüssel in `settings.ts` (`settingKeys`), Werte verschlüsselt, Fallback `process.env`. |
| Demo | `demo.geza`, `assets/demo/catalog.json` deutsch; Banner deutsch. |
| Nebenfund | `providers.ts` Z. 389/405/421: kaputte Kodierung (`prï¿½ft`) im Log-Text – im Zuge von Phase 3 mitbereinigen. |

## 3. Architekturentscheidungen

1. **Instanz-weite Sprache, keine URL-Präfixe.** Öffentliche Links (Share, Feed, Sitemap, Federation, `/title/[id]`) müssen stabil bleiben. Daher kein `app/[lang]`-Umbau und keine Locale-Negotiation per `Accept-Language` im Normalbetrieb. Die Sprache kommt aus der Settings-Tabelle (`LOCALE`, unverschlüsselter/normaler Wert, Default `de`) und wird pro Request im Root-Layout gelesen (Layout ist bereits `force-dynamic`).
2. **Eigener schlanker i18n-Layer statt Bibliothek.** Das Projekt hat bewusst wenige Dependencies. Typisierte Wörterbücher `src/i18n/de.ts` (Quelle der Wahrheit, bestimmt den Key-Typ) und `src/i18n/en.ts`, `t(key, params)` mit einfacher `{name}`-Interpolation und Plural über `Intl.PluralRules`. Server: `getT()` (liest Locale einmal pro Request, `cache()`), Client: `<I18nProvider>` im Root-Layout. Alternative `next-intl` ist möglich, bringt aber Routing-Annahmen mit, die wir nicht brauchen – Entscheidung in Phase 0 bestätigen. **Vorher** `node_modules/next/dist/docs/01-app/02-guides/internationalization.md` lesen (Next-Version weicht von Trainingswissen ab, siehe AGENTS.md).
3. **Sprache ≠ Region ≠ Zeitzone.** `LOCALE` steuert Sprache/Formate/Provider-Sprache, `CERT_REGION` die Freigabe-Region (Default `DE`), `TIMEZONE` die Zeitzone (Default `Europe/Berlin`). Details in Abschnitt 9.
4. **Übersetzte Metadaten als eigene Tabelle**, nicht durch Überschreiben der Basisspalten (siehe Phase 4). Dadurch gehen beim Sprachwechsel keine Daten verloren und Rückwechsel ist ohne neuen Provider-Abruf möglich.
5. **Genres:** Display-Layer statt Datenmigration. Gespeicherte kanonische (deutsche) Werte bleiben als interne Schlüssel; die Anzeige mappt über eine Tabelle auf das Label der Systemsprache. Das schont `facet_terms`/Aliase/Reversibilität. Unbekannte/eigene Genres werden unverändert angezeigt.
6. **Locale-Typ zentral:** `type Locale = 'de' | 'en'`, `LOCALES`, `DEFAULT_LOCALE='de'`, und je Locale ein Provider-Mapping:

   | Locale | BCP-47 (TMDB) | TVDB | Intl | Zeitzone |
   | --- | --- | --- | --- | --- |
   | de | `de-DE` | `deu` | `de-DE` | wie bisher `Europe/Berlin` (später eigene `TIMEZONE`-Einstellung) |
   | en | `en-US` | `eng` | `en-US` | aus Einstellung `TIMEZONE` |

## 4. Phasen

Jede Phase ist ein eigener PR, jede für sich lauffähig und rückwärtskompatibel (Default `de` ⇒ **kein sichtbarer Unterschied** für Bestandsinstanzen).

### Phase 0 – Grundlagen (klein, risikolos)

- `src/i18n/{config,de,en,index}.ts`: Locale-Typ, Mapping-Tabelle, `t()`, `getLocale()`, `formatDate/Number/RelativeTime` (kapselt `Intl`).
- `LOCALE` zu `settingKeys` (`src/lib/settings.ts`), Validierung gegen `LOCALES`, Env-Fallback `GEZA_LOCALE`/`LOCALE` für Docker/Setup-Skripte (`setup.sh`, `setup.ps1`, `scripts/setup-env.mjs`, `.env.example`).
- `<html lang>` im Root-Layout aus Locale.
- Tests: `t()`-Interpolation/Plural, Key-Parität de/en (Test schlägt fehl, wenn ein Key in einer Sprache fehlt).

Fertig, wenn: App unverändert, `lang` korrekt, neue Unit-Tests grün (`npm run test:unit`, `npm run lint`).

### Phase 1 – Erste Einrichtung und Admin-Auswahl

- **Setup:** `LoginForm` (`setupRequired`) bekommt oben eine Sprachauswahl. Vorbelegung aus `Accept-Language`, sonst `de`. Die Auswahl schaltet die Setup-Seite **sofort** um (Cookie `geza_setup_locale`, nur bis zur Admin-Anlage; danach zählt die Settings-Tabelle). `createInitialAdmin(username, password, owner, locale)` schreibt `LOCALE` in derselben Transaktion (unter `SETUP_LOCK`).
- **Restore/Transfer:** Beim Setup per Archiv (`/api/setup/transfer`) kommt die Sprache aus dem Archiv, sonst bleibt die gewählte. `transfer-format.ts` um `settings.LOCALE` erweitern (Formatversion anheben, Import toleriert alte Archive ohne Feld → `de`).
- **Admin:** Auswahlfeld „Sprache“ im Admin-Bereich (`src/components/admin.tsx`, Bereich Verbindungen/Einstellungen), `POST /api/admin` setzt `LOCALE` über `setSetting`, danach `revalidatePath('/', 'layout')`. Hinweis-Dialog: „Metadaten werden in der neuen Sprache nachgeladen“ mit Option „jetzt im Hintergrund nachladen“ (Phase 4).
- Demo: `setSetting` bleibt in der Demo blockiert; Demo-Locale fix `de` (siehe Phase 6).
- Audit/Log: Änderung der Sprache als Admin-Event loggen.

Fertig, wenn: Neuinstallation fragt Sprache ab; Wechsel im Admin wirkt ohne Neustart; Archiv-Roundtrip erhält die Sprache.

### Phase 2 – Formate und Metadaten-Gerüst der UI

- Alle 67 Stellen `toLocale*('de-DE')`, `Intl.*('de')`, `toLocaleLowerCase('de')` über die zentralen Helfer aus Phase 0 führen (Mechanik, per Codemod/Grep). Zeitzone zunächst unverändert.
- `generateMetadata` (Titel-/Beschreibungs-Templates, OG `locale` `de_DE`/`en_US`), `robots`, Feed-Texte (`src/lib/feed.ts`, `feed.xml`), `public/feed.xsl` (statische Texte → vom Feed mit `xml:lang` und lokalisierten Labels versorgen oder XSL serverseitig rendern).
- Intern verglichene Strings prüfen: `catalog.ts`/Suchfilter, die auf deutsche Anzeigewerte matchen (z. B. „Gesehen“, „Kein Review“), müssen auf Schlüssel statt Anzeigetexte umgestellt werden.

Fertig, wenn: mit `LOCALE=en` erscheinen Daten/Zahlen englisch formatiert, mit `de` byte-identisch zu vorher.

### Phase 3 – UI-Strings extrahieren

Reihenfolge nach Sichtbarkeit und Risiko; je Gruppe ein PR:

1. Navigation, Layout, Login, Fehlerseiten (`navigation.tsx`, `layout.tsx`, `login.tsx`, `error.tsx`, `not-found.tsx`).
2. Öffentliche Seiten: Katalog, Detail, Suche, Statistik, Verlauf, Sammlungen, Serien (`catalog.tsx`, `media-detail.tsx`, `search.tsx`, `stats`, `history`, `collections`, `series-catalog.tsx`, `season-selector.tsx`).
3. Editor/Bewertung/Review (`editor.tsx`, `review-*`, `mention-editor.tsx`, `scrobble-dialog.tsx`).
4. Admin: Verbindungen, Jobs, Logs, Facetten, Rumpelkammer, Transfer, Freunde (`admin.tsx`, `facet-admin.tsx`, `rumpelkammer.tsx`, `transfer.tsx`, `friends-admin.tsx`, `job-*`).
5. **Fehlermeldungen aus `src/lib` und API-Routen:** Statt Klartext `Error('…')` werfen wir `AppError(code, params)`; Übersetzung beim Rendern/in der API-Antwort. Das ist der aufwendigste Teil, weil Texte teils persistiert werden (Job-Reports, Logs).
6. **Logs/Job-Historie:** Entscheidung: **bleiben deutsch** (Admin-/Diagnosedaten, Export bleibt support-tauglich). Nur umgebende UI (Spaltenköpfe, Filter, Buttons) wird übersetzt. Keine Schemaänderung an Logs.
7. Nebenfund beheben: kaputte Kodierung in `providers.ts` (Z. 389/405/421).

Hilfsmittel: ESLint/Test, der neue hartkodierte deutsche Literale in `src/components` und `src/app` meldet (einfacher Regex-Check in `tests/i18n.test.ts`, Allowlist für Markennamen und `docs`).

Fertig, wenn: `LOCALE=en` zeigt keine deutschen Restsätze in den Hauptpfaden; Parität-Test grün.

### Phase 4 – Provider-Metadaten nach Systemsprache

Kern des Auftrags. Zunächst ein Provider-Kontext statt fest verdrahteter Strings:

```ts
// src/lib/provider-locale.ts
export const providerLocale = (l: Locale) => PROVIDER_LOCALES[l]; // { tmdb:'de-DE', tvdb:'deu', plexLang:'de' }
```

**Datenmodell (Migration `030_media_localizations.sql`):**

```sql
CREATE TABLE media_localizations (
  media_id   text NOT NULL REFERENCES media(id) ON DELETE CASCADE,
  locale     text NOT NULL,
  title      text,
  summary    text,
  field_sources jsonb NOT NULL DEFAULT '{}',   -- title/summary → provider
  locked_fields text[] NOT NULL DEFAULT '{}',  -- manuell gepflegt je Sprache
  fetched_at timestamptz,
  PRIMARY KEY (media_id, locale)
);
```

- Sprachabhängig: `title`, `summary` (ggf. später `tagline`), Episoden-/Staffeltitel.
- Sprachneutral, bleiben in `media`: `original_title`, `year`, `countries` (ISO), `directors`, `actors`, `runtime`, `poster`, Ratings, IDs. Genres bleiben kanonische Schlüssel (Display-Layer, Entscheidung 5).
- **Migration der Bestandsdaten:** Bestehende `media.title/summary` werden als `locale='de'` übernommen (Annahme: bisher fest `de-DE`). `media.title/summary` bleiben als **Fallback-Spalten** (Kompatibilität für Feed, Export, Federation, Tests) und werden bei Systemsprache `de` weiter gepflegt; Lesezugriffe gehen über einen View/Helper `localizedMedia(locale)` mit `COALESCE(l.title, m.title)`.
- Wichtig: Der Katalog **sortiert/sucht** nach Titel (`catalog.ts`, `mentions`, `025_mention_search.sql`) → Suchindizes um die lokalisierten Titel erweitern (Original- + lokalisierter Titel), damit Suche in beiden Sprachen trifft.

**Provider-Anpassungen:**

- **TMDB** (`providers.ts`, `series-catalog.ts`): `language` aus `providerLocale`; Fallback-Kette `Systemsprache → en-US → originaler Titel/Overview` (heute nur Overview-Fallback auf en-US, dies auf den Titel ausdehnen: TMDB liefert bei fehlender Übersetzung oft den Originaltitel, Overview leer). `append_to_response=release_dates,content_ratings` unverändert (Region bleibt DE). Auch `searchTmdb`, `fetchTmdbDetails`, `fetchRecoveryFacets`, `tmdb-search`-Route.
- **TVDB**: `translations/${tvdbLang}` mit Fallback `eng` → Original (heute `deu` fest).
- **Plex**: Plex liefert die Sprache der Bibliothek, **nicht** der Geza-Systemsprache. Plan: Beim Plex-Abruf Antwortsprache nicht erzwingen, sondern gegen die Systemsprache **kennzeichnen**: Plex-Texte werden nur dann als `locale`-Eintrag geschrieben, wenn die Bibliothekssprache (aus `/library/sections` → `language`) zur Systemsprache passt; sonst nur sprachneutrale Felder (Laufzeit, Länder, Personen, Ratings). Bibliothekssprache im Admin anzeigen („Plex-Bibliothek: Deutsch – passt/passt nicht zur Systemsprache“). Prüfen in Phase 4a, ob Plex pro Request eine Sprache akzeptiert (`X-Plex-Language`), bevor dies zugesagt wird.
- **Prioritäten in `mergeMetadata`**: Heute plex>tvdb>tmdb für alle Felder. Für lokalisierte Felder gilt neu: Eintrag in passender Sprache schlägt Eintrag in fremder Sprache, erst dann die Provider-Priorität. Ohne diese Regel würde ein deutscher Plex-Titel bei `LOCALE=en` einen englischen TMDB-Titel verdrängen.
- **Review-Module** (`filmdienst`, `wortvogel`) sind deutschsprachige Quellen: bleiben, in der UI als „(Deutsch)“ gekennzeichnet; keine Übersetzung.
- **Federation** (`federation.ts`, Freundes-Reviews): Abgleich läuft über Provider-IDs, nicht Titel – sprachunabhängig. Freundes-Reviews bleiben Originaltext. Instanzen mit unterschiedlicher Sprache funktionieren damit; im Federation-Info-Endpunkt `locale` als Information ergänzen (additiv, abwärtskompatibel).

**Sprachwechsel / Nachladen:**

- Neuer Job-Typ „Metadaten-Sprache nachladen“ über die vorhandene Job-Infrastruktur (`job-history`, `plex-jobs`, `scripts/worker.ts`), Batches, abbrechbar, Fortschritt in `/admin/jobs`. Berücksichtigt `locked_fields` (manuell gepflegte Titel/Summaries der neuen Sprache werden nie überschrieben).
- Bis ein Titel nachgeladen ist, greift die Fallback-Kette `locale → de → Basisspalte` (UI zeigt nie leer).
- Neue Titel (Plex-Webhook, Trakt-Import, Scrobble) holen immer direkt in der Systemsprache.
- Manuelle Edits im Editor (`editor.tsx`, `locked_fields`) gelten für die **aktuelle Systemsprache**; beim Sperren eines Feldes wird `media_localizations.locked_fields` gesetzt.

Fertig, wenn: Instanz auf `en` umstellen → Job lädt Titel/Summaries; Detailseite, Suche, Feed zeigen englische Texte; Zurückstellen auf `de` zeigt sofort die vorhandenen deutschen Texte ohne Provider-Abruf; manuell gesperrte Felder bleiben.

### Phase 5 – Facetten (Genres/Länder)

- `genres.ts`: Zusätzlich je kanonischem Genre englisches Label (Tabelle existiert implizit in den Aliasen: `Abenteuer ↔ Adventure` …). Neue Funktion `genreLabel(value, locale)`. Anzeige in Katalog, Filter, Detail, Stats, Feed.
- `countries.ts`: `countryName(code, locale)` auf Basis der vorhandenen de/en-Namen (oder `Intl.DisplayNames`).
- Facetten-Admin (`facet-admin.tsx`) zeigt kanonischen Wert + lokalisiertes Label; Aliasbearbeitung bleibt unverändert (Schlüssel).
- Sortierung/Gruppierung nach lokalisiertem Label per `Intl.Collator(locale)`.
- Kein Umbau von `facet_terms`/`facet_aliases`; spätere Umstellung auf neutrale Schlüssel bleibt möglich (eigene Migration).

### Phase 6 – Demo, Doku, Release

- Demo: Locale fix `de`; optional später Demo-Katalog zweisprachig.
- Doku: `docs/manual.md`/`README.md` Abschnitt „Sprache“; englische README als Folgeaufgabe. `.env.example`, `setup.*` um Spracheintrag ergänzen. Release-Notes `docs/releases/v1.8.0.md`.
- Abnahme-Checkliste in `docs/ABNAHME.md` ergänzen.

## 5. Tests

- Unit: i18n-Kern, Key-Parität, Provider-Mapping, `mergeMetadata` mit Sprachpriorität, Genre-/Länderlabels, Transfer-Roundtrip mit/ohne `LOCALE`.
- Integration/HTTP-Checks: Setup mit `en` → Seiten englisch; Admin-Wechsel; TMDB-Calls enthalten korrekten `language`-Parameter (Provider-Mock via `safe-fetch`/`loggedFetch`).
- Regression: Mit `LOCALE=de` Snapshot-Vergleich zentraler Seiten (HTML-Text) vor/nach Phase 2/3.
- Migration: `030` gegen Kopie einer produktiven DB (Testdaten `demo.geza`), Rollback-Plan siehe unten.

## 6. Risiken und Gegenmaßnahmen

| Risiko | Gegenmaßnahme |
| --- | --- |
| Plex-Sprache ≠ Systemsprache überschreibt Titel | Sprachpriorität im Merge, Bibliothekssprache anzeigen (Phase 4) |
| TMDB-Rate-Limits beim Komplett-Nachladen | gedrosselter Batch-Job, fortsetzbar, nur fehlende Locale-Einträge |
| Fehlende Übersetzungen bei TMDB (leer/Originaltitel) | Fallback-Kette mit en-US, sichtbar als „nicht übersetzt“ im Admin (Zähler) |
| Persistierte deutsche Texte (Logs, Job-Reports) | Entscheidung „Logs bleiben Deutsch“, UI-Texte rund herum übersetzt |
| Textvergleiche auf Anzeigewerten | Audit in Phase 2, auf Schlüssel umstellen |
| Große Diff-Menge in Phase 3 | in Gruppen schneiden, Parität-Test + Hardcode-Check als Sicherung |
| Archiv-Kompatibilität (`transfer-format`) | additive Felder, Importer tolerant, Formatversion dokumentieren |
| Rückbau | Migration 030 additiv (neue Tabelle); `media.title/summary` bleiben gepflegt → Revert des Codes ohne Datenverlust möglich |

## 7. Aufwandsschätzung (grob)

| Phase | Umfang |
| --- | --- |
| 0 Grundlagen | 0,5 Tag |
| 1 Setup + Admin | 1 Tag |
| 2 Formate/Metadaten | 1 Tag |
| 3 Strings extrahieren | 3–4 Tage (größter Block, mechanisch) |
| 4 Provider + Datenmodell + Job | 3–4 Tage |
| 5 Facetten | 1 Tag |
| 6 Doku/Release | 0,5 Tag |

## 8. Entscheidungen (getroffen am 2026-10-15)

| # | Frage | Entscheidung | Folge im Plan |
| --- | --- | --- | --- |
| 1 | Logs/Job-Texte | **Bleiben deutsch** | Phase 3 Punkt 6: keine Message-Keys; Logs/Diagnose-Export unverändert |
| 2 | Freigabe-Region | **`CERT_REGION` einstellbar** | Neues Setting, Phase 2b; Zertifizierung nicht mehr fest „FSK“ |
| 3 | Zeitzone | **Eigene Einstellung `TIMEZONE`** | Neues Setting, Phase 2b; ersetzt alle `Europe/Berlin` |
| 4 | Englisch | **`en-US`** | Provider-Mapping en → `en-US`/`eng`, Intl `en-US` |
| 5 | i18n-Bibliothek | **Eigener Layer** | Phase 0 wie beschrieben, keine neue Dependency |
| 6 | Nachladen nach Sprachwechsel | **Auf Knopfdruck** | Kein Auto-Start; Admin zeigt Zähler „n Titel nicht in Sprache x“ + Button |

## 9. Ergänzung: `CERT_REGION` und `TIMEZONE` (Phase 2b)

- **`CERT_REGION`** (ISO-3166-1, Default `DE`, Auswahl: DE, AT, CH, US, GB, FR …): Steuert, welches Land aus TMDB `release_dates`/`content_ratings` und TVDB `contentRatings` gelesen wird (heute fest `DE`/`deu`). `normalizeCertification(raw, region)` formatiert regionsabhängig (`FSK 12`, `PG-13`, `BBFC 15` …). Plex `contentRating` wird nur ausgewertet, wenn das Präfix (`de/…`) zur Region passt.
- **Bestandsdaten:** `media.certification` enthält bereits „FSK x“. Beim Regionswechsel werden Werte **nicht** automatisch gelöscht; Neuabruf nur über den Nachlade-Knopf (gleicher Job wie Sprache, Option „Freigaben aktualisieren“). Filter nach Freigabe (`catalog.ts`, Facetten) müssen mit gemischten Werten umgehen.
- **Setup:** Region wird bei der Ersten Einrichtung aus der Sprache vorbelegt (de→DE, en→US) und ist änderbar.
- **`TIMEZONE`** (IANA-Name, Default `Europe/Berlin`, validiert via `Intl.supportedValuesOf('timeZone')`): Setup-Vorbelegung aus Browser-Zeitzone. Zentraler Helper `formatDate(…)` nutzt sie; die Stellen mit `Europe/Berlin` (19 Dateien) und `sv-SE`/`en-CA`-Hilfsformatierung in `editor.tsx`/`scrobble-dialog.tsx` (lokale Datetime-Eingaben) werden auf die Einstellung umgestellt. Server-seitig berechnete Tages-/Monatsgrenzen (Statistiken, Historie, Feed-Karenzzeit) in SQL prüfen (`AT TIME ZONE`).

## 10. Risikoeinschätzung je Änderung

Skala: **Eintritt** (wie wahrscheinlich ein Fehler) × **Schaden** (Auswirkung), jeweils niedrig/mittel/hoch. „Rückbau“ = wie leicht rückgängig.

| # | Änderung | Eintritt | Schaden | Gesamt | Haupt-Risiko | Absicherung | Rückbau |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0a | i18n-Kern (`t()`, Locale-Typ, Tests) | niedrig | niedrig | **niedrig** | keines funktional; rein additiv | Unit-Tests | trivial |
| 0b | Settings `LOCALE`/`CERT_REGION`/`TIMEZONE` + Env-Fallback | niedrig | mittel | **niedrig** | Ungültiger Wert in Settings/Env legt Seiten lahm | Validierung + Fallback auf Default, nie werfen | Setting löschen |
| 1a | Sprachauswahl im Setup | mittel | hoch | **mittel** | Setup ist Pflichtweg, `proxy.ts`/Restore-Pfad/Advisory-Lock; Fehler blockiert Neuinstallation | `tests/setup.test.ts` erweitern, Restore-Szenario testen, Locale optional (Default `de`) | Feld ignorieren |
| 1b | Sprache im Admin ändern | niedrig | mittel | **niedrig** | Layout-Cache zeigt alte Sprache | `revalidatePath` + Test | Setting zurück |
| 1c | Transfer-Format um Locale erweitern | mittel | hoch | **mittel** | Archivkompatibilität (Export/Import älterer Versionen, Datenverlust beim Restore) | additive Felder, Importer tolerant, Roundtrip-Tests mit altem Archiv (`demo.geza`) | Feld ignorieren |
| 2a | Formate (67 Stellen) auf Helper | niedrig | niedrig | **niedrig** | Optische Abweichung, Hydration-Mismatch bei Client/Server-Formaten | Snapshot-Vergleich unter `de`, feste Locale/TZ auch im Client aus Provider | per Revert |
| 2b | `TIMEZONE` | mittel | mittel | **mittel** | Tages-/Monatsgrenzen in SQL (Stats, Verlauf, Scrobbles) verschieben sich; Datetime-Eingaben im Editor | Tests mit Grenzwerten (23:30/00:30, Sommerzeit), Default unverändert | Setting auf Berlin |
| 2c | `CERT_REGION` | mittel | mittel | **mittel** | Gemischte Freigabewerte, Filter/Facetten, TVDB-Ländercodes (`deu` vs. ISO) | Mapping-Tabelle ISO↔TVDB, Tests je Region, kein automatisches Überschreiben | Region zurück auf DE |
| 2d | Meta/OG/Feed/`feed.xsl` lokalisieren | niedrig | mittel | **niedrig** | Feed-Reader/Federation erwarten stabile Struktur; Sitemaps | nur Texte ändern, Struktur unverändert, `feed-check` | Revert |
| 2e | Textvergleiche auf Anzeigewerte auf Schlüssel | mittel | mittel | **mittel** | Unentdeckte Stellen brechen Filter/Suche nur bei `en` | Grep-Audit + Integrationstests unter beiden Sprachen | Revert |
| 3a | UI-Strings extrahieren (viele PRs) | hoch | niedrig | **mittel** | Tippfehler, fehlende Keys, falsche Platzhalter, Layout-Überlauf (englisch kürzer/länger) | Typisierte Keys, Parity-Test, Hardcode-Check, visuelle Stichprobe | je PR |
| 3b | Fehlermeldungen (`AppError`-Codes) | mittel | mittel | **mittel** | Code verlässt sich auf `error.message`-Text (z. B. Vergleiche, Tests); persistierte Texte | Grep nach `.message`-Auswertung, Übergangs-Wrapper der Klartext behält | Revert |
| 3c | Kodierungsfehler `providers.ts` | niedrig | niedrig | **niedrig** | keines | – | trivial |
| 4a | Tabelle `media_localizations` + Backfill (Migration 030) | mittel | hoch | **mittel–hoch** | Migration auf Produktivdaten, Annahme „Bestand = de“ falsch bei manuell gepflegten Texten; Größe | Migration additiv, Basisspalten bleiben, Backup (`scripts/backup.*`) vorab, Test auf DB-Kopie | Tabelle droppen, kein Datenverlust |
| 4b | Merge-Logik mit Sprachpriorität | mittel | hoch | **hoch** | `mergeMetadata` ist Kern der Anreicherung (Locks, `field_sources`, `locked_fields`); Regression überschreibt Texte oder lässt Titel leer | Charakterisierungstests **vor** dem Umbau, Matrixtest (Quelle × Sprache × gesperrt), Feature-Flag | Flag aus |
| 4c | TMDB/TVDB Sprachparameter + Fallbackkette | niedrig | mittel | **niedrig–mittel** | Mehr Requests (en-US-Fallback für Titel), Rate-Limits | Fallback nur bei leerem Feld, Cache pro Lauf | Revert |
| 4d | Plex-Sprachprüfung (Bibliothekssprache) | mittel | mittel | **mittel** | Plex-API liefert Sprache evtl. nicht wie angenommen | Spike vor Umsetzung, im Zweifel Plex-Texte nur bei `de` nutzen wie bisher | Revert |
| 4e | Nachlade-Job (Knopfdruck) | mittel | mittel | **mittel** | Lange Laufzeit, Rate-Limits, Konflikt mit Plex-Scan/Jobs | vorhandene Job-Infrastruktur + Konfliktprüfung (`job-conflict`), Batches, abbrechbar | Job nicht starten |
| 4f | Suche/Sortierung über lokalisierte Titel | mittel | mittel | **mittel** | Performance (Index), Sortierreihenfolge ändert sich, Mentions-Suche (Migration 025) | Index auf `(locale,title)`, `scripts/benchmark.ts`, Collator pro Locale | Index/Query zurück |
| 5 | Genre-/Länder-Labels | niedrig | niedrig | **niedrig** | Unbekannte Genres, Sortierung/Gruppierung | Fallback auf Rohwert, Test auf Vollständigkeit der Tabelle | Revert |
| 6 | Demo/Doku/Release | niedrig | niedrig | **niedrig** | Demo-Reset/-Safety-Checks | `test:demo:*` | Revert |

**Gesamteinschätzung:** Hochrisiko-Punkte sind 4b (Merge-Logik) und 4a (Migration). Beide werden durch Tests vor dem Umbau, additive Schemaänderung und Feature-Flag eingegrenzt. Alles andere ist überwiegend mechanisch und per Revert zurückdrehbar. Empfohlene Reihenfolge der Auslieferung zur Risikominimierung: 0 → 1 → 2a/2d → 3 → **Backup-Hinweis** → 4a → 4c → 4b (hinter Flag) → 4d/4e/4f → 2b/2c → 5 → 6. 2b/2c werden bewusst nach 4 gezogen, weil sie Datenbestände und SQL-Zeitgrenzen berühren und eigene Tests brauchen.

## 11. Voraussetzungen vor Start

- Frisches Backup und Test-DB-Kopie (`scripts/backup.sh|ps1`, `demo.geza`).
- Charakterisierungstests für `mergeMetadata`, `normalizeCertification`, Statistik-/Verlaufsabfragen mit Zeitgrenzen.
- Spike: Plex-Sprachverhalten klären (Phase 4d).
- Feature-Flag `LOCALIZED_METADATA` (Env/Setting) für 4b, bis Abnahme.

## 12. Revision: Sprachwechsel im laufenden Betrieb (ersetzt Nachlade-Verhalten aus Phase 4)

Leitprinzip: **Ein Sprachwechsel verändert niemals vorhandene Daten.** Neue Sprachversionen entstehen nur additiv, nur auf ausdrücklichen Wunsch.

**Ablauf**

1. Admin ändert die Systemsprache. Es wird nur das Setting `LOCALE` geschrieben, sonst nichts.
2. Direkt danach erscheint ein Dialog mit Zähler („1.234 Titel liegen nur in Deutsch vor“) und drei Optionen:
   - **Jetzt zusätzlich in neuer Sprache laden** → Hintergrund-Job (Fortschritt/Abbruch in `/admin/jobs`).
   - **Später** → nichts passiert. Hinweis bleibt im Admin sichtbar (Zähler + Button).
   - **Nicht migrieren** → Hinweis wird ausgeblendet; es bleibt nur der Einzel-Button (Punkt 4).
3. Der Job **legt zusätzliche** `media_localizations`-Einträge an. Vorhandene Texte (alte Sprache) bleiben unverändert erhalten und jederzeit abrufbar; Rückwechsel der Systemsprache ist verlustfrei.
4. **Detailseite:** Entspricht die vorhandene Textsprache nicht der Systemsprache, zeigt sie einen Hinweis („Titel/Beschreibung liegen auf Deutsch vor“) mit Button **„In English nachladen“** für genau diesen Titel (nur für Admin; Ausführung über denselben Provider-Pfad wie der Job, ein Titel, sofort). Nach Erfolg zeigt die Seite die neue Sprache.
5. **Anzeige-Regel (Fallback):** `Text in Systemsprache → vorhandene andere Sprache (Kennzeichnung) → Original`. Nie leer, nie stillschweigend gemischt: Titel in Fremdsprache bekommen in Listen ein dezentes Sprachkürzel, auf der Detailseite den Hinweis aus Punkt 4.
6. **Neue Titel** nach dem Wechsel (Plex-Webhook, Import, Scrobble) werden direkt in der Systemsprache geladen; der Katalog ist dadurch vorübergehend gemischtsprachig, das ist gewollt und gekennzeichnet.

**Datenmodell-Ergänzung**

- `media_localizations` bekommt für jede Sprache eine eigene Zeile; die Sprache der **bisherigen** Basisspalten wird beim Backfill (Migration 030) als `locale='de'`-Zeile festgehalten (Annahme: Bestand wurde bisher mit `de-DE` geladen; Admin kann im Dialog korrigieren, falls die Instanz anders betrieben wurde).
- Basisspalten `media.title/summary` bleiben unverändert (Legacy-Fallback für Feed, Export, Federation, Tests) und werden nach dem Wechsel **nicht** überschrieben.
- Manuell gepflegte/gesperrte Texte (`locked_fields`) gehören zur Sprachzeile, in der sie erfasst wurden, und werden nie vom Nachladen berührt.
- Sprachneutrale Felder (Länder, Personen, Laufzeit, Ratings, Poster) werden vom Nachladen **nicht** angefasst; nur `title`, `summary` und Episoden-/Staffeltitel.

**Auswirkung auf Risiko (Delta zu Abschnitt 10)**

| # | Änderung | vorher | jetzt | Begründung |
| --- | --- | --- | --- | --- |
| 1b | Sprache im Admin ändern | niedrig | **niedrig** | Schreibt nur ein Setting, keine Datenänderung |
| 4b | Merge-Logik mit Sprachpriorität | hoch | **mittel–hoch** | Weiterhin Kern-Umbau, aber kein Überschreiben vorhandener Texte: Merge schreibt in die Zeile der Zielsprache, die Basisspalten bleiben unberührt. Fehler sind dadurch lokal und reversibel |
| 4e | Nachlade-Job | mittel | **niedrig–mittel** | Rein additiv, auf Bestätigung, abbrechbar, kein Datenverlust möglich; Restrisiko Laufzeit/Rate-Limit |
| 4g (neu) | Einzel-Button auf Detailseite | – | **niedrig** | Ein Titel, Admin-only, nutzt vorhandenen Provider-Pfad; Risiko: Doppel-Klick/Konflikt mit laufendem Job → `job-conflict`-Prüfung bzw. Sperre pro Titel |
| 4h (neu) | Mischsprachige Anzeige + Kennzeichnung | – | **mittel** | UI-Logik an vielen Stellen (Liste, Detail, Suche, Feed, OG). Risiko: inkonsistente Fallbacks. Absicherung: **ein** zentraler Resolver `localizedText(media, locale)`, nirgends eigenes Fallback; Test für alle Zustandskombinationen |
| 4f | Suche/Sortierung | mittel | **mittel** | Unverändert; Mischsprache macht Sortierung nach Titel uneinheitlich → Sortierschlüssel immer aus der angezeigten Sprachzeile bilden, Suche über alle vorhandenen Sprachzeilen + Originaltitel (ein Treffer in jeder Sprache) |
| 4a | Migration 030 | mittel–hoch | **mittel** | Additiv; Annahme „Bestand = de“ ist durch den Korrekturdialog abgefangen, Basisspalten bleiben als Rückfallebene |

**Gesamtbild:** Dein Vorschlag senkt das Risiko merklich, weil die zwei teuersten Fehlerklassen entfallen: (a) Überschreiben vorhandener Texte beim Sprachwechsel und (b) ein Massen-Job, der ungefragt läuft. Neu hinzu kommt vor allem die Mischsprachigkeit (4h). Sie ist ein Anzeige-, kein Datenrisiko und mit einem zentralen Resolver gut beherrschbar. Das höchste verbleibende Risiko ist weiterhin der Umbau von `mergeMetadata` (4b), abgesichert durch Charakterisierungstests und Feature-Flag.

**Anpassung der Auslieferungsreihenfolge:** … → 4a → 4c → 4h (Resolver + Anzeige, noch mit nur einer Sprache wirkungslos) → 4b (hinter Flag) → 4g → 4e → 4d/4f → 2b/2c → 5 → 6. Der Resolver kommt vor dem Schreibpfad, damit die Lese-Seite getestet ist, bevor es überhaupt zweite Sprachzeilen gibt.
