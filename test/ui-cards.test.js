import test from "node:test";
import assert from "node:assert/strict";

// UI round sentinels. The long calculation page is restructured into five
// breadcrumb-style cards, one pane visible at a time. The card model lives in
// shared/ so the same structure can be reused by the WeChat Mini Program
// frontend and so the invariants can be tested without a browser.
import { DEFAULT_CARD_ID, UI_CARDS, UI_CARD_VERSION, getCard, nextCardId, panelOwner } from "../shared/ui-cards.mjs";
import { DICTIONARY, LOCALES } from "../shared/i18n.mjs";

test("UI cards: exactly five breadcrumb cards with contiguous indices", () => {
  assert.equal(UI_CARD_VERSION, "ui-cards-v2");
  assert.equal(UI_CARDS.length, 5, "the restructure defines five cards");
  assert.deepEqual(UI_CARDS.map((card) => card.id), ["home", "imaging", "quality", "cfd", "protocol"]);
  assert.deepEqual(UI_CARDS.map((card) => card.index), [1, 2, 3, 4, 5], "card indices are contiguous from 1");
});

test("UI cards: card ids are unique and the default card is home", () => {
  assert.equal(new Set(UI_CARDS.map((card) => card.id)).size, UI_CARDS.length, "card ids must be unique");
  assert.equal(DEFAULT_CARD_ID, "home");
  assert.equal(getCard(DEFAULT_CARD_ID).id, "home");
  assert.equal(getCard("nope"), null, "an unknown card id resolves to null rather than throwing");
});

test("UI cards: every panel belongs to exactly one card", () => {
  const owners = new Map();
  for (const card of UI_CARDS) {
    for (const panel of card.panels) {
      assert.ok(!owners.has(panel), `panel ${panel} is claimed by both ${owners.get(panel)} and ${card.id}`);
      owners.set(panel, card.id);
    }
  }
  const expected = ["workbench", "methods", "safety", "catalog", "iq", "p1", "p2", "p5", "p6", "p3", "export"];
  for (const panel of expected) assert.ok(owners.has(panel), `panel ${panel} is not placed in any card`);
  assert.equal(panelOwner("iq"), "imaging");
  assert.equal(panelOwner("p1"), "imaging");
  assert.equal(panelOwner("safety"), "home");
  assert.equal(panelOwner("catalog"), "home");
  assert.equal(panelOwner("p5"), "cfd");
  assert.equal(panelOwner("p6"), "cfd");
  assert.equal(panelOwner("p3"), "protocol");
  assert.equal(panelOwner("export"), "protocol");
  assert.equal(panelOwner("nope"), null);
});

test("UI cards: the imaging card pairs the condition table with the condition curves", () => {
  const imaging = getCard("imaging");
  assert.deepEqual(imaging.panels, ["iq", "p1"], "the imaging card holds the SNR table and the multi-condition curves side by side");
  assert.equal(imaging.split, true, "the imaging card is the side-by-side left-right layout");
  assert.deepEqual(getCard("cfd").panels, ["p5", "p6"], "the CFD card merges P5 and P6");
  assert.deepEqual(getCard("protocol").panels, ["p3", "export"], "the protocol card carries the calibration and the export");
});

test("UI cards: nextCardId walks forward and backward and wraps at both ends", () => {
  assert.equal(nextCardId("home", 1), "imaging");
  assert.equal(nextCardId("quality", 1), "cfd");
  assert.equal(nextCardId("protocol", 1), "home", "forward wraps from the last card");
  assert.equal(nextCardId("home", -1), "protocol", "backward wraps from the first card");
  assert.equal(nextCardId("cfd", -1), "quality");
  // An unknown origin falls back to the default card rather than producing undefined.
  assert.equal(nextCardId("nope", 1), DEFAULT_CARD_ID);
});

test("UI cards: every card title and hint is defined in both locales", () => {
  for (const locale of LOCALES) {
    for (const card of UI_CARDS) {
      for (const key of [card.titleKey, card.hintKey]) {
        const value = DICTIONARY[locale][key];
        assert.equal(typeof value, "string", `${locale}.${key} must exist`);
        assert.ok(value.length > 0, `${locale}.${key} is empty`);
      }
    }
    for (const key of ["card.navAria", "card.prev", "card.next", "card.position", "guide.show", "guide.notes"]) {
      assert.ok(DICTIONARY[locale][key]?.length > 0, `${locale}.${key} is missing`);
    }
    for (const card of UI_CARDS) assert.ok(DICTIONARY[locale][`guide.${card.id}`]?.length > 0, `${locale}.guide.${card.id} is missing`);
  }
});

test("UI cards: the rename and the copy change are applied to the product strings", () => {
  // Item 1: research prototype not for clinical decision-making.
  assert.match(DICTIONARY.zh["app.status"], /研究原型/);
  assert.match(DICTIONARY.zh["app.status"], /不得用于临床决策/);
  assert.match(DICTIONARY.en["app.status"], /research prototype/i);
  assert.match(DICTIONARY.en["app.status"], /not for clinical decision-making/i);
  assert.doesNotMatch(DICTIONARY.en["app.status"], /not for clinical use/i);
  assert.doesNotMatch(DICTIONARY.zh["app.status"], /不可用于临床/);
  assert.doesNotMatch(DICTIONARY.zh["footer.text"], /不可用于临床/);
  assert.doesNotMatch(DICTIONARY.en["footer.text"], /no clinical use/i);
  assert.doesNotMatch(DICTIONARY.zh["p6.liverEstimateNote"], /不可用于临床/);
  // Item 2: Flowline -> Flow-Image / 流体成像.
  for (const locale of LOCALES) {
    assert.equal(DICTIONARY[locale]["app.brandName"], "Flow-Image");
    assert.match(DICTIONARY[locale]["app.title"], /Flow-Image/);
    assert.match(DICTIONARY[locale]["footer.text"], /Flow-Image/);
    assert.match(DICTIONARY[locale]["mp.title"], /Flow-Image/);
    assert.doesNotMatch(DICTIONARY[locale]["app.title"], /Flowline/);
    assert.doesNotMatch(DICTIONARY[locale]["footer.text"], /Flowline/);
    assert.doesNotMatch(DICTIONARY[locale]["mp.title"], /Flowline/);
  }
  assert.match(DICTIONARY.zh["app.title"], /流体成像/);
  assert.match(DICTIONARY.zh["app.brandSub"], /流体成像/);
});
