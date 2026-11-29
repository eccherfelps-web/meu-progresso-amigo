import { z } from "zod";
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  num = z.number().finite().nonnegative();
const food = z
  .object({
    name: z.string(),
    grams: num,
    kcal: num,
    protein_g: num,
    carbs_g: num,
    fat_g: num,
    fiber_g: num.optional(),
  })
  .passthrough();
const foodLog = z
  .object({
    date: day,
    meals: z
      .object({
        breakfast: z.array(food),
        lunch: z.array(food),
        preworkout: z.array(food),
        dinner: z.array(food),
        snacks: z.array(food),
      })
      .passthrough(),
  })
  .passthrough();
const session = z
  .object({
    id: z.string(),
    date: z.string(),
    duration_min: num,
    exercises: z.array(
      z
        .object({
          exercise_id: z.string(),
          name: z.string(),
          group: z.enum(["push", "pull", "legs"]),
          sets: z.array(
            z
              .object({
                weight_kg: z.number().finite(),
                reps: num,
                rpe: z.number().min(1).max(10).optional(),
                rir: z.number().min(0).max(10).optional(),
              })
              .passthrough(),
          ),
        })
        .passthrough(),
    ),
  })
  .passthrough();
const profile = z
  .object({
    name: z.string(),
    age: z.number().positive(),
    height_cm: z.number().positive(),
    weight_current_kg: z.number().positive(),
    weight_goal_kg: z.number().positive(),
    goal_type: z.enum(["clean_bulk", "cut", "maintain", "recomp"]),
    activity_level: z.enum(["sedentary", "light", "moderate", "active", "very_active"]),
    fat_daily_limit_g: num,
    nutrition: z
      .object({
        version: z.literal(2),
        maintenance_kcal: z.number().positive().optional(),
        adjustment_percent: z.number().min(-20).max(20),
        protein_per_kg: z.number().min(0.5).max(3),
        fat_per_kg: z.number().min(0.3).max(2),
        meals_per_day: z.number().int().min(1).max(8),
        fiber_goal_g: num.max(100).optional(),
      })
      .optional(),
  })
  .passthrough();
const schemas: Record<string, z.ZodType> = {
  hlt_profile: profile,
  hlt_food_logs: z.array(foodLog),
  hlt_workout_sessions: z.array(session),
  hlt_weight_logs: z.array(z.object({ date: day, weight_kg: z.number().positive() }).passthrough()),
  hlt_hydration_logs: z.array(z.object({ date: day, cups: num }).passthrough()),
  hlt_runs: z.array(
    z
      .object({
        id: z.string(),
        date: day,
        distance_km: z.number().positive(),
        duration_min: z.number().positive(),
      })
      .passthrough(),
  ),
  hlt_sleep: z.array(
    z
      .object({
        date: day,
        hours: num.max(24),
        quality: z.number().min(1).max(5),
        fatigue: z.number().min(1).max(5),
        readiness: z.number().min(1).max(5),
      })
      .passthrough(),
  ),
};
export function validateBackup(data: Record<string, unknown>) {
  for (const [k, v] of Object.entries(data)) {
    const schema = schemas[k];
    if (schema && !schema.safeParse(v).success)
      throw new Error(`Backup inválido: ${k}. Nenhum registro foi alterado.`);
  }
}
