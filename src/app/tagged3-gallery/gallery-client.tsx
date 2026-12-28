"use client";

// Local-only (see page.tsx): the Tagged 3 screens with fake data matching the design's
// examples (House, Outdoors, Garage; Basement Office and friends).
import { useSearchParams } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { ListsWithPane } from "@/components/project/list-pane";
import { FocusProvider, type FocusPreview } from "@/lib/focus";
import PomodoroPage from "@/app/(app)/focus/page";
import HabitsPage from "@/app/(app)/habits/page";
import CountdownsPage from "@/app/(app)/countdowns/page";
import StatisticsPage from "@/app/(app)/statistics/page";
import { ProjectPage } from "@/components/project/project-page";
import { StepPage } from "@/components/project/step-page";
import MaintenanceBoard from "@/app/(app)/maintenance/board";
import CalendarPage from "@/app/(app)/calendar/page";
import SettingsPage from "@/app/(app)/settings/page";
import { PreviewDataProvider, useStore, type Data } from "@/lib/store";
import { AppShell } from "@/components/app-shell";
import { WorkBoardProvider } from "@/lib/work-board";
import { BoardsProvider } from "@/lib/boards";
import { MealsProvider, type MealsData } from "@/lib/meals";
import { FinanceProvider } from "@/lib/finance";
import type { FinData } from "@/lib/finance-math";
import FinanceDashboard from "@/app/(app)/finance/page";
import BillsPage from "@/app/(app)/finance/bills/page";
import DebtsPage from "@/app/(app)/finance/debts/page";
import PaychecksPage from "@/app/(app)/finance/paychecks/page";
import MealsWeek from "@/app/(app)/meals/page";
import RecipesPage from "@/app/(app)/meals/recipes/page";
import GroceriesPage from "@/app/(app)/meals/groceries/page";
import PantryPage from "@/app/(app)/meals/pantry/page";
import PrepPage from "@/app/(app)/meals/prep/page";
import FreezerPage from "@/app/(app)/meals/freezer/page";
import SavingsPage from "@/app/(app)/finance/savings/page";
import SpendingPage from "@/app/(app)/finance/spending/page";
import FinanceSettingsPage from "@/app/(app)/finance/settings/page";
import FinanceAddPage from "@/app/(app)/finance/add/page";
import { previewFreezer } from "@/lib/freezer";
import FoodStoragePage from "@/app/(app)/meals/storage/page";
import { previewFoodStorage } from "@/lib/food-storage";
import { Notices } from "@/components/notices";
import { addDays, todayISO } from "@/lib/dates";
import { NAME2, OWNER_ID, P1, P2, PARTNER_ID } from "@/lib/people";
import type { Card, Item } from "@/lib/types";

