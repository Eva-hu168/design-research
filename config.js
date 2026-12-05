// The Herfect Supabase project's public URL and publishable key; answers are insert-only for this key.
export const SUPABASE_URL = "https://yeoqkjfwwfgfshaqetrg.supabase.co";
export const SUPABASE_KEY = "sb_publishable_2HmY19jG2l29DA11_XyBGQ_fU3L12QJ";

// The survey the Quick Questions page collects. Earlier rounds stay listed so Results can still show them.
export const CURRENT = "microgreen-1205";

// Question types: `single` (one option), `multi` (exactly `pick`, or 1 to `max`), `handles` (up to three
// Instagram handles) and `note`. An option with `other` names the text column filled when it is chosen. A `rank`
// question stores its picks in the order she tapped them, first choice first, and numbers them 1, 2, 3 as she goes.
// `layout` sizes the option pictures for a phone: `grid` two across, `tall` two across for upright boxes,
// `small` three across, `list` text rows. Option ids and columns are checked by the database too.
const BRANDS = [
  { id: "herfect", label: "Herfect", note: "$59.99 / 28 servings", img: "assets/herfect.webp" },
  { id: "lemme", label: "Lemme", note: "$30 / 30 servings", img: "assets/lemme.webp" },
  { id: "gruns", label: "Grüns", note: "$66.65 / 28 servings", img: "assets/gruns.webp" },
  { id: "kulikuli", label: "Kuli Kuli", note: "$24.99 / 30 servings", img: "assets/kulikuli.webp" },
  { id: "ag1", label: "AG1", note: "$64 / 30 servings", img: "assets/ag1.webp" },
];
const PRODUCTS = [
  { id: "fiber", label: "Fiber", img: "assets/fiber.webp" },
  { id: "creatine", label: "Creatine", img: "assets/creatine.webp" },
  { id: "magnesium", label: "Magnesium", img: "assets/magnesium.webp" },
  { id: "microgreens", label: "Microgreens", img: "assets/microgreens.webp" },
];
const SHAPES = [
  { id: "cat", label: "A", img: "assets/shape-a.webp" },
  { id: "bear", label: "B", img: "assets/shape-b.webp" },
  { id: "round", label: "C", img: "assets/shape-c.webp" },
];
const YES_NO = [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }];
const NOTE = {
  key: "note", type: "note", short: "Note", title: "Notes",
  hint: "Optional. The respondent's background and anything worth keeping from the conversation.", maxLength: 2000,
};

