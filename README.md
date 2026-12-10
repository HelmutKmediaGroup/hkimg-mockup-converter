# HKIMG MockUp-Converter

Eigene Logos fotorealistisch auf Produkte setzen – mit Perspektive, Stofffalten, Licht und Veredelung. Läuft als installierbare App (PWA) auf Android, iOS und Windows. Alles wird direkt im Gerät berechnet. Kein Logo und kein Foto wird hochgeladen.

## Version 1.0 – Textil

- **Produkte:** T-Shirt und Hoodie (Vorder- und Rückseite, schwarz und weiß) als HKIMG-Vorlagen oder eigenes Produktfoto
- **Logo-Eingabe:** SVG, PDF, AI (PDF-kompatibel), PNG, JPG, WebP; bis 300 MB pro Datei. JPG/PNG ohne Transparenz werden automatisch freigestellt. EPS wird bewusst abgelehnt (Ghostscript steht unter AGPL).
- **Druckzonen:** automatisch gesetzt, mehrere gleichzeitig (z. B. Brust Mitte + Brust links), Ecken ziehen für Perspektive, Fläche ziehen zum Verschieben, Größe, Drehung, Wölbung
- **Freistellung:** Vorlagen mit nachbearbeiteten KI-Masken (Lücken zwischen Ärmel und Körper offen). Eigene Fotos werden direkt im Gerät freigestellt: auf Rechnern mit WebGPU mit der Präzisions-KI **BiRefNet lite** (1024 px, erkennt schmale Lücken), sonst automatisch mit der schnellen KI U²-Net. Kein Bild verlässt das Gerät.
- **Modell-Bereitstellung:** Die GitHub-Aktion „BiRefNet-Modell bereitstellen“ holt das Modell einmalig von Hugging Face, prüft die SHA-256-Prüfsumme und legt es in Teilen unter `ki/birefnet/` ab (manuell erneut startbar unter Actions).
- **Realismus:** Licht und Schatten aus dem Foto, Stoffverzug durch Falten, Stoffstruktur, Kordeln liegen über dem Druck
- **Veredelungen:** Digitaldruck, Siebdruck, DTF, Sublimation, Stick, Prägung, Blindprägung, Heißfolie Gold/Silber, Spot-UV, Lasergravur – mit Hinweis bei unpassenden Kombinationen
- **Ausgabe:** PNG, JPG, WebP, PDF, PSD mit Ebenen; bis 6000 px; Hintergrund behalten oder transparent
- **Stapel:** Logo mit einem Klick auf alle Vorlagen, Download als ZIP
- **Freigabe-PDF:** HKIMG-Layout mit Kundenname, Datum, Knopf „Freigabe erteilen“ (E-Mail an Helmut-Kammermeier@hk-media-group.de)
- **Eigene Vorlagen:** Produktfotos mit Zonen dauerhaft speichern, auch je Kunde (bleiben im Gerät)
- **Video:** fertiger Prompt plus Startbild für Google Veo, Kling, Seedance oder Higgsfield

## Folgt

| Version | Inhalt |
| --- | --- |
| 1.1 | Cap |
| 2–10 | Tasse, Kissen, Kugelschreiber, Handtasche, Flasche, Dose, Tube, Faltschachtel, Stofftasche |
| Backend | KI-Veredelung (Nano Banana 2 / Flux Kontext), Video direkt aus der App, Download-Abfrage mit Double-Opt-In, Freigabe-Protokoll |
| 3D | GLB-Modelle frei drehbar |

## Dateien

| Datei | Zweck |
| --- | --- |
| `index.html` | Oberfläche im HKIMG-Glas-Design (wie Vektor-Converter) |
| `app.js` | Bedienung, Zonen, Export, Freigabe |
| `engine.js` | WebGL-2-Render-Engine (Homografie, Falten, Licht, Veredelungen) |
| `io.js` | Logo lesen, Freistellen, PDF/PSD/ZIP, Freigabe-PDF, eigene Vorlagen |
| `templates.js` | Produkte, Vorlagen, Druckzonen, Veredelungen |
| `vorlagen/` | Grundmotive (KI-generiert mit Nano Banana über Higgsfield), Freistellmasken, Kordel-Masken |
| `sw.js` | Offline-Cache |
| `vendor/` | Bibliotheken (siehe unten) |

## Neue Vorlage hinzufügen

1. Foto (frontal, ruhiger Hintergrund) nach `vorlagen/` legen, Vorschau `*.thumb.jpg` (300 × 400) und Freistellmaske `*.mask.png` (weiß = Produkt) dazu.
2. In `templates.js` einen Eintrag mit Druckzonen ergänzen (Werte 0–1 vom Bildrand).
3. In `sw.js` die Dateien in die Liste aufnehmen und die Cache-Version hochzählen.

## Lizenzen der Bibliotheken

Keine Copyleft-Bausteine.

| Bibliothek | Lizenz |
| --- | --- |
| jsPDF 4.2 | MIT |
| JSZip 3.10 | MIT (Doppellizenz MIT/GPLv3, genutzt unter MIT) |
| ag-psd 34.2 | MIT |
| PDF.js 4.10 | Apache 2.0 |
| U²-Net (KI-Freistellung, wie im Vektor-Converter) | Apache 2.0 |
| BiRefNet lite (Präzisions-Freistellung, onnx-community/BiRefNet_lite-ONNX) | MIT |
| ONNX Runtime Web (WASM und WebGPU) | MIT |
| Schriften Montserrat, Inter, IBM Plex Mono | SIL Open Font License 1.1 |

## Hosting

GitHub Pages im Repo `HelmutKmediaGroup/hkimg-mockup-converter` (Branch `main`, Ordner `/`). Läuft unabhängig neben Vektor-Converter und Einteilungsbogen; jede App nutzt einen eigenen Cache-Namen.
