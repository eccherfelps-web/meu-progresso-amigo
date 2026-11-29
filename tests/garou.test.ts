import test from "node:test";
import assert from "node:assert/strict";
import { calculateNutrition, validateNutrition } from "../src/lib/hlt/nutrition";
import { weightComparison, pace, trainingSummary, weeklyReport } from "../src/lib/hlt/garou";
import { DEFAULT_PROFILE } from "../src/lib/hlt/defaults";
import type { Profile } from "../src/lib/hlt/types";
const v2: Profile = {
  ...DEFAULT_PROFILE,
  weight_current_kg: 70,
  nutrition: {
    version: 2,
    maintenance_kcal: 2500,
    adjustment_percent: -5,
    protein_per_kg: 2,
    fat_per_kg: 1,
    meals_per_day: 4,
  },
};
test("v2 energy and macros match requested adjustable method", () => {
  const m = calculateNutrition(v2);
  assert.equal(m.kcal, 2375);
  assert.equal(m.protein_g, 140);
  assert.equal(m.fat_g, 70);
  assert.equal(m.carbs_g, 296);
  assert.equal(calculateNutrition(v2, true).kcal, m.kcal);
  assert.equal(validateNutrition(v2), null);
});
test("legacy profile is not mutated and retains targets on rest and training days", () => {
  const p = structuredClone(DEFAULT_PROFILE),
    copy = structuredClone(p);
  const basal = 10 * p.weight_current_kg + 6.25 * p.height_cm - 5 * p.age + 5;
  assert.equal(calculateNutrition(p).kcal, Math.round(basal * 1.725) + 300);
  assert.equal(calculateNutrition(p, true).kcal, Math.round(basal * 1.725));
  assert.equal(calculateNutrition(p).fat_g, p.fat_daily_limit_g);
  assert.deepEqual(p, copy);
});
test("invalid and energetically inconsistent input is rejected", () => {
  for (const n of [NaN, Infinity, -2])
    assert.ok(validateNutrition({ ...v2, weight_current_kg: n }));
  assert.ok(validateNutrition({ ...v2, nutrition: { ...v2.nutrition!, maintenance_kcal: 500 } }));
  assert.ok(validateNutrition({ ...v2, nutrition: { ...v2.nutrition!, meals_per_day: 0 } }));
});
test("weight means exclude future and deduplicate dates", () => {
  assert.deepEqual(
    weightComparison(
      [
        { date: "2026-11-29", weight_kg: 70 },
        { date: "2026-11-29", weight_kg: 72 },
        { date: "2026-11-30", weight_kg: 99 },
        { date: "2026-11-20", weight_kg: 74 },
      ],
      "2026-11-29",
    ),
    { current: 72, previous: 74, currentDays: 1, previousDays: 1 },
  );
});
test("pace rounds seconds without rendering 5:60", () => {
  assert.equal(pace(5, 30), "6:00");
  assert.equal(pace(0, 30), "—");
  assert.equal(pace(1, 5.999), "6:00");
});
test("report excludes future records and distinguishes missing sleep", () => {
  const r = weeklyReport(
    {
      runs: [{ id: "a", date: "2026-11-30", distance_km: 10, duration_min: 60 }],
      sleeps: [],
      foods: [],
      weights: [],
      sessions: [],
    },
    "2026-11-29",
  );
  assert.equal(r.km, 0);
  assert.equal(r.sleepHours, null);
  assert.equal(r.foodDays, 0);
});
test("volume counts recorded direct sets and distinct days", () => {
  const s: any = {
    id: "a",
    date: "2026-11-29",
    exercises: [
      {
        exercise_id: "x",
        name: "Flexão",
        muscle: "Peito",
        group: "push",
        sets: [
          { reps: 10, weight_kg: 0, rir: 2, rpe: 8 },
          { reps: 0, weight_kg: 0 },
        ],
      },
    ],
  };
  const r = trainingSummary([s, { ...s, id: "b" }], [], "2026-11-29");
  assert.equal(r[0].sets, 2);
  assert.equal(r[0].frequency, 1);
  assert.equal(r[0].rir, 2);
});

test("MCP and UI use identical v2 and legacy calculations", async () => {
  const tool = (await import("../src/lib/mcp/tools/calculate-macros")).default;
  for (const mode of ["garou", "legacy"] as const) {
    const inputs = {
      weightKg: 70,
      heightCm: 171,
      age: 21,
      sex: "female" as const,
      activityLevel: "very_active" as const,
      goal: "cut" as const,
      mode,
      maintenanceKcal: 2500,
      adjustmentPercent: -5,
      proteinPerKg: 2,
      fatPerKg: 1,
      legacyFatG: 50,
      restDay: false,
    };
    const response = await (tool as any).handler(inputs);
    const p: Profile = {
      ...v2,
      age: 21,
      height_cm: 171,
      sex: "female",
      goal_type: "cut",
      fat_daily_limit_g: 50,
      nutrition: mode === "garou" ? v2.nutrition : undefined,
    };
    const m = calculateNutrition(p);
    assert.equal(response.structuredContent.targetKcal, m.kcal);
    assert.equal(response.structuredContent.fatG, m.fat_g);
    assert.equal(response.structuredContent.proteinG, m.protein_g);
    assert.equal(response.structuredContent.carbsG, m.carbs_g);
  }
});
