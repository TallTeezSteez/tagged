// The two people and the money math. Run twice (see package.json): with the database's normal
// words for the two people, and with other words set in the environment, like an older database has.
import assert from "node:assert/strict";
import { test } from "node:test";
import { billsByPerson, savingsEach, type FinData } from "@/lib/finance-math";
import { fromDb, P1, P2, toDb } from "@/lib/people";
import { personName } from "@/lib/types";

const pay = (person: typeof P1 | typeof P2, take_home: number) => ({ person, pay_type: "salary", annual_salary: 52000, hourly_rate: null, hours_per_check: null, frequency: "biweekly", first_payday: "2026-01-02", take_home, est_pct: null, take_home_is_estimate: false }) as FinData["people"][number];
const bill = (who: string, amount: number) => ({ id: who, name: who, who, category: "House", amount, per_year: 12, due_day: 1, next_due: null, account: "bills", autopay: true, active: true, notes: "", position: 1 }) as unknown as FinData["bills"][number];

const data = (over: Partial<FinData> = {}): FinData =>
  ({ settings: { id: 1, split_mode: "percent", split_one: 60, emergency_months: 3, keep_months: 12 }, people: [pay(P1, 1500), pay(P2, 1000)], paystubs: [], bills: [], plan: [], debts: [], savings: [], log: [], payments: [], ...over }) as unknown as FinData;

test("rows from the database come in with the code's names, and go back with the database's", () => {
  const row = { id: 1, [`split_${P1}`]: 60, [`contrib_${P1}`]: 5, [`contrib_${P2}`]: 7 };
  assert.deepEqual(fromDb(row), { id: 1, split_one: 60, contrib_one: 5, contrib_two: 7 });
  assert.deepEqual(toDb({ id: 1, split_one: 60, contrib_one: 5, contrib_two: 7 }), row);
});

test("own bills stay with their person, shared ones split", () => {
  const r = billsByPerson(data({ bills: [bill(P1, 100), bill(P2, 50), bill("both", 200)] }));
  assert.equal(r[P1], 100 + 120);
  assert.equal(r[P2], 50 + 80);
  assert.equal(r.own[P1], 100);
  assert.equal(r.own[P2], 50);
});

test("savings use each person's own amount", () => {
  const goal = { id: "g", name: "Trip", kind: "goal", balance: 0, target: 1000, position: 1, updated_at: "", contrib_one: 40, contrib_two: 10, contrib_every: "2weeks" } as FinData["savings"][number];
  const d = data({ savings: [goal] });
  const each = (p: FinData["people"][number]) => savingsEach(d, p);
  assert.ok(each(d.people[0]) && each(d.people[1]));
  assert.notDeepEqual(each(d.people[0]), each(d.people[1]));
});

test("each person has a name", () => {
  assert.notEqual(personName(P1), personName(P2));
});
