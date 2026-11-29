import { calculateNutrition } from "./nutrition";
import type { Profile } from "./types";

export interface Macros {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export { calculateNutrition } from "./nutrition";
export function bmr(p: Profile): number {
  return calculateNutrition(p).basal;
}
export function activityFactor(level: Profile["activity_level"]): number {
  return { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, very_active: 1.9 }[level];
}
export function tdee(p: Profile): number {
  return calculateNutrition(p).estimated;
}
export function dailyMacros(p: Profile, isRestDay = false): Macros {
  return calculateNutrition(p, isRestDay);
}

/** Converte uma data para "YYYY-MM-DD" no fuso LOCAL do usuário.
 *  Usar isto em vez de toISOString() (que é UTC e adianta/atrasa o dia para
 *  quem não está em UTC — ex.: Brasil UTC-3, um treino às 21h virava o dia
 *  seguinte). */
export function toLocalISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function todayISO(): string {
  return toLocalISO(new Date());
}

/** Extrai "YYYY-MM-DD" LOCAL de um timestamp ISO salvo (ex.: data de sessão).
 *  Se a string já for só data (10 chars), retorna como está. */
export function localDayOf(isoTimestamp: string): string {
  if (isoTimestamp.length <= 10) return isoTimestamp;
  return toLocalISO(new Date(isoTimestamp));
}

export function fmtDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y.slice(2)}`;
}
