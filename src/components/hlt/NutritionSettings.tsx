import { useState } from "react";
import { Card } from "./Shell";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import type { Profile, WeightLog } from "@/lib/hlt/types";
import { calculateNutrition, validateNutrition } from "@/lib/hlt/nutrition";
import { toast } from "sonner";
import { weightComparison } from "@/lib/hlt/garou";

export function NutritionSettings({
  profile,
  onSave,
  weights,
}: {
  profile: Profile;
  onSave: (p: Profile) => void;
  weights: WeightLog[];
}) {
  const [draft, setDraft] = useState<Profile>(() => ({
    ...profile,
    nutrition: profile.nutrition ?? {
      version: 2,
      adjustment_percent:
        profile.goal_type === "cut" ? -5 : profile.goal_type === "clean_bulk" ? 5 : 0,
      protein_per_kg: 2,
      fat_per_kg: 1,
      meals_per_day: 4,
    },
  }));
  const n = draft.nutrition!;
  const update = (patch: Partial<typeof n>) =>
    setDraft((p) => ({ ...p, nutrition: { ...p.nutrition!, ...patch } }));
  const m = calculateNutrition(draft);
  const error = validateNutrition(draft);
  const trend = weightComparison(weights);
  return (
    <Card className="mb-6 space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Seu plano alimentar</h2>
        <p className="text-sm text-muted-foreground">
          {profile.nutrition
            ? "Metas Garou 2.0 ativas."
            : "Suas metas anteriores estão preservadas. O novo método só será ativado ao salvar."}
        </p>
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="text-sm">
          Objetivo
          <select
            className="garou-input"
            value={draft.goal_type}
            onChange={(e) => {
              const goal = e.target.value as Profile["goal_type"];
              setDraft((p) => ({
                ...p,
                goal_type: goal,
                nutrition: {
                  ...p.nutrition!,
                  adjustment_percent: goal === "cut" ? -5 : goal === "clean_bulk" ? 5 : 0,
                },
              }));
            }}
          >
            <option value="cut">Redução de gordura</option>
            <option value="maintain">Manutenção</option>
            <option value="clean_bulk">Ganho de massa</option>
            <option value="recomp">Recomposição</option>
          </select>
        </label>
        <label className="text-sm">
          Sexo usado na estimativa
          <select
            className="garou-input"
            value={draft.sex ?? "male"}
            onChange={(e) => setDraft({ ...draft, sex: e.target.value as Profile["sex"] })}
          >
            <option value="male">Masculino</option>
            <option value="female">Feminino</option>
          </select>
          <span className="text-muted-foreground">
            {!profile.sex && "Perfil antigo: confirme a opção antes de salvar."}
          </span>
        </label>
        <label className="text-sm">
          Manutenção observada (kcal, opcional)
          <Input
            type="number"
            min="1"
            placeholder={`Estimativa: ${m.estimated}`}
            value={n.maintenance_kcal ?? ""}
            onChange={(e) =>
              update({
                maintenance_kcal: e.target.value === "" ? undefined : Number(e.target.value),
              })
            }
          />
        </label>
        <label className="text-sm">
          Ajuste calórico (%)
          <Input
            type="number"
            min="-20"
            max="20"
            value={n.adjustment_percent}
            onChange={(e) => update({ adjustment_percent: Number(e.target.value) })}
          />
        </label>
        <label className="text-sm">
          Proteína (g/kg)
          <Input
            type="number"
            step="0.1"
            value={n.protein_per_kg}
            onChange={(e) => update({ protein_per_kg: Number(e.target.value) })}
          />
        </label>
        <label className="text-sm">
          Gordura (g/kg)
          <Input
            type="number"
            step="0.1"
            value={n.fat_per_kg}
            onChange={(e) => update({ fat_per_kg: Number(e.target.value) })}
          />
        </label>
        <label className="text-sm">
          Refeições por dia
          <Input
            type="number"
            min="1"
            max="8"
            value={n.meals_per_day}
            onChange={(e) => update({ meals_per_day: Number(e.target.value) })}
          />
        </label>
        <label className="text-sm">
          Meta de fibras (g, opcional)
          <Input
            type="number"
            min="0"
            value={n.fiber_goal_g ?? ""}
            onChange={(e) =>
              update({ fiber_goal_g: e.target.value === "" ? undefined : Number(e.target.value) })
            }
          />
        </label>
      </div>
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : (
        <p className="rounded-lg bg-primary/10 p-3">
          Prévia: <strong>{m.kcal} kcal</strong> · P {m.protein_g} g · C {m.carbs_g} g · G {m.fat_g}{" "}
          g<br />
          <span className="text-sm">
            Distribuição flexível: cerca de {Math.round(m.protein_g / n.meals_per_day)} g de
            proteína por refeição.
          </span>
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        Compare uma a duas semanas de registros antes de ajustar a manutenção.{" "}
        {trend.current === null
          ? "Ainda não há pesagens nos últimos 7 dias."
          : `Média dos últimos 7 dias: ${trend.current.toFixed(1)} kg (${trend.currentDays} registros).`}{" "}
        {trend.previous !== null &&
          `Semana anterior: ${trend.previous.toFixed(1)} kg (${trend.previousDays} registros).`}{" "}
        Médias parciais não determinam sua manutenção.
      </p>
      <Button
        disabled={!!error}
        onClick={() => {
          onSave({ ...draft, sex: draft.sex ?? "male" });
          toast.success("Plano salvo; histórico preservado.");
        }}
      >
        Salvar plano Garou 2.0
      </Button>
    </Card>
  );
}
