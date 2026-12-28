// Meals: the plain helpers (no React), shared by the screens. Reading an ingredient line
// ("1 1/2 cups flour, sifted"), scaling it, guessing its grocery aisle, and turning planned
// recipes into grocery lines (adding up the same thing, leaving off what's in the pantry).

export type Meal = "breakfast" | "lunch" | "dinner" | "snack";
export const MEALS: [Meal, string][] = [
  ["breakfast", "Breakfast"],
  ["lunch", "Lunch"],
  ["dinner", "Dinner"],
  ["snack", "Snack"],
];

export type Recipe = {
  id: string;
  title: string;
  description: string;
  ingredients: string;
  directions: string;
  notes: string;
  nutrition: string;
  servings: string;
  prep_time: string;
  cook_time: string;
  total_time: string;
  source: string;
  source_url: string | null;
  photo_path: string | null;
  rating: number;
  favorite: boolean;
  categories: string[];
  paprika_uid: string | null;
  created_at: string;
  updated_at: string;
};

export type PlanEntry = {
  id: string;
  day: string;
  meal: Meal;
  recipe_id: string | null;
  note: string;
  position: number;
  created_at: string;
  /** The meal prep batch that covers this meal (meal_prep migration), if any. */
  prep_recipe_id?: string | null;
};

export type GroceryItem = {
  id: string;
  name: string;
  aisle: string;
  checked: boolean;
  recipe_id: string | null;
  position: number;
  created_at: string;
};

export type PantryItem = { id: string; name: string; aisle: string; created_at: string };

/** A blank recipe, for New recipe and the importers. */
export function blankRecipe(): Omit<Recipe, "id" | "created_at" | "updated_at"> {
  return {
    title: "",
    description: "",
    ingredients: "",
    directions: "",
    notes: "",
    nutrition: "",
    servings: "",
    prep_time: "",
    cook_time: "",
    total_time: "",
    source: "",
    source_url: null,
    photo_path: null,
    rating: 0,
    favorite: false,
    categories: [],
    paprika_uid: null,
  };
}

// ---------- Lines ----------

/** A line that's a heading ("Sauce:", "FOR THE CRUST:"), not an ingredient or a step. */
export function isHeading(line: string) {
  const t = line.trim();
  return t.length > 1 && t.length < 60 && t.endsWith(":");
}

/** The non-empty lines of an ingredients or directions box. */
export function lines(text: string) {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

/** Directions as numbered steps (headings kept as headings). Paprika and web recipes sometimes
 *  number them already ("1. Preheat…"), so that's taken off. */
export function steps(text: string): { heading?: string; text?: string; n?: number }[] {
  let n = 0;
  return lines(text).map((l) => {
    if (isHeading(l)) return { heading: l.slice(0, -1) };
    n += 1;
    return { text: l.replace(/^(step\s*)?\d+[.)]\s+/i, ""), n };
  });
}

// ---------- Amounts ----------

const FRACTIONS: Record<string, number> = { "½": 1 / 2, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 1 / 4, "¾": 3 / 4, "⅛": 1 / 8, "⅜": 3 / 8, "⅝": 5 / 8, "⅞": 7 / 8, "⅕": 1 / 5 };
const FR = "½⅓⅔¼¾⅛⅜⅝⅞⅕";
const NUM = `(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:\\.\\d+)?\\s*[${FR}]|\\d+(?:\\.\\d+)?|[${FR}])`;
const QTY_RE = new RegExp(`^(${NUM})(?:\\s*(?:-|–|to)\\s*(${NUM}))?\\s*`);

function toNumber(t: string): number {
  const s = t.trim();
  let m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (m) return Number(m[1]) + Number(m[2]) / Number(m[3]);
  m = s.match(/^(\d+)\/(\d+)$/);
  if (m) return Number(m[1]) / Number(m[2]);
  m = s.match(new RegExp(`^(\\d+(?:\\.\\d+)?)\\s*([${FR}])$`));
  if (m) return Number(m[1]) + FRACTIONS[m[2]];
  if (FRACTIONS[s]) return FRACTIONS[s];
  return Number(s);
}

