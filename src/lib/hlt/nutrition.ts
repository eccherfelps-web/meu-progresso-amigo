import type { Profile } from "./types";

export function validateNutrition(p: Profile): string | null {
  if (![p.weight_current_kg, p.height_cm, p.age].every((n) => Number.isFinite(n) && n > 0))
    return "Informe peso, altura e idade válidos.";
  const n = p.nutrition;
  if (!n)
    return Number.isFinite(p.fat_daily_limit_g) && p.fat_daily_limit_g >= 0
      ? null
      : "Informe uma meta de gordura válida.";
  if (
    n.maintenance_kcal !== undefined &&
    (!Number.isFinite(n.maintenance_kcal) || n.maintenance_kcal <= 0)
  )
    return "Manutenção deve ser maior que zero.";
  if (!Number.isFinite(n.adjustment_percent) || Math.abs(n.adjustment_percent) > 20)
    return "Ajuste deve estar entre −20% e +20%.";
  if (!Number.isFinite(n.protein_per_kg) || n.protein_per_kg < 0.5 || n.protein_per_kg > 3)
    return "Proteína deve estar entre 0,5 e 3 g/kg.";
  if (!Number.isFinite(n.fat_per_kg) || n.fat_per_kg < 0.3 || n.fat_per_kg > 2)
    return "Gordura deve estar entre 0,3 e 2 g/kg.";
  if (!Number.isInteger(n.meals_per_day) || n.meals_per_day < 1 || n.meals_per_day > 8)
    return "Escolha de 1 a 8 refeições.";
  if (
    n.fiber_goal_g !== undefined &&
    (!Number.isFinite(n.fiber_goal_g) || n.fiber_goal_g < 0 || n.fiber_goal_g > 100)
  )
    return "Meta de fibras inválida.";
  const result = calculateNutrition(p);
  return result.kcal < result.protein_g * 4 + result.fat_g * 9
    ? "Proteínas e gorduras ultrapassam a meta calórica. Revise os valores."
    : null;
}

/** One calculation engine for UI and MCP. Profiles without v2 retain their old targets. */
export function calculateNutrition(p: Profile, rest = false) {
  const legacy = !p.nutrition;
  const factors = {
    sedentary: 1.2,
    light: 1.375,
    moderate: 1.55,
    active: 1.725,
    very_active: legacy ? 1.725 : 1.9,
  };
  const basal =
    10 * p.weight_current_kg + 6.25 * p.height_cm - 5 * p.age + (p.sex === "female" ? -161 : 5);
  const estimated = Math.round(basal * factors[p.activity_level]);
  const maintenance = p.nutrition?.maintenance_kcal ?? estimated;
  const kcal = legacy
    ? estimated +
      (p.goal_type === "clean_bulk" ? (rest ? 0 : 300) : p.goal_type === "cut" ? -400 : 0)
    : Math.round(maintenance * (1 + p.nutrition!.adjustment_percent / 100));
  const protein_g = Math.round(p.weight_current_kg * (p.nutrition?.protein_per_kg ?? 2.2));
  const fat_g = legacy
    ? p.fat_daily_limit_g
    : Math.round(p.weight_current_kg * p.nutrition!.fat_per_kg);
  const carbs_g = Math.max(0, Math.round((kcal - protein_g * 4 - fat_g * 9) / 4));
  return { kcal, protein_g, fat_g, carbs_g, maintenance, estimated, basal, legacy };
}
