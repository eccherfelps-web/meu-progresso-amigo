import type { Exercise, FoodLog, WeightLog, WorkoutSession } from "./types";
import { localDayOf, todayISO } from "./calc";
export interface RunLog {
  id: string;
  date: string;
  distance_km: number;
  duration_min: number;
  effort?: number;
  notes?: string;
}
export interface SleepLog {
  date: string;
  hours: number;
  quality: number;
  fatigue: number;
  readiness: number;
}
export type ActivityPlan = {
  day: number;
  activity: "strength" | "calisthenics" | "run" | "rest";
  minutes: number;
};
export function daysBefore(day: string, days: number) {
  const d = new Date(day + "T12:00:00");
  d.setDate(d.getDate() - days);
  const y = d.getFullYear(),
    m = String(d.getMonth() + 1).padStart(2, "0"),
    n = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${n}`;
}
export function inPeriod(day: string, end: string, days = 7) {
  return day >= daysBefore(end, days - 1) && day <= end;
}
export function weightComparison(logs: WeightLog[], end = todayISO()) {
  const unique = [
    ...new Map(
      logs.filter((l) => Number.isFinite(l.weight_kg) && l.weight_kg > 0).map((l) => [l.date, l]),
    ).values(),
  ];
  const current = unique.filter((l) => inPeriod(l.date, end)),
    previous = unique.filter((l) => inPeriod(l.date, daysBefore(end, 7)));
  const mean = (a: WeightLog[]) =>
    a.length ? a.reduce((s, l) => s + l.weight_kg, 0) / a.length : null;
  return {
    current: mean(current),
    previous: mean(previous),
    currentDays: current.length,
    previousDays: previous.length,
  };
}
export function pace(km: number, minutes: number) {
  if (!(km > 0 && minutes > 0)) return "—";
  const secs = Math.round((minutes * 60) / km);
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
}
export function trainingSummary(
  sessions: WorkoutSession[],
  exercises: Exercise[],
  end = todayISO(),
) {
  const muscles = new Map<
    string,
    { sets: number; days: Set<string>; rpe: number[]; rir: number[] }
  >();
  for (const session of sessions.filter((s) => inPeriod(localDayOf(s.date), end)))
    for (const ex of session.exercises) {
      const name =
        ex.muscle ||
        exercises.find((e) => e.id === ex.exercise_id)?.muscle ||
        `Grupo ${ex.group} (músculo não informado)`;
      const row = muscles.get(name) ?? { sets: 0, days: new Set<string>(), rpe: [], rir: [] };
      const valid = ex.sets.filter((s) => s.reps > 0);
      row.sets += valid.length;
      if (valid.length) row.days.add(localDayOf(session.date));
      for (const set of valid) {
        if (set.rpe != null) row.rpe.push(set.rpe);
        if (set.rir != null) row.rir.push(set.rir);
      }
      muscles.set(name, row);
    }
  const avg = (a: number[]) => (a.length ? a.reduce((s, n) => s + n, 0) / a.length : null);
  return [...muscles.entries()].map(([muscle, r]) => ({
    muscle,
    sets: r.sets,
    frequency: r.days.size,
    rpe: avg(r.rpe),
    rir: avg(r.rir),
  }));
}
export function weeklyReport(
  data: {
    runs: RunLog[];
    sleeps: SleepLog[];
    sessions: WorkoutSession[];
    foods: FoodLog[];
    weights: WeightLog[];
  },
  end = todayISO(),
) {
  const runs = data.runs.filter((r) => inPeriod(r.date, end)),
    sleeps = data.sleeps.filter((s) => inPeriod(s.date, end));
  const workouts = data.sessions.filter((s) => inPeriod(localDayOf(s.date), end));
  const km = runs.reduce((s, r) => s + r.distance_km, 0),
    minutes = runs.reduce((s, r) => s + r.duration_min, 0);
  const foodDays = new Set(
    data.foods
      .filter((f) => inPeriod(f.date, end) && Object.values(f.meals).some((m) => m.length))
      .map((f) => f.date),
  ).size;
  const sleepHours = sleeps.length ? sleeps.reduce((s, r) => s + r.hours, 0) / sleeps.length : null;
  return {
    start: daysBefore(end, 6),
    end,
    workouts: workouts.length,
    runCount: runs.length,
    km,
    runMinutes: minutes,
    pace: pace(km, minutes),
    sleepDays: sleeps.length,
    sleepHours,
    foodDays,
    weight: weightComparison(data.weights, end),
  };
}
export function reportText(r: ReturnType<typeof weeklyReport>) {
  return `Projeto Garou — ${r.start} a ${r.end}\n${r.workouts} treinos de força; ${r.runCount} corridas; ${r.km.toFixed(1)} km; ritmo ${r.pace} min/km.\nSono: ${r.sleepDays} dias registrados${r.sleepHours === null ? "" : `, média ${r.sleepHours.toFixed(1)} h`}.\nAlimentação: ${r.foodDays}/7 dias registrados.\n${r.weight.current === null ? "Sem pesagens recentes." : `Peso médio: ${r.weight.current.toFixed(1)} kg, ${r.weight.currentDays} registros.`}\nRegistros ausentes não significam atividades não realizadas. Revise a consistência dos registros antes de mudar suas metas.`;
}
