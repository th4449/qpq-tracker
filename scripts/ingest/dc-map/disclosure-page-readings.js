// scripts/ingest/dc-map/disclosure-page-readings.js
//
// Sworn answers read from the page image, where OCR and the text layer gave nothing.
// Claude read each page rendered at 130 dpi on 2026-11-06, then counted dark pixels in
// the answer area at 260 dpi (verification-log.md, section 8). These are leads like
// every other row from disclosure-parties.js: they go to the review queue and nowhere
// else. Each is pinned to one copy of the file by its hash.
//
// "blank": the page holds no writing where the answer goes, and "Additional information
// attached" is not checked for that item. A blank is not "None". The form says "If
// none, so state."

const READ_ON = "2026-11-06";

const blank = (id, sha256, page, ...questions) => questions.map((question) => ({ record_key: `disclosure:${id}`, sha256, page, question, reading: "blank" }));

const READINGS = [
  // The eleven answers flagged as not read on 2026-11-03.
  ...blank("D6C57BF6-70EE-42AA-ADE5-ECCA373F49D1", "a1b5a3917109a4e73373099117af43eea603c1d69712e46551c4a97e78a9b5b1", 10, "interest_in_land", "business_or_gift"), // SPEX-2010-0019
  ...blank("F12EF5FB-77A1-497E-A8DC-BCE1FDD68C1F", "03d20b106ebac10b5026d7323b91b6229fea16bda8f13616a8a3b516edeffe63", 6, "interest_in_land", "business_or_gift"), // SPEX-2012-0045
  ...blank("AADD278B-942F-4CCD-955B-9B25F429A5BC", "4c0d6be3f48c4761e5ef69bb8abacf04ce9a818471f70b051fe58302e2ecfe49", 16, "interest_in_land", "business_or_gift"), // SPEX-2021-0046, May 26, 2022
  ...blank("03B7188E-E500-457B-A58E-359FF935CC6E", "22740b4989602c514fdd743edfd645cbcae70ba6a0ba39c3a47adc5ea992f86b", 16, "interest_in_land", "business_or_gift"), // SPEX-2021-0046, June 17, 2022
  ...blank("EAA869EA-9FA6-4BCE-8CDB-162AF06748F4", "3f7afdf7b89688645e8a78f9d0f4f5747718286d1a12745913dd5c5a0d926b90", 8, "interest_in_land"), // SPMI-2020-0014
  ...blank("87e242f9-eeb3-4136-9b23-01ce1002069a", "19c2d9c12ce5b31371014e148291ff17ff4c04a627ace10dccf2a3809856a294", 25, "interest_in_land"), // ZCPA-2020-0014, Dec. 9, 2020
  ...blank("ED63DFC8-F9E6-4B89-B694-C346F080565A", "612d7c42a59e37e7ffea4365ea9b8fb229893900c86bdeb1cdba8e8083fee7dc", 13, "business_or_gift"), // ZMAP-2017-0003

  // Two more. These affidavits sit behind reaffirmation forms and were not parsed for answers.
  ...blank("e4549e9a-c187-416d-b032-767b9bc620bd", "21865bf85d5a84fb7dc41261df2bbcafc5254272a87add63e45151950e2e80df", 29, "interest_in_land"), // ZCPA-2020-0014, Aug. 24, 2021
  ...blank("7c7ac4f0-0c59-4e02-95a6-ad0def2c6c5e", "30f79d9bf106267077f8a2694462b1ae6716d7bbacfe8bfbdb79c8e364c40f49", 26, "interest_in_land"), // ZCPA-2020-0014, Oct. 27, 2021

  // OCR dropped the heading above this answer, so it was never flagged.
  { record_key: "disclosure:C4C505EC-F8CC-429F-B8A4-99FF787A5385", sha256: "bb79fc8e1bb8b51e8d8849215b4b279f5b46f9799a000ced9dacc0362bb8258a", page: 10, question: "interest_in_land", reading: "written", answer: "NONE." }, // SPEX-2013-0016
];

module.exports = { READ_ON, READINGS };