// Units, written any common way, to one spelling. Single letters are case-sensitive (T is a
// tablespoon, t a teaspoon), so they're matched separately.
const UNITS: [RegExp, string][] = [
  [/^(cups?|c\.?)(?=\s|$)/i, "cup"],
  [/^(tablespoons?|tbsps?\.?|tbs\.?|tbl\.?)(?=\s|$)/i, "tbsp"],
  [/^T\.?(?=\s|$)/, "tbsp"],
  [/^(teaspoons?|tsps?\.?)(?=\s|$)/i, "tsp"],
  [/^t\.?(?=\s|$)/, "tsp"],
  [/^(fluid ounces?|fl\.? ?oz\.?)(?=\s|$)/i, "fl oz"],
  [/^(ounces?|oz\.?)(?=\s|$)/i, "oz"],
  [/^(pounds?|lbs?\.?)(?=\s|$)/i, "lb"],
  [/^(grams?|g)(?=\s|$)/i, "g"],
  [/^(kilograms?|kgs?)(?=\s|$)/i, "kg"],
  [/^(milliliters?|millilitres?|ml)(?=\s|$)/i, "ml"],
  [/^(liters?|litres?|l)(?=\s|$)/i, "l"],
  [/^(pints?|pts?\.?)(?=\s|$)/i, "pint"],
  [/^(quarts?|qts?\.?)(?=\s|$)/i, "quart"],
  [/^(gallons?|gal\.?)(?=\s|$)/i, "gallon"],
  [/^(cans?)(?=\s|$)/i, "can"],
  [/^(jars?)(?=\s|$)/i, "jar"],
  [/^(packages?|pkgs?\.?|packets?)(?=\s|$)/i, "package"],
  [/^(boxes|box)(?=\s|$)/i, "box"],
  [/^(bags?)(?=\s|$)/i, "bag"],
  [/^(bottles?)(?=\s|$)/i, "bottle"],
  [/^(cloves?)(?=\s|$)/i, "clove"],
  [/^(slices?)(?=\s|$)/i, "slice"],
  [/^(sticks?)(?=\s|$)/i, "stick"],
  [/^(heads?)(?=\s|$)/i, "head"],
  [/^(bunch(?:es)?)(?=\s|$)/i, "bunch"],
  [/^(sprigs?)(?=\s|$)/i, "sprig"],
  [/^(pinch(?:es)?)(?=\s|$)/i, "pinch"],
  [/^(dash(?:es)?)(?=\s|$)/i, "dash"],
];

export type Parsed = {
  /** The amount, or null when the line has none ("Salt to taste"). */
  qty: number | null;
  /** The top of a range ("2 to 3 cloves"). */
  qtyMax: number | null;
  /** One spelling of the unit ("cup", "tbsp"), or "". */
  unit: string;
  /** What's left: "flour, sifted". */
  rest: string;
  /** The thing itself, for adding up and the pantry: "flour". */
  key: string;
};

/** Reads an ingredient line: "1 1/2 cups flour, sifted" → 1.5, "cup", "flour". */
export function parseIngredient(line: string): Parsed {
  let s = line.trim().replace(/^[-•*]\s*/, "");
  let qty: number | null = null;
  let qtyMax: number | null = null;
  const m = s.match(QTY_RE);
  if (m) {
    qty = toNumber(m[1]);
    qtyMax = m[2] ? toNumber(m[2]) : null;
    s = s.slice(m[0].length);
  }
  // "(14 oz) can tomatoes": the size in brackets is skipped to find the unit, then kept.
  const size = s.match(/^\([^)]*\)\s*/)?.[0] ?? "";
  let after = s.slice(size.length);
  let unit = "";
  for (const [re, name] of UNITS) {
    const u = after.match(re);
    if (u) {
      unit = name;
      after = after.slice(u[0].length).trim();
      break;
    }
  }
  s = unit ? `${size}${after}`.trim() : s;
  return { qty, qtyMax, unit, rest: s, key: ingredientKey(s) };
}

