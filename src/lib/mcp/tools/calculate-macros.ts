import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { calculateNutrition, validateNutrition } from "../../hlt/nutrition";
import type { Profile } from "../../hlt/types";

export default defineTool({
  name: "calculate_macros",
  title: "Calcular macros — Garou 2.0",
  description:
    "Mesmo motor da interface. Modo garou usa manutenção ajustável e percentuais; legacy preserva as metas de perfis antigos. Não lê nem altera registros pessoais.",
  inputSchema: {
    weightKg: z.number().positive(),
    heightCm: z.number().positive(),
    age: z.number().int().positive(),
    sex: z.enum(["male", "female"]),
    activityLevel: z.enum(["sedentary", "light", "moderate", "active", "very_active"]),
    goal: z.enum(["cut", "maintain", "bulk", "recomp"]),
    mode: z.enum(["garou", "legacy"]).default("garou"),
    maintenanceKcal: z.number().positive().optional(),
    adjustmentPercent: z.number().min(-20).max(20).optional(),
    proteinPerKg: z.number().min(0.5).max(3).default(2),
    fatPerKg: z.number().min(0.3).max(2).default(1),
    legacyFatG: z.number().nonnegative().default(50),
    restDay: z.boolean().default(false),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: (v) => {
    const p: Profile = {
      name: "",
      age: v.age,
      height_cm: v.heightCm,
      weight_current_kg: v.weightKg,
      weight_goal_kg: v.weightKg,
      sex: v.sex,
      activity_level: v.activityLevel,
      training_days_per_week: 0,
      fat_daily_limit_g: v.legacyFatG,
      goal_type: v.goal === "bulk" ? "clean_bulk" : v.goal,
      ...(v.mode === "garou"
        ? {
            nutrition: {
              version: 2 as const,
              maintenance_kcal: v.maintenanceKcal,
              adjustment_percent:
                v.adjustmentPercent ?? (v.goal === "cut" ? -5 : v.goal === "bulk" ? 5 : 0),
              protein_per_kg: v.proteinPerKg,
              fat_per_kg: v.fatPerKg,
              meals_per_day: 4,
            },
          }
        : {}),
    };
    const error = validateNutrition(p);
    if (error) throw new Error(error);
    const m = calculateNutrition(p, v.restDay);
    return {
      content: [
        {
          type: "text",
          text: `Meta: ${m.kcal} kcal | Proteína: ${m.protein_g}g | Carbo: ${m.carbs_g}g | Gordura: ${m.fat_g}g`,
        },
      ],
      structuredContent: {
        bmr: Math.round(m.basal),
        tdee: m.estimated,
        maintenanceKcal: m.maintenance,
        targetKcal: m.kcal,
        proteinG: m.protein_g,
        carbsG: m.carbs_g,
        fatG: m.fat_g,
      },
    };
  },
});