export const SURVEYS = {
  "microgreen-1205": {
    label: "Round 2 · Dec 5",
    questions: [
      { key: "bought_gummies", type: "single", layout: "list", short: "Bought gummies", options: YES_NO,
        title: "Have you ever bought gummy supplements, such as gummy vitamins?" },
      { key: "brands", type: "multi", pick: 3, rank: true, layout: "grid", short: "Top 3 brands", options: BRANDS,
        title: "If you were buying for yourself, which would you choose? Rank your top three.",
        hint: "Tap your top choice first, then your second and third." },
      { key: "products", type: "multi", max: 3, rank: true, layout: "grid", short: "Top Herfect gummies",
        options: [...PRODUCTS, { id: "other", label: "Other", other: "product_other" }],
        title: "Which Herfect gummies would you be most likely to buy? Rank up to three.",
        hint: "Tap your top choice first. Tap again to remove a pick." },
      { key: "shape", type: "single", layout: "small", short: "Shape", options: SHAPES,
        title: "Which gummy shape would you prefer to take every day?" },
      { key: "packaging", type: "single", layout: "grid", short: "Packaging",
        title: "Which packaging would you prefer?", hint: "Both hold 28 individually wrapped daily packs.",
        options: [
          { id: "box", label: "Box", img: "assets/pack2-box.webp" },
          { id: "pouch", label: "Resealable pouch", img: "assets/pack2-pouch.webp" },
        ] },
      { key: "benefit_top", type: "single", layout: "list", short: "Main benefit",
        title: "Which one of these benefits would most make you want to buy it?",
        options: [
          { id: "gut", label: "Gut health support" },
          { id: "energy", label: "Daily energy support" },
          { id: "immune", label: "Immune support" },
          { id: "other", label: "Other", other: "benefit_top_other" },
        ] },
      { key: "benefits", type: "multi", pick: 3, layout: "list", short: "Top 3 features",
        title: "Which three of these would most make you want to buy it?",
        options: [
          { id: "ingredients50", label: "50+ ingredients, including fruits & veggies" },
          { id: "fiber5g", label: "5 g of dietary fiber" },
          { id: "vitamins8", label: "8 essential vitamins" },
          { id: "prebiotic5g", label: "5 g of prebiotic fiber" },
          { id: "superfoods", label: "Superfoods: mushrooms & moringa" },
          { id: "microgreens", label: "Nutrient-dense microgreens" },
          { id: "powder1000", label: "1,000 mg of microgreens powder" },
        ] },
      { key: "social", type: "single", layout: "list", short: "Social app",
        title: "Which social media app do you use the most these days?",
        options: [
          { id: "instagram", label: "Instagram" },
          { id: "tiktok", label: "TikTok" },
          { id: "youtube", label: "YouTube" },
          { id: "pinterest", label: "Pinterest" },
          { id: "rednote", label: "RedNote (Xiaohongshu)" },
          { id: "facebook", label: "Facebook" },
          { id: "x", label: "X (Twitter)" },
          { id: "snapchat", label: "Snapchat" },
          { id: "other", label: "Other", other: "social_other" },
        ] },
      { key: "design", type: "single", layout: "tall", short: "Box design",
        title: "Which box design do you like best?",
        options: [
          { id: "sprout", label: "A", img: "assets/design-sprout.webp" },
          { id: "digest", label: "B", img: "assets/design-digest.webp" },
          { id: "classic", label: "C", img: "assets/design-classic.webp" },
        ] },
      NOTE,
    ],
  },
  "microgreen-1125": {
    label: "Round 1 · Nov 25",
    questions: [
      { key: "bought_gummies", type: "single", layout: "list", short: "Bought gummies", options: YES_NO,
        title: "Have you ever purchased gummy dietary supplements?" },
      { key: "brand", type: "single", layout: "grid", short: "Brand", options: BRANDS,
        title: "If you were choosing for yourself, which one would you be most likely to buy?" },
      { key: "product", type: "single", layout: "grid", short: "Product", options: PRODUCTS,
        title: "If you were choosing for yourself, which one would you be most likely to buy?" },
      { key: "shape", type: "single", layout: "small", short: "Shape", options: SHAPES,
        title: "Which gummy shape would you prefer to take every day?" },
      { key: "packaging", type: "single", layout: "grid", short: "Packaging",
        title: "Which type of packaging do you prefer?",
        options: [
          { id: "box", label: "Box with daily packs", img: "assets/pack-box.webp" },
          { id: "pouch", label: "Pouch", img: "assets/pack-pouch.webp" },
        ] },
      { key: "benefits", type: "multi", pick: 3, layout: "list", short: "Benefits",
        title: "Which three of the following product benefits would most encourage you to buy it?",
        options: [
          { id: "ingredients50", label: "50+ ingredients, including fruits & veggies" },
          { id: "fiber5g", label: "5 g of dietary fiber" },
          { id: "vitamins8", label: "8 essential vitamins" },
          { id: "prebiotic5g", label: "5 g of prebiotic fiber" },
          { id: "superfoods", label: "Superfoods: mushrooms & moringa" },
          { id: "gut", label: "Gut health support" },
          { id: "microgreens", label: "Nutrient-dense microgreens" },
          { id: "energy", label: "Daily energy support" },
          { id: "powder1000", label: "1,000 mg of microgreens powder" },
          { id: "immune", label: "Immune support" },
        ] },
      { key: "influencers", type: "handles", short: "Influencers",
        title: "Could you recommend 3 Instagram influencers that you like?" },
      NOTE,
    ],
  },
};
