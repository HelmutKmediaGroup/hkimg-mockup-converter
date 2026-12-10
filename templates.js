/* HKIMG MockUp-Converter – mitgelieferte Grundmotive (Version 1.0: Textil).
   Zonen in Bildanteilen (0–1): [links, oben, rechts, unten]. Die App legt das Logo seitenrichtig in diese Fläche. */

export const PRODUCTS = [
  { id: "tshirt", name: "T-Shirt", ver: "1.0", ready: true, kind: "textil" },
  { id: "hoodie", name: "Hoodie", ver: "1.0", ready: true, kind: "textil" },
  { id: "cap", name: "Cap", ver: "1.1", ready: false, kind: "textil" },
  { id: "tasse", name: "Tasse", ver: "2", ready: false, kind: "hart" },
  { id: "kissen", name: "Kissen", ver: "3", ready: false, kind: "textil" },
  { id: "kuli", name: "Kugelschreiber", ver: "4", ready: false, kind: "hart" },
  { id: "handtasche", name: "Handtasche", ver: "5", ready: false, kind: "textil" },
  { id: "flasche", name: "Flasche", ver: "6", ready: false, kind: "hart" },
  { id: "dose", name: "Dose", ver: "7", ready: false, kind: "hart" },
  { id: "tube", name: "Tube", ver: "8", ready: false, kind: "hart" },
  { id: "faltschachtel", name: "Faltschachtel", ver: "9", ready: false, kind: "karton" },
  { id: "stofftasche", name: "Stofftasche", ver: "10", ready: false, kind: "textil" }
];

export const TEMPLATES = [
  { id: "tshirt-schwarz-vorne", product: "tshirt", name: "T-Shirt schwarz", view: "vorne", color: "schwarz",
    img: "vorlagen/tshirt-schwarz-vorne.jpg", mask: "vorlagen/tshirt-schwarz-vorne.mask.png",
    zones: [{ id: "brust", name: "Brust Mitte", rect: [0.34, 0.24, 0.66, 0.50] },
            { id: "herz", name: "Brust links", rect: [0.575, 0.215, 0.70, 0.30] }] },
  { id: "tshirt-weiss-vorne", product: "tshirt", name: "T-Shirt weiß", view: "vorne", color: "weiß",
    img: "vorlagen/tshirt-weiss-vorne.jpg", mask: "vorlagen/tshirt-weiss-vorne.mask.png",
    zones: [{ id: "brust", name: "Brust Mitte", rect: [0.33, 0.22, 0.67, 0.48] },
            { id: "herz", name: "Brust links", rect: [0.565, 0.20, 0.695, 0.285] }] },
  { id: "tshirt-schwarz-hinten", product: "tshirt", name: "T-Shirt schwarz", view: "hinten", color: "schwarz",
    img: "vorlagen/tshirt-schwarz-hinten.jpg", mask: "vorlagen/tshirt-schwarz-hinten.mask.png",
    zones: [{ id: "ruecken", name: "Rücken", rect: [0.31, 0.21, 0.69, 0.50] },
            { id: "nacken", name: "Nacken", rect: [0.44, 0.15, 0.56, 0.195] }] },
  { id: "hoodie-schwarz-vorne", product: "hoodie", name: "Hoodie schwarz", view: "vorne", color: "schwarz",
    img: "vorlagen/hoodie-schwarz-vorne.jpg", mask: "vorlagen/hoodie-schwarz-vorne.mask.png", occ: "vorlagen/hoodie-schwarz-vorne.occ.png",
    zones: [{ id: "brust", name: "Brust Mitte", rect: [0.36, 0.34, 0.64, 0.54] },
            { id: "herz", name: "Brust links", rect: [0.57, 0.31, 0.68, 0.38] }] },
  { id: "hoodie-weiss-vorne", product: "hoodie", name: "Hoodie weiß", view: "vorne", color: "weiß",
    img: "vorlagen/hoodie-weiss-vorne.jpg", mask: "vorlagen/hoodie-weiss-vorne.mask.png", occ: "vorlagen/hoodie-weiss-vorne.occ.png",
    zones: [{ id: "brust", name: "Brust Mitte", rect: [0.35, 0.345, 0.65, 0.53] },
            { id: "herz", name: "Brust links", rect: [0.565, 0.33, 0.675, 0.40] }] },
  { id: "hoodie-schwarz-hinten", product: "hoodie", name: "Hoodie schwarz", view: "hinten", color: "schwarz",
    img: "vorlagen/hoodie-schwarz-hinten.jpg", mask: "vorlagen/hoodie-schwarz-hinten.mask.png",
    zones: [{ id: "ruecken", name: "Rücken", rect: [0.32, 0.37, 0.68, 0.66] }] }
];