/** "Yellow onions, diced (about 2)" → "yellow onion": lower case, no notes, singular. */
export function ingredientKey(text: string) {
  return text
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .split(",")[0]
    .replace(/^of\s+/, "")
    .replace(/\b(large|medium|small|fresh|freshly|chopped|diced|minced|sliced|grated|shredded|melted|softened|packed|ground|dried|optional|about|to taste)\b/g, " ")
    .replace(/[^a-z0-9\s'-]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map(singular)
    .join(" ");
}

function singular(w: string) {
  if (w.length < 4) return w;
  if (/(oes|ches|shes|sses)$/.test(w)) return w.slice(0, -2);
  if (/ies$/.test(w)) return w.slice(0, -3) + "y";
  if (/[^s]s$/.test(w)) return w.slice(0, -1);
  return w;
}

/** A tidy amount: 1.5 → "1 1/2", 0.333 → "1/3", 2.25 → "2 1/4". */
export function formatQty(n: number) {
  if (!isFinite(n) || n <= 0) return "";
  const whole = Math.floor(n + 0.01);
  const part = n - whole;
  const nice: [number, string][] = [
    [0, ""],
    [1 / 8, "1/8"],
    [1 / 4, "1/4"],
    [1 / 3, "1/3"],
    [1 / 2, "1/2"],
    [2 / 3, "2/3"],
    [3 / 4, "3/4"],
    [1, ""],
  ];
  let best = nice[0];
  for (const f of nice) if (Math.abs(part - f[0]) < Math.abs(part - best[0])) best = f;
  if (Math.abs(part - best[0]) > 0.06) return String(Math.round(n * 100) / 100);
  const w = best[0] === 1 ? whole + 1 : whole;
  if (!best[1]) return String(w);
  return w ? `${w} ${best[1]}` : best[1];
}

/** The line with its amount multiplied ("2 cups" × 1.5 → "3 cups"); lines with no amount stay. */
export function scaleLine(line: string, factor: number) {
  if (factor === 1 || isHeading(line)) return line;
  const s = line.trim().replace(/^[-•*]\s*/, "");
  const m = s.match(QTY_RE);
  if (!m) return line;
  const a = formatQty(toNumber(m[1]) * factor);
  const b = m[2] ? formatQty(toNumber(m[2]) * factor) : null;
  return `${a}${b ? `–${b}` : ""} ${s.slice(m[0].length)}`;
}

// ---------- Aisles ----------

export const AISLES = ["Produce", "Meat & Seafood", "Dairy & Eggs", "Bakery", "Pantry", "Spices & Baking", "Canned & Jars", "Frozen", "Drinks", "Household", "Other"] as const;

const AISLE_WORDS: [string, string[]][] = [
  ["Frozen", ["frozen", "ice cream", "popsicle"]],
  ["Canned & Jars", ["canned", "broth", "chicken broth", "beef broth", "chicken stock", "chipotle", "stock", "tomato sauce", "tomato paste", "diced tomato", "crushed tomato", "salsa", "pickle", "olive", "jam", "jelly", "peanut butter", "beans", "coconut milk", "enchilada sauce", "marinara", "soup"]],
  ["Spices & Baking", ["salt", "pepper", "cinnamon", "paprika", "cumin", "oregano", "basil leaves dried", "thyme dried", "chili powder", "garlic powder", "onion powder", "nutmeg", "vanilla", "baking soda", "baking powder", "yeast", "flour", "sugar", "cornstarch", "cocoa", "chocolate chip", "sprinkles", "extract", "seasoning", "spice", "bay leaf", "cayenne", "curry", "ginger ground", "allspice", "clove ground", "red pepper flake", "italian seasoning", "taco seasoning", "powdered sugar", "brown sugar", "molasses", "honey", "maple syrup"]],
  ["Meat & Seafood", ["chicken", "beef", "pork", "steak", "bacon", "sausage", "ham", "turkey", "ground", "lamb", "venison", "elk", "salmon", "shrimp", "fish", "tuna steak", "cod", "tilapia", "brisket", "roast", "ribs", "chorizo", "pepperoni", "prosciutto", "hot dog"]],
  ["Dairy & Eggs", ["milk", "butter", "cheese", "cheddar", "mozzarella", "parmesan", "cream", "yogurt", "egg", "sour cream", "half and half", "buttermilk", "cottage", "ricotta", "cream cheese", "whipping"]],
  ["Bakery", ["bread", "bun", "roll", "tortilla", "bagel", "pita", "naan", "croissant", "english muffin", "baguette", "hamburger bun"]],
  ["Produce", ["onion", "garlic", "tomato", "potato", "carrot", "celery", "lettuce", "spinach", "kale", "pepper bell", "bell pepper", "jalapeno", "jalapeño", "cucumber", "zucchini", "squash", "broccoli", "cauliflower", "cabbage", "mushroom", "avocado", "lemon", "lime", "orange", "apple", "banana", "berry", "berries", "strawberr", "blueberr", "grape", "peach", "pear", "cilantro", "parsley", "basil", "mint", "rosemary", "thyme", "dill", "green onion", "scallion", "shallot", "ginger", "corn", "pea", "green bean", "asparagus", "sweet potato", "radish", "beet", "eggplant", "fruit", "salad"]],
  ["Pantry", ["rice", "pasta", "spaghetti", "noodle", "macaroni", "oil", "olive oil", "peanut", "rolled oat", "vinegar", "soy sauce", "ketchup", "mustard", "mayo", "mayonnaise", "bbq sauce", "barbecue", "hot sauce", "worcestershire", "cereal", "oat", "cracker", "chip", "nut", "almond", "walnut", "pecan", "raisin", "quinoa", "lentil", "breadcrumb", "panko", "syrup", "dressing", "tortilla chip"]],
  ["Drinks", ["juice", "orange juice", "apple juice", "soda", "coffee", "tea", "water bottle", "sparkling", "beer", "wine", "lemonade"]],
  ["Household", ["paper towel", "foil", "plastic wrap", "trash bag", "napkin", "dish soap", "zip", "parchment"]],
];

/** Best guess at which aisle something is in ("2 cups shredded cheddar" → Dairy & Eggs). The
 *  longest matching word wins, so "bell pepper" is Produce and "garlic powder" is Spices. */
export function guessAisle(text: string) {
  const t = ` ${text.toLowerCase()} `;
  let best = { aisle: "Other", length: 0 };
  for (const [aisle, words] of AISLE_WORDS) for (const w of words) if (w.length > best.length && t.includes(w)) best = { aisle, length: w.length };
  return best.aisle;
}

// ---------- Grocery list ----------

/** True when the pantry has this ("kosher salt" is covered by "salt"). */
export function inPantry(key: string, pantry: PantryItem[]) {
  const k = ` ${key} `;
  return pantry.some((p) => {
    const pk = ingredientKey(p.name);
    return pk && k.includes(` ${pk} `);
  });
}

export type GroceryPlan = {
  /** New lines to add. */
  add: { name: string; aisle: string; recipe_id: string | null }[];
  /** Unchecked lines already on the list that got more added to them. */
  update: { id: string; name: string }[];
  /** What was left off because it's in the pantry. */
  skipped: string[];
};

/** Turns recipes' ingredients into grocery lines. The same thing in the same unit is added up
 *  ("1 onion" + "2 onions" → "3 onion"), including what's already unchecked on the list; what's
 *  in the pantry is left off. `factor` scales a recipe (from its servings picker). */
export function groceryPlan(
  sources: { recipe: Recipe; factor?: number }[],
  list: GroceryItem[],
  pantry: PantryItem[],
): GroceryPlan {
  type Row = { qty: number | null; unit: string; key: string; rest: string; text: string; recipe_id: string | null; existingId?: string };
  const rows: Row[] = [];
  const skipped: string[] = [];
  for (const { recipe, factor = 1 } of sources) {
    for (const line of lines(recipe.ingredients)) {
      if (isHeading(line)) continue;
      const p = parseIngredient(line);
      if (!p.key) continue;
      if (inPantry(p.key, pantry)) {
        skipped.push(p.rest || line);
        continue;
      }
      rows.push({ qty: p.qty === null ? null : p.qty * factor, unit: p.unit, key: p.key, rest: p.rest, text: scaleLine(line, factor), recipe_id: recipe.id });
    }
  }
  const add: GroceryPlan["add"] = [];
  const update: GroceryPlan["update"] = [];
  const open = list.filter((g) => !g.checked);
  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    const k = `${r.key}|${r.unit}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  for (const group of groups.values()) {
    const first = group[0];
    const existing = open.find((g) => {
      const p = parseIngredient(g.name);
      return p.key === first.key && p.unit === first.unit;
    });
    const all: Row[] = existing ? [{ ...parseIngredient(existing.name), text: existing.name, recipe_id: existing.recipe_id, existingId: existing.id }, ...group] : group;
    if (all.every((r) => r.qty !== null)) {
      const total = all.reduce((n, r) => n + (r.qty ?? 0), 0);
      // With a unit the unit takes the plural ("3 cups rice"); without one the thing does ("3 onions").
      const name = `${formatQty(total)} ${first.unit ? `${unitWord(first.unit, total)} ${all[0].rest}` : total > 1 ? pluralName(all[0].rest) : all[0].rest}`.trim();
      if (existing) update.push({ id: existing.id, name });
      else add.push({ name, aisle: guessAisle(first.rest || first.text), recipe_id: group.length === 1 ? first.recipe_id : null });
    } else if (existing) {
      // "Salt to taste" twice, or one with an amount and one without: it's on the list already.
      continue;
    } else {
      // Mixed amounts: keep the first line, the rest are the same thing.
      add.push({ name: first.text, aisle: guessAisle(first.rest || first.text), recipe_id: first.recipe_id });
    }
  }
  return { add, update, skipped };
}

const PLURAL: Record<string, string> = { cup: "cups", lb: "lbs", can: "cans", jar: "jars", package: "packages", box: "boxes", bag: "bags", bottle: "bottles", clove: "cloves", slice: "slices", stick: "sticks", head: "heads", bunch: "bunches", sprig: "sprigs", pint: "pints", quart: "quarts", gallon: "gallons" };
const unitWord = (unit: string, n: number) => (n > 1 && PLURAL[unit]) || unit;

// Words that stay the same, or aren't counted one by one.
const SAME = new Set(["salt", "garlic", "rice", "flour", "sugar", "butter", "milk", "water", "oil", "cheese", "bread", "fish", "shrimp", "deer", "venison", "elk", "corn", "spinach", "lettuce", "celery", "broccoli", "parsley", "cilantro", "basil", "thyme", "oregano", "dill", "mint", "beef", "pork", "chicken", "bacon", "sausage", "ham", "turkey", "yogurt", "cream", "honey"]);
const IRREGULAR: Record<string, string> = { leaf: "leaves", loaf: "loaves", half: "halves", knife: "knives", potato: "potatoes", tomato: "tomatoes", mango: "mangoes", jalapeno: "jalapenos", jalapeño: "jalapeños" };

/** The thing in its plural: "onion" → "onions", "red bell pepper, diced" → "red bell peppers, diced",
 *  "cherry" → "cherries". Words already plural, or not counted (rice, garlic), stay. */
export function pluralName(rest: string) {
  const cut = rest.search(/[,(]/);
  const head = (cut < 0 ? rest : rest.slice(0, cut)).trimEnd();
  const tail = cut < 0 ? "" : rest.slice(head.length);
  const m = head.match(/^(.*?)([A-Za-zÀ-ÿ]+)$/);
  if (!m) return rest;
  const [, before, word] = m;
  const low = word.toLowerCase();
  let plural: string;
  if (SAME.has(low) || /(s|ss)$/.test(low)) plural = word;
  else if (IRREGULAR[low]) plural = IRREGULAR[low];
  else if (/(x|z|ch|sh)$/.test(low)) plural = `${word}es`;
  else if (/[^aeiou]y$/.test(low)) plural = `${word.slice(0, -1)}ies`;
  else plural = `${word}s`;
  return `${before}${plural}${tail}`;
}

// ---------- Days ----------

/** The Monday of the week a day is in. */
export function weekStart(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const back = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - back);
  return toLocalISO(date);
}

export function addDaysTo(iso: string, days: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d + days);
  return toLocalISO(date);
}

function toLocalISO(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** "Mon", "Oct 20" for a day. */
export function dayParts(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return {
    weekday: date.toLocaleDateString("en-US", { weekday: "short" }),
    long: date.toLocaleDateString("en-US", { weekday: "long" }),
    month: date.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
  };
}

/** A servings line's first number ("6 to 8" → 6), for scaling. */
export function servingsNumber(s: string) {
  const m = s.match(/\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

/** A recipe as plain text, for the share sheet or the clipboard (amounts scaled by `factor`). */
export function recipeText(r: Recipe, factor = 1) {
  const out: string[] = [r.title];
  const times = [r.servings && `Serves ${r.servings.replace(/^serves\s*/i, "")}${factor !== 1 ? ` (×${factor})` : ""}`, r.prep_time && `Prep ${r.prep_time}`, r.cook_time && `Cook ${r.cook_time}`, r.total_time && `Total ${r.total_time}`].filter(Boolean);
  if (times.length) out.push(times.join(" · "));
  if (r.description.trim()) out.push("", r.description.trim());
  const ing = lines(r.ingredients);
  if (ing.length) out.push("", "INGREDIENTS", ...ing.map((l) => (isHeading(l) ? `\n${l}` : `• ${scaleLine(l, factor)}`)));
  const st = steps(r.directions);
  if (st.length) out.push("", "DIRECTIONS", ...st.map((s) => (s.heading ? `\n${s.heading}:` : `${s.n}. ${s.text}`)));
  if (r.notes.trim()) out.push("", "NOTES", r.notes.trim());
  if (r.source_url) out.push("", r.source_url);
  else if (r.source) out.push("", `From ${r.source}`);
  return out.join("\n");
}
