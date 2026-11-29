import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Card, PageHeader } from "@/components/hlt/Shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { KEYS, useLocalStorage } from "@/lib/hlt/storage";
import { DEFAULT_EXERCISES } from "@/lib/hlt/defaults";
import { todayISO } from "@/lib/hlt/calc";
import {
  pace,
  trainingSummary,
  weeklyReport,
  reportText,
  type RunLog,
  type SleepLog,
  type ActivityPlan,
} from "@/lib/hlt/garou";
import type { Exercise, WorkoutSession, FoodLog, WeightLog } from "@/lib/hlt/types";
import { toast } from "sonner";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
export const Route = createFileRoute("/evolucao")({
  head: () => ({ meta: [{ title: "Evolução — Garou 2.0" }] }),
  component: Evolution,
});
const names = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const labels = {
  strength: "Musculação",
  calisthenics: "Calistenia",
  run: "Corrida",
  rest: "Descanso",
};
export function GarouOverview() {
  const [runs] = useLocalStorage<RunLog[]>(KEYS.runs, []);
  const [sleep] = useLocalStorage<SleepLog[]>(KEYS.sleep, []);
  const [plan] = useLocalStorage<ActivityPlan[]>(KEYS.activityPlan, []);
  const r = weeklyReport({ runs, sleeps: sleep, sessions: [], foods: [], weights: [] });
  const last = sleep.find((s) => s.date === todayISO());
  const planned = plan.filter((p) => p.day === new Date().getDay());
  return (
    <Card className="mb-6 border-primary/40">
      <div className="flex justify-between gap-4">
        <h2 className="font-semibold">Performance e recuperação</h2>
        <a href="/evolucao" className="text-primary text-sm">
          Registrar e acompanhar
        </a>
      </div>
      <div className="grid sm:grid-cols-3 gap-4 mt-4">
        <div>
          <p className="text-sm text-muted-foreground">Corrida · últimos 7 dias</p>
          <strong className="text-2xl">
            {r.runCount ? `${r.km.toFixed(1)} km` : "Sem registros"}
          </strong>
          <p className="text-sm">
            {r.runCount ? `${r.pace} min/km` : "Registre distância e tempo"}
          </p>
        </div>
        <div>
          <p className="text-sm text-muted-foreground">Sono de hoje</p>
          <strong className="text-2xl">{last ? `${last.hours} h` : "Não registrado"}</strong>
          <p className="text-sm">
            {last
              ? `Disposição ${last.readiness}/5 · fadiga ${last.fatigue}/5`
              : "Qualidade, fadiga e disposição"}
          </p>
        </div>
        <div>
          <p className="text-sm text-muted-foreground">Planejamento de hoje</p>
          <strong>
            {planned.length
              ? planned.map((p) => labels[p.activity]).join(" · ")
              : "Sem atividades planejadas"}
          </strong>
        </div>
      </div>
    </Card>
  );
}
function Evolution() {
  const [runs, setRuns, runsReady] = useLocalStorage<RunLog[]>(KEYS.runs, []);
  const [sleeps, setSleeps, sleepReady] = useLocalStorage<SleepLog[]>(KEYS.sleep, []);
  const [plan, setPlan, planReady] = useLocalStorage<ActivityPlan[]>(KEYS.activityPlan, []);
  const [sessions] = useLocalStorage<WorkoutSession[]>(KEYS.sessions, []);
  const [exercises] = useLocalStorage<Exercise[]>(KEYS.exercises, DEFAULT_EXERCISES);
  const [foods] = useLocalStorage<FoodLog[]>(KEYS.foods, []);
  const [weights] = useLocalStorage<WeightLog[]>(KEYS.weights, []);
  const [run, setRun] = useState({
    id: "",
    date: todayISO(),
    distance_km: "",
    duration_min: "",
    effort: "",
    notes: "",
  });
  const [night, setNight] = useState({
    date: todayISO(),
    hours: "",
    quality: "3",
    fatigue: "3",
    readiness: "3",
  });
  const [end, setEnd] = useState(todayISO());
  const [planDay, setPlanDay] = useState(1);
  const [activity, setActivity] = useState<ActivityPlan["activity"]>("run");
  const [minutes, setMinutes] = useState("30");
  const report = weeklyReport({ runs, sleeps, sessions, foods, weights }, end);
  const muscleRows = trainingSummary(sessions, exercises, end);
  const saveRun = (e: React.FormEvent) => {
    e.preventDefault();
    const km = Number(run.distance_km),
      min = Number(run.duration_min),
      effort = run.effort === "" ? undefined : Number(run.effort);
    if (
      !run.date ||
      run.date > todayISO() ||
      !Number.isFinite(km) ||
      !Number.isFinite(min) ||
      km <= 0 ||
      min <= 0 ||
      (effort !== undefined && (!Number.isFinite(effort) || effort < 1 || effort > 10))
    ) {
      toast.error("Confira data, distância, duração e esforço.");
      return;
    }
    const row: RunLog = {
      id: run.id || crypto.randomUUID(),
      date: run.date,
      distance_km: km,
      duration_min: min,
      effort,
      notes: run.notes.trim(),
    };
    setRuns((prev) => [...prev.filter((r) => r.id !== row.id), row]);
    setRun({ id: "", date: todayISO(), distance_km: "", duration_min: "", effort: "", notes: "" });
  };
  const saveSleep = (e: React.FormEvent) => {
    e.preventDefault();
    const row: SleepLog = {
      date: night.date,
      hours: Number(night.hours),
      quality: Number(night.quality),
      fatigue: Number(night.fatigue),
      readiness: Number(night.readiness),
    };
    if (
      !row.date ||
      row.date > todayISO() ||
      night.hours === "" ||
      !Number.isFinite(row.hours) ||
      row.hours < 0 ||
      row.hours > 24 ||
      [row.quality, row.fatigue, row.readiness].some((n) => !Number.isInteger(n) || n < 1 || n > 5)
    ) {
      toast.error("Confira os dados de sono.");
      return;
    }
    setSleeps((prev) => [...prev.filter((s) => s.date !== row.date), row]);
  };
  async function copyReport() {
    try {
      await navigator.clipboard.writeText(
        `Analise este resumo do Projeto Garou. Diferencie falta de dados de falta de atividade; proponha ajustes de rotina sem diagnóstico nem mudanças automáticas nas metas.\n\n${reportText(report)}\n\nVolume por músculo: ${JSON.stringify(muscleRows)}`,
      );
      toast.success("Resumo copiado para usar com sua IA.");
    } catch {
      toast.error("Não foi possível copiar. Use o relatório exibido abaixo.");
    }
  }
  return (
    <div className="p-4 md:p-8 max-w-6xl mx-auto space-y-6">
      <PageHeader title="Evolução" subtitle="Corrida, força e recuperação no mesmo lugar" />
      <GarouOverview />
      <div className="grid lg:grid-cols-2 gap-6">
        <Card>
          <h2 className="text-xl font-semibold mb-4">
            {run.id ? "Editar corrida" : "Registrar corrida"}
          </h2>
          <form onSubmit={saveRun} className="grid grid-cols-2 gap-3">
            <label className="text-sm">
              Data
              <Input
                type="date"
                required
                max={todayISO()}
                value={run.date}
                onChange={(e) => setRun({ ...run, date: e.target.value })}
              />
            </label>
            <label className="text-sm">
              Distância (km)
              <Input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={run.distance_km}
                onChange={(e) => setRun({ ...run, distance_km: e.target.value })}
              />
            </label>
            <label className="text-sm">
              Duração (min)
              <Input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={run.duration_min}
                onChange={(e) => setRun({ ...run, duration_min: e.target.value })}
              />
            </label>
            <label className="text-sm">
              Esforço (1–10, opcional)
              <Input
                type="number"
                min="1"
                max="10"
                value={run.effort}
                onChange={(e) => setRun({ ...run, effort: e.target.value })}
              />
            </label>
            <label className="col-span-2 text-sm">
              Observações
              <Input
                maxLength={500}
                value={run.notes}
                onChange={(e) => setRun({ ...run, notes: e.target.value })}
              />
            </label>
            <p className="col-span-2 text-sm">
              Ritmo: {pace(Number(run.distance_km), Number(run.duration_min))} min/km
            </p>
            <Button disabled={!runsReady} type="submit">
              Salvar corrida
            </Button>
            {run.id && (
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setRun({
                    id: "",
                    date: todayISO(),
                    distance_km: "",
                    duration_min: "",
                    effort: "",
                    notes: "",
                  })
                }
              >
                Cancelar edição
              </Button>
            )}
          </form>
        </Card>
        <Card>
          <h2 className="text-xl font-semibold mb-4">Sono e recuperação</h2>
          <form onSubmit={saveSleep} className="grid grid-cols-2 gap-3">
            <label className="text-sm">
              Data em que acordou
              <Input
                type="date"
                required
                max={todayISO()}
                value={night.date}
                onChange={(e) => {
                  const existing = sleeps.find((s) => s.date === e.target.value);
                  setNight(
                    existing
                      ? {
                          date: existing.date,
                          hours: String(existing.hours),
                          quality: String(existing.quality),
                          fatigue: String(existing.fatigue),
                          readiness: String(existing.readiness),
                        }
                      : { ...night, date: e.target.value, hours: "" },
                  );
                }}
              />
            </label>
            <label className="text-sm">
              Horas dormidas
              <Input
                type="number"
                required
                min="0"
                max="24"
                step="0.25"
                value={night.hours}
                onChange={(e) => setNight({ ...night, hours: e.target.value })}
              />
            </label>
            {(["quality", "fatigue", "readiness"] as const).map((k) => (
              <label key={k} className="text-sm">
                {
                  {
                    quality: "Qualidade (1 ruim, 5 ótima)",
                    fatigue: "Fadiga (1 baixa, 5 alta)",
                    readiness: "Disposição (1 baixa, 5 alta)",
                  }[k]
                }
                <Input
                  type="number"
                  min="1"
                  max="5"
                  required
                  value={night[k]}
                  onChange={(e) => setNight({ ...night, [k]: e.target.value })}
                />
              </label>
            ))}
            <p className="col-span-2 text-sm text-muted-foreground">
              {sleeps.some((s) => s.date === night.date)
                ? "Salvar atualiza o registro dessa data."
                : "Um registro por data, sem preencher dias ausentes."}
            </p>
            <Button disabled={!sleepReady} type="submit">
              Salvar sono
            </Button>
          </form>
        </Card>
      </div>
      <Card>
        <h2 className="text-xl font-semibold">Planejamento semanal</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Complemente os planos de força existentes. Não altera suas séries ou cronograma de
          musculação.
        </p>
        <div className="grid sm:grid-cols-3 gap-3 my-4">
          <label className="text-sm">
            Dia
            <select
              className="garou-input"
              value={planDay}
              onChange={(e) => setPlanDay(Number(e.target.value))}
            >
              {names.map((n, i) => (
                <option value={i} key={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Atividade
            <select
              className="garou-input"
              value={activity}
              onChange={(e) => setActivity(e.target.value as ActivityPlan["activity"])}
            >
              {Object.entries(labels).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Minutos planejados
            <Input
              type="number"
              min="0"
              max="1440"
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
            />
          </label>
        </div>
        <Button
          disabled={!planReady}
          onClick={() => {
            const n = Number(minutes);
            if (!Number.isFinite(n) || n < 0 || n > 1440 || (activity !== "rest" && n === 0)) {
              toast.error("Duração inválida");
              return;
            }
            setPlan((prev) => [
              ...prev.filter((p) => !(p.day === planDay && p.activity === activity)),
              { day: planDay, activity, minutes: activity === "rest" ? 0 : n },
            ]);
          }}
        >
          Adicionar ao planejamento
        </Button>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
          {names.map((name, i) => (
            <div key={name} className="rounded-lg border p-3">
              <h3 className="font-semibold">{name}</h3>
              {plan
                .filter((p) => p.day === i)
                .map((p) => (
                  <div key={p.activity} className="text-sm mt-2">
                    {labels[p.activity]} · {p.minutes} min{" "}
                    <button
                      className="text-primary underline"
                      onClick={() =>
                        setPlan((prev) =>
                          prev.filter((x) => !(x.day === i && x.activity === p.activity)),
                        )
                      }
                      aria-label={`Remover ${labels[p.activity]} de ${name}`}
                    >
                      Remover
                    </button>
                  </div>
                ))}
              {!plan.some((p) => p.day === i) && (
                <p className="text-sm text-muted-foreground">Sem planejamento</p>
              )}
            </div>
          ))}
        </div>
      </Card>
      <div className="grid lg:grid-cols-2 gap-6">
        <Card>
          <h2 className="text-xl font-semibold mb-4">Histórico de corrida</h2>
          {runs.length > 0 && (
            <div className="h-48" aria-label="Distância das corridas">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={[...runs].sort((a, b) => a.date.localeCompare(b.date))}>
                  <XAxis dataKey="date" />
                  <YAxis unit="km" />
                  <Tooltip />
                  <Line dataKey="distance_km" name="Distância (km)" stroke="var(--color-primary)" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="max-h-72 overflow-auto">
            {[...runs]
              .sort((a, b) => b.date.localeCompare(a.date))
              .map((r) => (
                <div key={r.id} className="border-b py-3 text-sm">
                  <strong>
                    {r.date} · {r.distance_km} km
                  </strong>
                  <p>
                    {r.duration_min} min · {pace(r.distance_km, r.duration_min)} min/km
                    {r.effort ? ` · esforço ${r.effort}/10` : ""}
                  </p>
                  <p>{r.notes}</p>
                  <button
                    className="text-primary underline"
                    onClick={() =>
                      setRun({
                        id: r.id,
                        date: r.date,
                        distance_km: String(r.distance_km),
                        duration_min: String(r.duration_min),
                        effort: r.effort ? String(r.effort) : "",
                        notes: r.notes ?? "",
                      })
                    }
                  >
                    Editar
                  </button>
                </div>
              ))}
            {!runs.length && <p className="text-muted-foreground">Nenhuma corrida registrada.</p>}
          </div>
        </Card>
        <Card>
          <h2 className="text-xl font-semibold mb-4">Histórico de sono</h2>
          <div className="max-h-96 overflow-auto">
            {[...sleeps]
              .sort((a, b) => b.date.localeCompare(a.date))
              .map((s) => (
                <div key={s.date} className="border-b py-3 text-sm">
                  <strong>
                    {s.date} · {s.hours} h
                  </strong>
                  <p>
                    Qualidade {s.quality}/5 · fadiga {s.fatigue}/5 · disposição {s.readiness}/5
                  </p>
                  <button
                    className="text-primary underline"
                    onClick={() =>
                      setNight({
                        date: s.date,
                        hours: String(s.hours),
                        quality: String(s.quality),
                        fatigue: String(s.fatigue),
                        readiness: String(s.readiness),
                      })
                    }
                  >
                    Editar
                  </button>
                </div>
              ))}
            {!sleeps.length && <p className="text-muted-foreground">Nenhum registro de sono.</p>}
          </div>
        </Card>
      </div>
      <Card>
        <div className="flex flex-wrap justify-between gap-3">
          <h2 className="text-xl font-semibold">Últimos 7 dias</h2>
          <label className="text-sm">
            Até
            <Input
              type="date"
              max={todayISO()}
              value={end}
              onChange={(e) => e.target.value && setEnd(e.target.value)}
            />
          </label>
        </div>
        <p className="whitespace-pre-line mt-4">{reportText(report)}</p>
        <div className="overflow-x-auto mt-4">
          <table className="w-full text-sm text-left">
            <thead>
              <tr>
                <th>Músculo principal</th>
                <th>Séries</th>
                <th>Dias</th>
                <th>RPE médio</th>
                <th>RIR médio</th>
              </tr>
            </thead>
            <tbody>
              {muscleRows.map((m) => (
                <tr key={m.muscle} className="border-t">
                  <td className="py-3">{m.muscle}</td>
                  <td>{m.sets}</td>
                  <td>{m.frequency}</td>
                  <td>{m.rpe?.toFixed(1) ?? "—"}</td>
                  <td>{m.rir?.toFixed(1) ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!muscleRows.length && (
          <p className="text-sm mt-3">Nenhuma série registrada neste período.</p>
        )}
        <p className="text-sm text-muted-foreground my-3">
          Séries diretas por músculo principal. Séries antigas sem identificação usam o cadastro
          atual ou o grupo original; não estimamos músculos secundários.
        </p>
        <h3 className="font-semibold">Análise com sua IA</h3>
        <p className="text-sm my-2">
          O relatório acima é calculado localmente. Copie o resumo para pedir uma análise à sua IA,
          ou utilize a ferramenta MCP analyze_progress. Nenhum dado é enviado automaticamente.
        </p>
        <Button onClick={copyReport}>Copiar resumo para análise</Button>
      </Card>
    </div>
  );
}