TEMPLATES.forEach(t => { t.thumb = t.img.replace(".jpg", ".thumb.jpg"); });

/* Zonen für eigene Fotos: relativ zum erkannten Produktumriss [links, oben, rechts, unten] */
export const AUTO_ZONES = {
  "tshirt-vorne": [{ id: "brust", name: "Brust Mitte", rel: [0.30, 0.15, 0.70, 0.48] }, { id: "herz", name: "Brust links", rel: [0.60, 0.11, 0.76, 0.22] }],
  "tshirt-hinten": [{ id: "ruecken", name: "Rücken", rel: [0.28, 0.12, 0.72, 0.50] }, { id: "nacken", name: "Nacken", rel: [0.43, 0.03, 0.57, 0.09] }],
  "hoodie-vorne": [{ id: "brust", name: "Brust Mitte", rel: [0.32, 0.27, 0.68, 0.53] }, { id: "herz", name: "Brust links", rel: [0.58, 0.18, 0.74, 0.29] }],
  "hoodie-hinten": [{ id: "ruecken", name: "Rücken", rel: [0.28, 0.30, 0.72, 0.68] }]
};

/* Veredelungen: Name, Hinweis, auf welchen Untergründen üblich */
export const TECHS = [
  { id: 0, key: "digital", name: "Digitaldruck", note: "Fotoqualität, Stoffstruktur scheint leicht durch" },
  { id: 1, key: "sieb", name: "Siebdruck", note: "satte, leicht erhabene Farbe" },
  { id: 2, key: "dtf", name: "DTF-Druck", note: "glänzender Film, sehr deckend" },
  { id: 3, key: "sublimation", name: "Sublimationsdruck", note: "Farbe im Material – nur auf hellem Polyester" },
  { id: 4, key: "stick", name: "Stick", note: "Fadenstruktur mit Relief" },
  { id: 5, key: "praegung", name: "Prägung (farbig)", note: "Relief mit Farbe" },
  { id: 6, key: "blind", name: "Blindprägung", note: "Relief ohne Farbe" },
  { id: 7, key: "gold", name: "Heißfolie Gold", note: "metallisch spiegelnd" },
  { id: 8, key: "silber", name: "Heißfolie Silber", note: "metallisch spiegelnd" },
  { id: 9, key: "spotuv", name: "Spot-UV", note: "Glanz nur auf der Logofläche" },
  { id: 10, key: "laser", name: "Lasergravur", note: "Material wird vertieft und verfärbt" }
];

/* Hinweise, wenn eine Kombination in der Praxis nicht passt */
export function techWarning(tech, product, dark) {
  const kind = (PRODUCTS.find(p => p.id === product) || {}).kind || "textil";
  if (tech === 3 && dark) return "Sublimation funktioniert nur auf hellem Polyester. Auf dunklem Stoff ist der Druck kaum sichtbar – für dunkle Textilien besser DTF, Siebdruck oder Stick wählen.";
  if (kind === "textil" && (tech === 9 || tech === 10 || tech === 5 || tech === 6)) return "Diese Veredelung ist auf Textil unüblich. Die Vorschau dient nur zur Orientierung.";
  return "";
}
