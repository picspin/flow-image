/*
 * Five-card navigation model for the calculation page.
 *
 * The page used to be one long scroll of nine panels. It is now five
 * breadcrumb-style cards, one pane visible at a time. This module is the single
 * definition of that structure, kept platform-neutral so the WeChat Mini
 * Program frontend can import the same card list instead of forking it.
 *
 * Each card owns a contiguous set of panels. A panel belongs to exactly one
 * card (enforced by test/ui-cards.test.js), so no number can be shown in two
 * places and no panel can be dropped by the restructure.
 */

export const UI_CARD_VERSION = "ui-cards-v2";

/**
 * The five cards, in breadcrumb order. `titleKey` / `hintKey` / `guideKey`
 * resolve against the shared dictionary, so the structure carries no literal
 * copy of its own.
 */
export const UI_CARDS = Object.freeze([
  Object.freeze({
    id: "home", index: 1,
    titleKey: "card.homeTitle", hintKey: "card.homeHint", guideKey: "guide.home",
    // The workbench, its method notes, the injection-safety panel, and the
    // contrast-catalog provenance table.
    panels: Object.freeze(["workbench", "methods", "safety", "catalog"]),
    split: false
  }),
  Object.freeze({
    id: "imaging", index: 2,
    titleKey: "card.imagingTitle", hintKey: "card.imagingHint", guideKey: "guide.imaging",
    // The SNR condition table and the same-concentration multi-condition curves
    // sit side by side inside this one pane.
    panels: Object.freeze(["iq", "p1"]),
    split: true
  }),
  Object.freeze({
    id: "quality", index: 3,
    titleKey: "card.qualityTitle", hintKey: "card.qualityHint", guideKey: "guide.quality",
    panels: Object.freeze(["p2"]),
    split: false
  }),
  Object.freeze({
    id: "cfd", index: 4,
    titleKey: "card.cfdTitle", hintKey: "card.cfdHint", guideKey: "guide.cfd",
    // P5 (containerized CFD receipt) and P6 (scenario-scoped bifurcation/stenosis/
    // liver panels plus the reference list). Which P6 sub-panels render is decided
    // per scenario by shared/scenario-validation.mjs, not by this card.
    panels: Object.freeze(["p5", "p6"]),
    split: false
  }),
  Object.freeze({
    id: "protocol", index: 5,
    titleKey: "card.protocolTitle", hintKey: "card.protocolHint", guideKey: "guide.protocol",
    // Protocol search + Test Bolus calibration, then the evidence export.
    panels: Object.freeze(["p3", "export"]),
    split: false
  })
]);

export const DEFAULT_CARD_ID = "home";

const CARD_BY_ID = Object.freeze(Object.fromEntries(UI_CARDS.map((card) => [card.id, card])));
const PANEL_OWNER = Object.freeze(Object.fromEntries(
  UI_CARDS.flatMap((card) => card.panels.map((panel) => [panel, card.id]))
));

/** Resolve a card by id, or null when the id is unknown. */
export function getCard(id) { return CARD_BY_ID[id] ?? null; }

/** Which card owns a panel, or null when the panel is not placed. */
export function panelOwner(panelId) { return PANEL_OWNER[panelId] ?? null; }

/**
 * The card `step` positions away from `fromId`, wrapping at both ends. An
 * unknown origin resolves to the default card rather than producing undefined.
 */
export function nextCardId(fromId, step) {
  if (!CARD_BY_ID[fromId]) return DEFAULT_CARD_ID;
  const index = CARD_BY_ID[fromId].index - 1;
  const count = UI_CARDS.length;
  const target = ((index + step) % count + count) % count;
  return UI_CARDS[target].id;
}