function useMounted() {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

function seed(): Partial<Data> {
  const t = todayISO();
  const d = (n: number) => addDays(t, n);
  const now = new Date().toISOString();
  const folders = [
    { id: "f-house", name: "House", emoji: null, position: 1 },
    { id: "f-out", name: "Outdoors", emoji: null, position: 2 },
    { id: "f-garage", name: "Garage", emoji: null, position: 3 },
  ];
  let pos = 0;
  const card = (id: string, title: string, folder: string | null, status: Card["status"], due: string | null, who: Card["assignee"], extra: Partial<Card> = {}): Card => ({
    id,
    title,
    notes: "",
    status,
    due_date: due,
    assignee: who,
    priority: "medium",
    obsidian_url: null,
    drive_url: null,
    folder_id: folder,
    position: ++pos,
    completed_at: status === "done" ? `${d(-3)}T12:00:00Z` : null,
    archived_at: null,
    created_at: now,
    budget: null,
    when_on: null,
    when_evening: false,
    remind_at: null,
    home_after: null,
    ...extra,
  });
  const cards: Card[] = [
    card("c-base", "Basement Office", "f-house", "doing", d(53), P1, { priority: "high", budget: 1800, when_on: d(0), private_to: OWNER_ID, notes: "Desk wall gets its own **20A circuit**. Agree on a paint color before buying." }),
    card("c-faucet", "Replace Kitchen Faucet", "f-house", "todo", d(4), "both", { when_on: d(0), when_evening: true }),
    card("c-gutter", "Gutter Cleaning", "f-house", "todo", d(12), P2, { when_on: d(2) }),
    card("c-floor", "Main Floor Flooring", "f-house", "on_hold", null, "both"),
    card("c-rifle", "Camping Trip Prep", "f-out", "doing", d(8), "both"),
    card("c-trailer", "Trailer Bearings", "f-garage", "doing", d(-5), P1),
    card("c-bed", "Truck Bed Organizer", "f-garage", "todo", d(54), P1),
    card("c-shed", "Paint the shed", "f-house", "someday", null, P2),
    card("c-fence", "Fence repair", "f-house", "done", null, P1),
    card("c-launch", "Plan the block party", null, "todo", null, P1),
    card("c-sale", "Garage Sale", null, "doing", null, "both"),
  ];
  let ip = 0;
  const item = (cardId: string, title: string, done = false, extra: Partial<Item> = {}): Item => ({
    id: `i-${++ip}`,
    card_id: cardId,
    parent_id: null,
    title,
    details: "",
    done,
    position: ip,
    is_heading: false,
    ...extra,
  });
  const items: Item[] = [
    item("c-base", "Rough-in", false, { is_heading: true }),
    item("c-base", "Frame the walls", true),
    item("c-base", "Run electrical", true),
    item("c-base", "Finish", false, { is_heading: true }),
    item("c-base", "Hang and mud drywall", false, { obsidian_url: "obsidian://open?vault=Home&file=Drywall", drive_url: null, when_on: d(0), details: "Half-inch sheets. **Mold-resistant** on the outside wall." }),
    item("c-base", "Paint"),
    item("c-base", "Move in", false, { is_heading: true }),
    item("c-base", "Desk and shelves"),
    item("c-faucet", "Buy the faucet", false, { when_on: d(0) }),
    item("c-gutter", "Get three quotes"),
    item("c-floor", "Pick the LVP color"),
    item("c-rifle", "Test the tent"),
    ...["Pick the site", "Pack list", "Book it", "Truck tune-up", "Permit"].map((x) => item("c-rifle", x, true)),
    item("c-rifle", "Buy fuel"),
    item("c-rifle", "Hotel"),
    item("c-trailer", "Order seal kit"),
    ...["Jack it up", "Pull hubs", "Clean"].map((x) => item("c-trailer", x, x === "Jack it up")),
    item("c-bed", "Measure the bed"),
  ];
  const sub = (parent: string, title: string, done = false): Item => ({ ...item("c-base", title, done), parent_id: parent });
  items.push(sub("i-5", "Hang sheets", true), sub("i-5", "Tape"), sub("i-5", "First coat"), sub("i-5", "Second coat"), sub("i-5", "Sand"));
  const categories = [
    { id: "k-errand", name: "Errand", position: 1 },
    { id: "k-weekend", name: "Weekend", position: 2 },
    { id: "k-two", name: `Need ${NAME2}`, position: 3 },
  ];
  const cardCategories = [
    { card_id: "c-faucet", category_id: "k-errand" },
    { card_id: "c-gutter", category_id: "k-weekend" },
    { card_id: "c-base", category_id: "k-two" },
    { card_id: "c-sale", category_id: "k-weekend" },
  ];
  return {
    folders,
    cards,
    items,
    categories,
    cardCategories,
    categoriesReady: true,
    todos: [
      { id: "t-1", folder_id: "f-house", title: "Replace furnace filter", notes: "", done: false, completed_at: null, when_on: null, position: 1 },
      { id: "t-2", folder_id: "f-house", title: "Call about the gutter quote", notes: "Ask for Saturday.", done: false, completed_at: null, when_on: d(0), position: 2 },
    ],
    todosReady: true,
    todoExtrasReady: true,
    todoItems: [{ id: "ti-1", todo_id: "t-1", title: "Check the size", done: false, position: 1 }],
    todoBuys: [{ id: "tb-1", todo_id: "t-1", title: "Filter 16x25x1", price: 24.99, link: null, bought: false, position: 1 }],
    maintenance: [
      { id: "m1", title: "Truck oil change", category: "vehicle", interval_count: 6, interval_unit: "months", last_done: d(-180), next_due: d(-3), parts: "order", link: "", notes: "", vehicle_ids: ["v1"], pet_ids: [], last_done_by: null },
      { id: "m2", title: "Dog heartworm pill", category: "pet", interval_count: 1, interval_unit: "months", last_done: d(-30), next_due: t, parts: "auto_ship", link: "", notes: "", vehicle_ids: [], pet_ids: ["p1", "p2"], last_done_by: null },
      { id: "m3", title: "Furnace filter", category: "house", interval_count: 3, interval_unit: "months", last_done: d(-88), next_due: d(2), parts: "auto_ship", link: "https://www.filterbuy.com/x", notes: "", vehicle_ids: [], pet_ids: [], last_done_by: OWNER_ID, home_info_id: "h1" },
      { id: "m4", title: "Smoke detector test", category: "house", interval_count: 6, interval_unit: "months", last_done: d(-170), next_due: d(6), parts: "none", link: "", notes: "", vehicle_ids: [], pet_ids: [], last_done_by: null },
      { id: "m5", title: "Water softener salt", category: "house", interval_count: 2, interval_unit: "months", last_done: d(-35), next_due: d(25), parts: "order", link: "", notes: "", vehicle_ids: [], pet_ids: [], last_done_by: null },
    ],
    vehicles: [{ id: "v1", name: "Pickup", position: 1 }],
    pets: [
      { id: "p1", name: "Biscuit", position: 1 },
      { id: "p2", name: "Pepper", position: 2 },
    ],
    inbox: [
      { id: "in1", title: `Kitchen faucet ${NAME2} liked`, note: "The matte black one", url: "https://www.homedepot.com/p/faucet", source: "brave", sent_by: OWNER_ID, created_at: now },
      { id: "in2", title: "Call about gutter cleaning quote", note: "", url: null, source: "iphone", sent_by: PARTNER_ID, created_at: now },
      { id: "in3", title: "Home Depot receipt · $86.42", note: "", url: null, source: "receipt", sent_by: OWNER_ID, created_at: `${d(-1)}T15:00:00Z` },
      { id: "in4", title: "Fwd: Furnace warranty registration", note: "", url: null, source: "email", sent_by: OWNER_ID, created_at: `${d(-3)}T15:00:00Z` },
    ],
    inboxReady: true,
    homeInfoReady: true,
    homeInfo: [
      {
        id: "h1",
        name: "Furnace",
        category: "house",
        fields: [
          { label: "Model", value: "Carrier 59SC5" },
          { label: "Filter size", value: "16×25×4 MERV 11" },
          { label: "Installed", value: "Jun 2019" },
          { label: "Warranty", value: "Parts to 2029" },
        ],
        notes: "",
        photo_path: null,
        position: 1,
        created_at: now,
      },
    ],
    cardHomeInfo: [{ card_id: "c-base", home_info_id: "h1" }],
    expensesReady: true,
    privateReady: true,
    shoppingReady: true,
    cardLinksReady: true,
    expenses: [
      { id: "e1", card_id: "c-base", store: "Sherwin-Williams", amount: 120.31, spent_on: d(-1), category: "Materials", paid_by: P2, note: "", receipt_path: "x", created_at: now },
      { id: "e2", card_id: "c-base", store: "Lowe’s", amount: 210.4, spent_on: d(-2), category: "Materials", paid_by: P2, note: "", receipt_path: "x", created_at: now },
      { id: "e3", card_id: "c-base", store: "Home Depot", amount: 96.18, spent_on: d(-4), category: "Materials", paid_by: P1, note: "", receipt_path: null, created_at: now },
      { id: "e4", card_id: "c-base", store: "Harbor Freight", amount: 129.99, spent_on: d(-40), category: "Tools", paid_by: P1, note: "", receipt_path: null, created_at: now },
      { id: "e5", card_id: "c-rifle", store: "Camping store", amount: 310, spent_on: d(-2), category: "Other", paid_by: P1, note: "", receipt_path: null, created_at: now },
    ],
    shopping: [
      { id: "s1", card_id: "c-base", title: "Drywall sheets ×14", link: null, price: 196, bought: false, position: 1 },
      { id: "s2", card_id: "c-base", title: "LVP flooring, 240 sq ft", link: "https://www.lowes.com/x", price: 640, bought: false, position: 2 },
      { id: "s3", card_id: "c-base", title: "Joint compound, 4.5 gal", link: "https://www.homedepot.com/x", price: 18.98, bought: false, position: 3, item_id: "i-5" },
      { id: "s4", card_id: "c-base", title: "Mesh tape", link: null, price: 7.48, bought: true, position: 4, item_id: "i-5" },
    ],
    settings: { auto_archive_days: 7, show_calendar: true },
    calendarSwitchReady: true,
    mine: {
      user_id: OWNER_ID,
      accent: "pastel",
      projects_background: null,
      maintenance_background: null,
      calendar_background: null,
      work_background: null,
      look_theme: null,
      photo_blur: false,
    },
  };
}


/** Made-up money for the preview page (nobody's real numbers). */
function financeSeed(): FinData {
  const t = todayISO();
  const now = new Date().toISOString();
  const bill = (id: string, name: string, category: string, amount: number, due_day: number | null, extra: Partial<FinData["bills"][number]> = {}): FinData["bills"][number] => ({
    id, name, who: "both", category, amount, per_year: 12, due_day, next_due: null, account: "bills", autopay: true, auto_delivery: false, link: null, active: true, notes: "", position: Number(id.slice(1)), created_at: now, ...extra,
  });
  return {
    settings: { id: 1, split_mode: "pay", split_one: 60, emergency_months: 3, keep_months: 12, server_base_url: null, bills_balance: 2150, bills_balance_at: now, bills_balance_by: P1, spending_balance: 612.4, spending_balance_at: now, spending_balance_by: P2 },
    people: [
      { person: P1, pay_type: "salary", annual_salary: 78000, hourly_rate: null, hours_per_check: null, frequency: "biweekly", first_payday: addDays(t, -9), take_home: 2300, est_pct: null, take_home_is_estimate: false, send_bills: null, send_savings: null, bills_bank: null, spending_bank: null, savings_bank: null, sends: { spots: [{ id: "a", label: "Our bills", amount: 750, bank: "Capital One", kind: "bills" }, { id: "b", label: "Our savings", amount: 300, bank: "Capital One", kind: "savings" }, { id: "c", label: "Group spending", amount: 250, bank: "Capital One", kind: "spending" }], rest: { label: "Personal savings", bank: "UCCU", kind: "personal" } } },
      { person: P2, pay_type: "hourly", annual_salary: null, hourly_rate: 38, hours_per_check: 72, frequency: "biweekly", first_payday: addDays(t, -4), take_home: 2050, est_pct: null, take_home_is_estimate: true, send_bills: null, send_savings: null, bills_bank: null, spending_bank: null, savings_bank: null, sends: null },
    ],
    paystubs: [],
    bills: [
      bill("b1", "Mortgage", "House", 1480, 1),
      bill("b2", "City Power", "Utilities", 96, 12),
      bill("b3", "Internet", "Utilities", 70, 18),
      bill("b4", "Truck insurance", "Insurance", 640, null, { per_year: 2, next_due: addDays(t, 20) }),
      bill("b5", "Chewy dog food", "Pets", 84, 25, { auto_delivery: true, link: "https://chewy.com" }),
      bill("b6", "Storage unit", "Storage", 65, 28, { autopay: false, updated_at: now, updated_by: PARTNER_ID }),
      bill("b9", "Truck loan", "Vehicles", 450, 15),
      bill("b8", "Lawn care", "House", 55, Math.max(1, Number(addDays(t, -3).slice(8))), { autopay: false }),
      bill("b40", "Haircut", "Other", 40, null, { per_year: 9.45, account: "spending", who: P1, autopay: false }),
      bill("b7", "Trail maps app", "Memberships", 35, null, { per_year: 1, who: P1, next_due: addDays(t, 60) }),
    ],
    plan: [
      { id: "p1", category: "Groceries", monthly: 660, color: "var(--green)", position: 1 },
      { id: "p2", category: "Gas", monthly: 240, color: "var(--peach)", position: 2 },
      { id: "p3", category: "Eating out", monthly: 180, color: "var(--pink)", position: 3 },
      { id: "p4", category: "Home projects", monthly: 300, color: "var(--blue)", position: 4 },
    ],
    debts: [
      { id: "d1", name: "Apple Card", kind: "card", who: P1, balance: 420, apr: 24.9, promo_until: null, apr_after: null, minimum: 35, planned: 0, due_day: 30, paid_in_full: true, notes: "", position: 1, created_at: now },
      { id: "d2", name: "Truck loan", kind: "loan", who: "both", balance: 14200, apr: 6.4, promo_until: null, apr_after: null, minimum: 410, planned: 450, due_day: 15, paid_in_full: false, notes: "", position: 2, created_at: now, bill_id: "b9" },
      { id: "d3", name: "Travel card", kind: "card", who: P2, balance: 1850, apr: 22.5, promo_until: null, apr_after: null, minimum: 55, planned: 300, due_day: 9, paid_in_full: false, notes: "", position: 3, created_at: now },
      { id: "d4", name: "Mattress (0% card)", kind: "card", who: "both", balance: 1600, apr: 0, promo_until: "2027-10-01", apr_after: 29.9, minimum: 60, planned: 150, due_day: 20, paid_in_full: false, notes: "", position: 4, created_at: now },
      { id: "d5", name: "Store card", kind: "card", who: P1, balance: 640, apr: 26.9, promo_until: null, apr_after: null, minimum: 35, planned: null, due_day: 4, paid_in_full: false, notes: "", position: 5, created_at: now },
    ],
    savings: [
      { id: "s1", name: "Emergency fund", kind: "emergency", balance: 4200, target: null, position: 1, updated_at: now, contrib_one: 200, contrib_two: 150, contrib_every: "2weeks" },
      { id: "s2", name: "Vacation", kind: "goal", balance: 900, target: 5000, position: 2, updated_at: now, contrib_one: null, contrib_two: null, contrib_every: "month" },
      { id: "s3", name: "Yearly bills", kind: "yearly", balance: 380, target: null, position: 3, updated_at: now, contrib_one: null, contrib_two: null, contrib_every: "month" },
      { id: "s4", name: "New flooring", kind: "goal", balance: 1450, target: 6000, position: 4, updated_at: now, contrib_one: 75, contrib_two: 75, contrib_every: "2weeks" },
    ],
    log: [
      { id: "l2", savings_id: "s4", account: "savings", balance: 1450, noted_by: P2, noted_at: now },
      { id: "l1", savings_id: "s4", account: "savings", balance: 1375, noted_by: P1, noted_at: now },
    ],
    payments: [],
  };
}

// The Freezer and the grocery stores (their own small stores) get made-up data too.
previewFreezer({
  items: [
    { id: "f1", name: "Chicken enchiladas", recipe_id: null, prep_id: null, portions: 6, portions_left: 2, frozen_on: addDays(todayISO(), -80), use_by: addDays(todayISO(), 10), notes: "", created_at: "" },
    { id: "f2", name: "Beef chili", recipe_id: null, prep_id: null, portions: 8, portions_left: 8, frozen_on: addDays(todayISO(), -6), use_by: addDays(todayISO(), 84), notes: "", created_at: "" },
    { id: "f3", name: "Breakfast burritos", recipe_id: null, prep_id: null, portions: 12, portions_left: 7, frozen_on: addDays(todayISO(), -20), use_by: addDays(todayISO(), 70), notes: "", created_at: "" },
    { id: "f4", name: "Lasagna", recipe_id: null, prep_id: null, portions: 4, portions_left: 0, frozen_on: addDays(todayISO(), -60), use_by: addDays(todayISO(), 30), notes: "", created_at: "" },
  ],
  stores: { tortilla: "costco", "paper towel": "amazon" },
});

previewFoodStorage([
  { id: "fs1", name: "Black beans", category: "Canned goods", have: 6, want: 24, unit: "cans", best_by: addDays(todayISO(), 500), place: "Basement shelf", notes: "", created_at: "" },
  { id: "fs2", name: "Drinking water", category: "Water", have: 8, want: 8, unit: "cases", best_by: addDays(todayISO(), 60), place: "Garage", notes: "", created_at: "" },
  { id: "fs3", name: "White rice", category: "Grains & pasta", have: 50, want: 50, unit: "lb", best_by: null, place: "Basement shelf", notes: "", created_at: "" },
  { id: "fs4", name: "Flour", category: "Baking", have: 10, want: 25, unit: "lb", best_by: addDays(todayISO(), 200), place: "Pantry", notes: "", created_at: "" },
  { id: "fs5", name: "Canned chicken", category: "Meat & protein", have: 12, want: 12, unit: "cans", best_by: addDays(todayISO(), -20), place: "Basement shelf", notes: "", created_at: "" },
]);

/** Made-up meals for the preview page. */
// Fake recipes for the preview: enough of them, with real-length ingredients and steps, to see
// how the cookbook, a recipe and the editor lay out on every screen size.
const DEMO_RECIPES: [string, string[], string, string][] = [
  ["Chicken enchiladas", ["Dinner", "Mexican"], "45 min", "2 cups shredded chicken\n8 flour tortillas\n1 can (10 oz) red enchilada sauce\n2 cups shredded Mexican cheese\n1 can (4 oz) diced green chiles\n1/2 cup sour cream\n1 tsp cumin\n1/2 tsp garlic powder\nSalt and pepper"],
  ["Corn chowder", ["Dinner", "Soup"], "40 min", "4 cups corn\n2 russet potatoes, diced\n1 yellow onion, diced\n4 slices bacon\n3 cups chicken broth\n1 cup heavy cream\n2 tbsp flour\n2 tbsp butter"],
  ["French toast", ["Breakfast"], "20 min", "6 slices thick bread\n3 eggs\n1 cup milk\n1 tsp cinnamon\n1 tsp vanilla\n2 tbsp butter\nMaple syrup"],
  ["Sweet pulled pork", ["Dinner", "Crock-Pot"], "8 hr", "3 lb pork roast\n1 cup brown sugar\n1 can Coke\n1 cup barbecue sauce\n1 tsp garlic salt"],
  ["Sheet pan fajitas", ["Dinner", "Mexican"], "35 min", "1.5 lb chicken breast, sliced\n3 bell peppers, sliced\n1 red onion, sliced\n2 tbsp olive oil\n2 tbsp fajita seasoning\n8 tortillas\n1 lime"],
  ["Breakfast burritos", ["Breakfast", "Freezer"], "30 min", "12 eggs\n1 lb breakfast sausage\n2 cups hash browns\n2 cups cheddar\n12 tortillas\nSalsa"],
  ["Beef and broccoli", ["Dinner", "Asian"], "25 min", "1 lb flank steak, sliced thin\n4 cups broccoli florets\n1/2 cup soy sauce\n2 tbsp brown sugar\n1 tbsp cornstarch\n3 cloves garlic\n1 tbsp ginger\n2 cups rice"],
  ["Turkey chili", ["Dinner", "Soup", "Freezer"], "1 hr", "1 lb ground turkey\n1 onion\n2 cans kidney beans\n1 can diced tomatoes\n1 can tomato sauce\n2 tbsp chili powder\n1 tsp cumin"],
  ["Overnight oats", ["Breakfast", "Meal prep"], "5 min", "1/2 cup rolled oats\n1/2 cup milk\n1/4 cup Greek yogurt\n1 tbsp chia seeds\n1 tbsp honey\nBerries"],
  ["Chicken alfredo bake", ["Dinner", "Pasta"], "50 min", "1 lb penne\n2 cups cooked chicken\n1 jar alfredo sauce\n2 cups mozzarella\n1/2 cup parmesan\n2 cups broccoli"],
  ["Smash burgers", ["Dinner", "Grill"], "20 min", "1 lb ground beef (80/20)\n4 buns\n4 slices American cheese\n1 onion, sliced thin\nPickles\nBurger sauce"],
  ["Greek chicken bowls", ["Lunch", "Meal prep"], "40 min", "1.5 lb chicken thighs\n2 cups rice\n1 cucumber\n1 pint cherry tomatoes\n1/2 red onion\n1/2 cup feta\nTzatziki\n1 lemon\n1 tbsp oregano"],
  ["Banana bread", ["Dessert", "Baking"], "1 hr 10 min", "3 ripe bananas\n1/3 cup melted butter\n3/4 cup sugar\n1 egg\n1 tsp vanilla\n1 tsp baking soda\n1 1/2 cups flour"],
  ["Elk tacos", ["Dinner", "Wild game", "Mexican"], "25 min", "1 lb ground elk\n1 packet taco seasoning\n10 taco shells\nLettuce\nTomato\nCheddar\nSour cream"],
  ["Protein pancakes", ["Breakfast", "Meal prep"], "15 min", "1 cup oats\n1 banana\n2 eggs\n1 scoop protein powder\n1 tsp baking powder\n1/2 cup milk"],
  ["Zuppa toscana", ["Dinner", "Soup"], "45 min", "1 lb Italian sausage\n4 russet potatoes\n1 onion\n4 cups chicken broth\n1 bunch kale\n1 cup heavy cream\n4 slices bacon"],
  ["Chicken salad sandwiches", ["Lunch"], "15 min", "2 cups cooked chicken\n1/2 cup mayo\n2 stalks celery\n1/2 cup grapes\n1/4 cup pecans\nCroissants"],
  ["Dutch oven peach cobbler", ["Dessert", "Camping"], "50 min", "2 cans sliced peaches\n1 box yellow cake mix\n1 can Sprite\n1/2 cup butter\nCinnamon"],
  ["Tin foil dinners", ["Dinner", "Camping"], "45 min", "1 lb ground beef\n4 potatoes, sliced\n4 carrots, sliced\n1 onion\n1 can cream of mushroom soup\nSeasoned salt"],
  ["Trail mix energy bites", ["Snack", "Meal prep"], "10 min", "1 cup oats\n1/2 cup peanut butter\n1/3 cup honey\n1/2 cup chocolate chips\n2 tbsp flax"],
  ["Buffalo chicken dip", ["Snack", "Game day"], "30 min", "2 cups shredded chicken\n8 oz cream cheese\n1/2 cup buffalo sauce\n1/2 cup ranch\n1 cup cheddar"],
  ["Slow cooker pot roast", ["Dinner", "Crock-Pot"], "8 hr", "3 lb chuck roast\n1 lb baby potatoes\n4 carrots\n1 onion\n2 cups beef broth\n1 packet onion soup mix"],
  ["Teriyaki salmon", ["Dinner", "Asian"], "25 min", "4 salmon fillets\n1/2 cup teriyaki sauce\n2 cups rice\n2 cups snap peas\nSesame seeds\nGreen onion"],
  ["Cinnamon rolls", ["Breakfast", "Baking"], "2 hr", "For the dough:\n4 cups flour\n1 packet yeast\n1 cup warm milk\n1/3 cup butter\n2 eggs\nFor the filling:\n1 cup brown sugar\n2 tbsp cinnamon\n1/3 cup butter\nFor the frosting:\n4 oz cream cheese\n1 1/2 cups powdered sugar"],
];
const DEMO_STEPS = [
  "Heat the oven to 375°F and grease a 9x13 baking dish. Get everything measured out and set by the stove before you start.",
  "Cook the meat in a large skillet over medium-high heat until browned, about 6 to 8 minutes, breaking it up as it cooks. Drain off most of the fat.",
  "Stir in the seasoning, half of the sauce and the vegetables. Simmer for 5 minutes, until everything is coated and warmed through.",
  "Build it in the dish: sauce first, then the filling, then the rest of the sauce and the cheese on top.",
  "Bake uncovered for 20 to 25 minutes, until the cheese is melted and bubbling at the edges.",
  "Let it rest for 5 minutes, then serve with whatever toppings you like. Leftovers keep 4 days in the fridge.",
];

function mealsSeed(): MealsData {
  const t = todayISO();
  const now = new Date().toISOString();
  const plan = (id: string, day: string, meal: MealsData["plan"][number]["meal"], recipe_id: string | null, note = ""): MealsData["plan"][number] => ({ id, day, meal, recipe_id, note, position: 1, created_at: now });
  return {
    recipes: DEMO_RECIPES.map(([title, categories, time, ingredients], i) => ({
      id: `r${i + 1}`,
      title,
      description: i % 3 === 0 ? "A weeknight standby. Doubles well and freezes even better." : "",
      ingredients,
      directions: DEMO_STEPS.slice(0, 3 + (i % 4)).join("\n"),
      notes: i % 2 === 0 ? `${NAME2} likes extra cheese. Swap in ground turkey for a lighter one.` : "",
      nutrition: i % 4 === 0 ? "Per serving: 420 calories, 32 g protein, 38 g carbs, 14 g fat" : "",
      servings: "4",
      prep_time: "15 min",
      cook_time: time,
      total_time: time,
      source: i % 3 === 1 ? "Family recipe" : "",
      source_url: null,
      rating: (i * 7) % 6,
      favorite: i % 5 === 0,
      categories,
      photo_path: null,
      paprika_uid: null,
      created_at: now,
      updated_at: now,
    })),
    plan: [
      plan("m1", t, "dinner", "r1"),
      plan("m2", addDays(t, 1), "dinner", "r2"),
      plan("m3", addDays(t, 2), "breakfast", "r3"),
      plan("m4", addDays(t, 2), "dinner", null, "Leftovers"),
      plan("m5", addDays(t, 3), "lunch", "r12"),
      plan("m6", addDays(t, 3), "dinner", "r7"),
      plan("m7", addDays(t, 4), "dinner", "r11"),
      plan("m8", addDays(t, -1), "dinner", "r8"),
    ],
    groceries: [
      { id: "g1", name: "8 tortillas", aisle: "Bakery", checked: false, recipe_id: "r1", position: 1, created_at: now },
      { id: "g2", name: "1 onion", aisle: "Produce", checked: false, recipe_id: "r2", position: 2, created_at: now },
      { id: "g3", name: "Milk", aisle: "Dairy", checked: true, recipe_id: null, position: 3, created_at: now },
      { id: "g4", name: "3 bell peppers", aisle: "Produce", checked: false, recipe_id: "r5", position: 4, created_at: now },
      { id: "g5", name: "1 lb flank steak", aisle: "Meat", checked: false, recipe_id: "r7", position: 5, created_at: now },
      { id: "g6", name: "2 cups rice", aisle: "Pasta & grains", checked: false, recipe_id: "r7", position: 6, created_at: now },
      { id: "g7", name: "Paper towels", aisle: "Other", checked: false, recipe_id: null, position: 7, created_at: now },
    ],
    pantry: [],
  };
}

export function Tagged3Gallery() {
  const mounted = useMounted();
  const params = useSearchParams();
  // &look=mocha | latte | dark | black (the shared theme's looks); Mocha when left out.
  const look = params.get("look") ?? "mocha";
  useEffect(() => {
    document.documentElement.dataset.theme = look;
  }, [look]);
  if (!mounted) return null;
  const screen = params.get("screen") ?? "lists";
  return (
    <PreviewDataProvider seed={seed()}>
      {params.get("shell") === "1" ? (
        <WorkBoardProvider>
          <FinanceProvider preview={financeSeed()}>
          <MealsProvider preview={mealsSeed()}>
          <BoardsProvider>
            <FocusProvider preview={focusSeed()}>
              <AppShell>
                <Screen screen={screen} id={params.get("id")} />
              </AppShell>
              <Notices />
            </FocusProvider>
          </BoardsProvider>
          </MealsProvider>
          </FinanceProvider>
        </WorkBoardProvider>
      ) : (
        // Finance and Meals get fake data too (?screen=finance | bills | debts | meals | recipes | groceries).
        <FinanceProvider preview={financeSeed()}>
          <MealsProvider preview={mealsSeed()}>
            <div className="flex min-h-dvh">
              <Screen screen={screen} id={params.get("id")} />
            </div>
            <Notices />
          </MealsProvider>
        </FinanceProvider>
      )}
    </PreviewDataProvider>
  );
}

function Screen({ screen, id }: { screen: string; id: string | null }) {
  if (screen === "project") return <ProjectPage cardId={id ?? "c-base"} />;
  if (screen === "step") return <GalleryStep id={id ?? "i-5"} />;
  if (screen === "maintenance") return <MaintenanceBoard />;
  if (screen === "calendar") return <CalendarPage />;
  if (screen === "settings") return <SettingsPage />;
  if (screen === "focus") return <PomodoroPage />;
  if (screen === "habits") return <HabitsPage />;
  if (screen === "countdowns") return <CountdownsPage />;
  if (screen === "statistics") return <StatisticsPage />;
  if (screen === "finance") return <FinanceDashboard />;
  if (screen === "bills") return <BillsPage />;
  if (screen === "debts") return <DebtsPage />;
  if (screen === "paychecks") return <PaychecksPage />;
  if (screen === "meals") return <MealsWeek />;
  if (screen === "recipes") return <RecipesPage />;
  if (screen === "pantry") return <PantryPage />;
  if (screen === "prep") return <PrepPage />;
  if (screen === "groceries") return <GroceriesPage />;
  if (screen === "freezer") return <FreezerPage />;
  if (screen === "storage") return <FoodStoragePage />;
  if (screen === "savings") return <SavingsPage />;
  if (screen === "spending") return <SpendingPage />;
  if (screen === "finsettings") return <FinanceSettingsPage />;
  if (screen === "finadd") return <FinanceAddPage />;
  return <ListsWithPane />;
}

/** ?screen=step: the Tagged 3 step page with the fake data. */
function GalleryStep({ id }: { id: string }) {
  const { cards, items } = useStore();
  const step = items.find((i) => i.id === id);
  const card = cards.find((c) => c.id === step?.card_id);
  return card && step ? <StepPage card={card} step={step} /> : null;
}

/** Fake Pomodoro, Habits and Countdowns for ?screen=focus | habits | countdowns | statistics. */
function focusSeed(): FocusPreview {
  const day = (n: number) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const at = (n: number, h: number, m = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    d.setHours(h, m, 0, 0);
    return d.toISOString();
  };
  const base = { owner: OWNER_ID, icon_path: null, per_week: 3, every_days: 2, goal_amount: 1, goal_unit: "", check_mode: "auto" as const, record_step: 1, start_date: day(-90), goal_days: null, reminders: [], constant_reminder: false, checkin_style: "icon" as const, shared: false, archived_at: null, created_at: at(-90, 8) };
  const habits = [
    { ...base, id: "h1", name: "Drink 100 oz of water", icon: "💧", frequency: "daily" as const, days: [0, 1, 2, 3, 4, 5, 6], goal_kind: "amount" as const, goal_amount: 100, goal_unit: "oz", record_step: 20, section: "Morning", position: 1, reminders: ["07:00", "12:00"] },
    { ...base, id: "h2", name: "Lift", icon: "🏋️", frequency: "daily" as const, days: [0, 2, 4], goal_kind: "all" as const, section: "Afternoon", position: 2 },
    { ...base, id: "h3", name: "Read 20 minutes", icon: "📖", frequency: "daily" as const, days: [0, 1, 2, 3, 4, 5, 6], goal_kind: "all" as const, section: "Night", position: 3, goal_days: 30 },
    { ...base, id: "h4", name: "Walk the dogs", icon: "🐕", frequency: "daily" as const, days: [0, 1, 2, 3, 4, 5, 6], goal_kind: "all" as const, section: "Others", position: 4, shared: true },
  ];
  const checks = [];
  for (let n = -40; n <= 0; n++) {
    if (n !== -3 && n !== 0) checks.push({ habit_id: "h1", day: day(n), amount: 100, done: true, note: n === -1 ? "Hit it by lunch" : "", by_user: OWNER_ID });
    if (n % 2 === 0 && n !== 0) checks.push({ habit_id: "h2", day: day(n), amount: 1, done: true, note: "", by_user: OWNER_ID });
    if (n % 3 !== 0 && n !== 0) checks.push({ habit_id: "h3", day: day(n), amount: 1, done: true, note: "", by_user: OWNER_ID });
    checks.push({ habit_id: "h4", day: day(n), amount: 1, done: true, note: "", by_user: OWNER_ID });
  }
  checks.push({ habit_id: "h1", day: day(0), amount: 40, done: false, note: "", by_user: OWNER_ID });
  const rec = (id: string, n: number, h: number, m: number, mins: number, title: string, kind: "pomo" | "stopwatch" = "pomo", note = "") => ({
    id, owner: OWNER_ID, kind, started_at: at(n, h, m), ended_at: new Date(new Date(at(n, h, m)).getTime() + mins * 60000).toISOString(), pomos: kind === "pomo" ? 1 : 0,
    card_id: null, item_id: null, todo_id: null, habit_id: null, task_title: title, note, created_at: at(n, h, m),
  });
  const records = [
    rec("r1", 0, 13, 5, 25, "Hang and mud drywall"),
    rec("r2", 0, 12, 30, 25, "Hang and mud drywall", "pomo", "Second coat on the north wall"),
    rec("r3", 0, 10, 10, 25, "Organize Camping Gear"),
    rec("r4", -1, 19, 15, 47, "Trailer Bearings", "stopwatch"),
    rec("r5", -2, 9, 0, 25, "Inbox"),
    rec("r6", -3, 20, 0, 50, "Basement Office"),
  ];
  const countdowns = [
    { id: "k1", owner: OWNER_ID, name: "Christmas", emoji: "🎄", on_date: `${new Date().getFullYear()}-12-25`, repeat_yearly: true, shared: true, created_at: at(-10, 8) },
    { id: "k2", owner: OWNER_ID, name: "Spring camping trip", emoji: "🏕️", on_date: `${new Date().getFullYear() + 1}-04-10`, repeat_yearly: false, shared: false, created_at: at(-10, 8) },
    { id: "k3", owner: "other", name: "Thanksgiving", emoji: "🦃", on_date: `${new Date().getFullYear()}-11-26`, repeat_yearly: false, shared: true, created_at: at(-10, 8) },
  ];
  return { habits, checks, records, countdowns };
}
