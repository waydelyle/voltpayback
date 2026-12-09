"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  BatteryCharging,
  Check,
  Layers,
  Plus,
  RotateCcw,
  Share2,
  Trash2,
  Zap,
} from "lucide-react";
import { BatteryRuntimeCurveChart } from "@/components/charts/BatteryRuntimeCurveChart";
import { rangeStyle } from "@/components/ui/range";
import {
  BATTERY_CHEMISTRIES,
  BATTERY_CHEMISTRY_LIST,
  buildDefaultBatteryRuntimeInput,
  calculateBatteryRuntime,
  computeBankConfiguration,
  DEVICE_LOAD_PRESETS,
  parseBatteryRuntimeParams,
  SCENARIO_BUNDLES,
  serializeBatteryRuntimeParams,
  STANDARD_SYSTEM_VOLTAGES,
  type ActiveLoadDevice,
  type BatteryChemistryId,
  type BatteryRuntimeInput,
  type CapacityInputUnit,
  type DcInputUnit,
  type LoadMode,
} from "@/lib/energy/battery-runtime";

const PRESET_BY_ID = new Map(DEVICE_LOAD_PRESETS.map((p) => [p.id, p]));
const DEFAULT_BANK_CONFIG = {
  enabled: false,
  unitVoltage: 12,
  unitAh: 100,
  seriesCount: 1,
  parallelCount: 1,
};
const EMPTY_DEVICES: ActiveLoadDevice[] = [];

export function BatteryRuntimeCalculator() {
  const [state, setState] = useState<BatteryRuntimeInput>(() => buildDefaultBatteryRuntimeInput());
  const [customVoltageMode, setCustomVoltageMode] = useState(false);
  const [customVoltageDraft, setCustomVoltageDraft] = useState("12");
  const [copied, setCopied] = useState(false);
  const [customCounter, setCustomCounter] = useState(1);

  useEffect(() => {
    const syncFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      if (params.size === 0) return;
      const parsed = parseBatteryRuntimeParams(params);
      setState(parsed);
      setCustomVoltageDraft(String(parsed.systemVoltage));
      setCustomVoltageMode(
        !STANDARD_SYSTEM_VOLTAGES.includes(parsed.systemVoltage as (typeof STANDARD_SYSTEM_VOLTAGES)[number]),
      );
      const maxCustomIdx = (parsed.activeDevices ?? []).reduce((max, dev) => {
        const match = /^custom-(\d+)$/i.exec(dev.id);
        return match ? Math.max(max, Number(match[1])) : max;
      }, 0);
      if (maxCustomIdx > 0) {
        setCustomCounter(maxCustomIdx + 1);
      }
    };
    const timer = window.setTimeout(syncFromUrl, 0);
    window.addEventListener("popstate", syncFromUrl);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("popstate", syncFromUrl);
    };
  }, []);

  const result = useMemo(() => calculateBatteryRuntime(state), [state]);
  const activeSpec = BATTERY_CHEMISTRIES[state.chemistry];
  const currentDod = state.dodPct ?? activeSpec.defaultDodPct;
  const currentPeukert = state.peukertExponent ?? activeSpec.peukertExponent;
  const isChemistryCustomized =
    Math.abs(currentDod - activeSpec.defaultDodPct) > 0.05 ||
    Math.abs(currentPeukert - activeSpec.peukertExponent) > 0.005;

  const bankConfig = state.bankConfig ?? DEFAULT_BANK_CONFIG;
  const bankPreview = useMemo(() => computeBankConfiguration(bankConfig), [bankConfig]);
  const activeDevices = state.activeDevices ?? EMPTY_DEVICES;
  const activeDeviceIds = useMemo(() => new Set(activeDevices.map((d) => d.id)), [activeDevices]);

  function selectChemistry(id: BatteryChemistryId) {
    const spec = BATTERY_CHEMISTRIES[id];
    setState((prev) => ({
      ...prev,
      chemistry: id,
      dodPct: spec.defaultDodPct,
      peukertExponent: spec.peukertExponent,
    }));
  }

  function selectVoltage(v: number) {
    setCustomVoltageMode(false);
    setCustomVoltageDraft(String(v));
    setState((prev) => ({
      ...prev,
      systemVoltage: v,
      capacityWh: prev.capacityUnit === "ah" ? Math.round(prev.capacityAh * v) : prev.capacityWh,
      capacityAh: prev.capacityUnit === "wh" ? Math.round((prev.capacityWh / v) * 10) / 10 : prev.capacityAh,
    }));
  }

  function handleCustomVoltageInput(raw: string) {
    setCustomVoltageDraft(raw);
    const trimmed = raw.trim();
    if (!trimmed) return;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    setState((prev) => ({
      ...prev,
      systemVoltage: parsed,
      capacityWh: prev.capacityUnit === "ah" ? Math.round(prev.capacityAh * parsed) : prev.capacityWh,
      capacityAh: prev.capacityUnit === "wh" ? Math.round((prev.capacityWh / parsed) * 10) / 10 : prev.capacityAh,
    }));
  }

  function handleCustomVoltageBlur() {
    const trimmed = customVoltageDraft.trim();
    const parsed = trimmed ? Number(trimmed) : Number.NaN;
    const clamped = Number.isFinite(parsed) && parsed > 0 ? Math.min(120, Math.max(3, parsed)) : result.effectiveVoltage;
    setCustomVoltageDraft(String(clamped));
    setState((prev) => ({
      ...prev,
      systemVoltage: clamped,
      capacityWh: prev.capacityUnit === "ah" ? Math.round(prev.capacityAh * clamped) : prev.capacityWh,
      capacityAh: prev.capacityUnit === "wh" ? Math.round((prev.capacityWh / clamped) * 10) / 10 : prev.capacityAh,
    }));
  }

  function switchCapacityUnit(unit: CapacityInputUnit) {
    setState((prev) => {
      if (prev.capacityUnit === unit) return prev;
      if (unit === "wh") {
        return {
          ...prev,
          capacityUnit: "wh",
          capacityWh: Math.round(prev.capacityAh * prev.systemVoltage),
        };
      }
      return {
        ...prev,
        capacityUnit: "ah",
        capacityAh: Math.round((prev.capacityWh / prev.systemVoltage) * 10) / 10,
      };
    });
  }

  function toggleBankHelper(enabled: boolean) {
    setState((prev) => ({
      ...prev,
      bankConfig: {
        ...(prev.bankConfig ?? {
          enabled: false,
          unitVoltage: prev.systemVoltage,
          unitAh: prev.capacityAh,
          seriesCount: 1,
          parallelCount: 1,
        }),
        enabled,
      },
    }));
  }

  function updateBankConfig(patch: Partial<NonNullable<BatteryRuntimeInput["bankConfig"]>>) {
    setState((prev) => ({
      ...prev,
      bankConfig: {
        ...(prev.bankConfig ?? {
          enabled: true,
          unitVoltage: 12,
          unitAh: 100,
          seriesCount: 1,
          parallelCount: 1,
        }),
        ...patch,
      },
    }));
  }

  function switchLoadMode(mode: LoadMode) {
    setState((prev) => ({ ...prev, loadMode: mode }));
  }

  function switchDcUnit(unit: DcInputUnit) {
    setState((prev) => {
      if (prev.dcInputUnit === unit) return prev;
      const v = result.effectiveVoltage;
      if (unit === "amps") {
        return {
          ...prev,
          dcInputUnit: "amps",
          dcLoadAmps: Math.round((prev.dcLoadWatts / v) * 10) / 10,
        };
      }
      return {
        ...prev,
        dcInputUnit: "watts",
        dcLoadWatts: Math.round(prev.dcLoadAmps * v),
      };
    });
  }

  function togglePresetDevice(presetId: string) {
    const preset = PRESET_BY_ID.get(presetId);
    if (!preset) return;
    setState((prev) => {
      const list = prev.activeDevices ?? [];
      const exists = list.some((d) => d.id === presetId);
      const nextList = exists
        ? list.filter((d) => d.id !== presetId)
        : [
            ...list,
            {
              id: preset.id,
              label: preset.label,
              watts: preset.watts,
              qty: 1,
              powerType: preset.powerType,
              dutyCyclePct: preset.dutyCyclePct,
            },
          ];
      return { ...prev, activeDevices: nextList };
    });
  }

  function applyScenarioBundle(deviceIds: string[]) {
    const nextDevices: ActiveLoadDevice[] = [];
    for (const id of deviceIds) {
      const preset = PRESET_BY_ID.get(id);
      if (!preset) continue;
      nextDevices.push({
        id: preset.id,
        label: preset.label,
        watts: preset.watts,
        qty: 1,
        powerType: preset.powerType,
        dutyCyclePct: preset.dutyCyclePct,
      });
    }
    setState((prev) => ({ ...prev, activeDevices: nextDevices }));
  }

  function addCustomDevice() {
    const nextNum = customCounter;
    setCustomCounter((n) => n + 1);
    setState((prev) => ({
      ...prev,
      activeDevices: [
        ...(prev.activeDevices ?? []),
        {
          id: `custom-${nextNum}`,
          label: `Custom Load ${nextNum}`,
          watts: 60,
          qty: 1,
          powerType: prev.loadMode === "ac-inverter" ? "ac" : "dc",
          dutyCyclePct: 100,
        },
      ],
    }));
  }

  function updateDevice(id: string, patch: Partial<ActiveLoadDevice>) {
    setState((prev) => ({
      ...prev,
      activeDevices: (prev.activeDevices ?? []).map((d) => (d.id === id ? { ...d, ...patch } : d)),
    }));
  }

  function removeDevice(id: string) {
    setState((prev) => ({
      ...prev,
      activeDevices: (prev.activeDevices ?? []).filter((d) => d.id !== id),
    }));
  }

  function clearAllDevices() {
    setState((prev) => ({ ...prev, activeDevices: [] }));
  }

  function resetAll() {
    const defaults = buildDefaultBatteryRuntimeInput();
    setState(defaults);
    setCustomVoltageDraft(String(defaults.systemVoltage));
    setCustomVoltageMode(false);
    setCustomCounter(1);
    window.history.replaceState(null, "", "/battery-runtime-calculator");
  }

  async function handleCopyShareUrl() {
    const params = serializeBatteryRuntimeParams(state);
    const pathWithQuery = `/battery-runtime-calculator?${params.toString()}`;
    const url = `${window.location.origin}${pathWithQuery}`;
    window.history.replaceState(null, "", pathWithQuery);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      setCopied(false);
    }
  }

  const showInverterControls =
    state.loadMode === "ac-inverter" || activeDevices.some((d) => d.powerType === "ac");

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left Column — Battery & Load Configuration */}
      <div className="min-w-0 space-y-5 vp-card p-5 sm:p-6 lg:col-span-5 lg:self-start">
        {/* 1. Battery Chemistry */}
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="vp-label">1. Battery Chemistry Preset</span>
            {isChemistryCustomized && (
              <button
                type="button"
                onClick={() => selectChemistry(state.chemistry)}
                className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[#b45309] underline-offset-4 hover:underline"
              >
                <RotateCcw className="h-3 w-3" />
                Reset preset
              </button>
            )}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {BATTERY_CHEMISTRY_LIST.map((chem) => {
              const active = state.chemistry === chem.id;
              return (
                <button
                  key={chem.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => selectChemistry(chem.id)}
                  className={`vp-choice rounded-lg border px-3 py-2 text-left ${
                    active
                      ? "border-[#14181f] bg-[#14181f] text-white"
                      : "border-[#dfd9cc] bg-[#f7f5f0] text-[#3e4652] hover:border-[#b9b2a2]"
                  }`}
                >
                  <div className="text-xs font-semibold leading-tight">{chem.shortName}</div>
                  <div
                    className={`mt-0.5 font-mono text-[10.5px] tabular-nums ${
                      active ? "text-[#f59e0b]" : "text-[#646e7d]"
                    }`}
                  >
                    {chem.recommendedDodRange} DoD · k={chem.peukertExponent.toFixed(2)}
                  </div>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11.5px] leading-relaxed text-[#646e7d]">
            {activeSpec.nominalCellNote}. Typical life: {activeSpec.cycleLifeNote}.
          </p>

          {/* DoD & Peukert fine-tuning */}
          <div className="mt-3 grid grid-cols-2 gap-3 rounded-lg border border-[#efece4] bg-[#f7f5f0]/80 p-3">
            <div>
              <div className="flex items-baseline justify-between gap-1">
                <label htmlFor="rt-dod" className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#47505e]">
                  Depth of Discharge
                </label>
                <span className="font-mono-num text-xs font-bold text-[#14181f]">{currentDod}%</span>
              </div>
              <input
                id="rt-dod"
                type="range"
                min={20}
                max={100}
                step={5}
                value={currentDod}
                onChange={(e) => setState((p) => ({ ...p, dodPct: Number(e.target.value) }))}
                style={rangeStyle(currentDod, 20, 100, "#0f766e")}
              />
            </div>
            <div>
              <div className="flex items-baseline justify-between gap-1">
                <label htmlFor="rt-peukert" className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#47505e]">
                  Peukert Exp. (k)
                </label>
                <span className="font-mono-num text-xs font-bold text-[#14181f]">
                  {currentPeukert.toFixed(2)}
                </span>
              </div>
              <input
                id="rt-peukert"
                type="range"
                min={1.0}
                max={1.3}
                step={0.01}
                value={currentPeukert}
                onChange={(e) =>
                  setState((p) => ({ ...p, peukertExponent: Number(e.target.value) }))
                }
                style={rangeStyle(currentPeukert, 1.0, 1.3, "#d97706")}
              />
            </div>
          </div>
        </div>

        {/* 2. System Voltage & Capacity (or Series/Parallel Bank Helper) */}
        <div className="border-t border-[#efece4] pt-4">
          <div className="flex items-center justify-between gap-2">
            <span className="vp-label">2. Voltage &amp; Bank Capacity</span>
            <button
              type="button"
              aria-pressed={bankConfig.enabled}
              onClick={() => toggleBankHelper(!bankConfig.enabled)}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md border px-2.5 font-mono text-[11px] font-semibold transition-colors ${
                bankConfig.enabled
                  ? "border-[#0f766e] bg-[#0f766e] text-white"
                  : "border-[#dfd9cc] bg-[#f7f5f0] text-[#3e4652] hover:border-[#b9b2a2]"
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              {bankConfig.enabled ? "S×P Bank Active" : "Series / Parallel"}
            </button>
          </div>

          {bankConfig.enabled ? (
            <div className="mt-2.5 space-y-3 rounded-lg border border-[#0f766e]/35 bg-[#f0fdfa]/60 p-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="bk-uv" className="vp-label">
                    Per-Battery Voltage (V)
                  </label>
                  <input
                    id="bk-uv"
                    type="number"
                    min={3}
                    max={60}
                    step={0.1}
                    value={bankConfig.unitVoltage}
                    onChange={(e) => updateBankConfig({ unitVoltage: Number(e.target.value) })}
                    className="mt-1 vp-field px-3 font-mono-num text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="bk-uah" className="vp-label">
                    Per-Battery Capacity (Ah)
                  </label>
                  <input
                    id="bk-uah"
                    type="number"
                    min={1}
                    max={2000}
                    step={5}
                    value={bankConfig.unitAh}
                    onChange={(e) => updateBankConfig({ unitAh: Number(e.target.value) })}
                    className="mt-1 vp-field px-3 font-mono-num text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="bk-series" className="vp-label">
                    In Series (S → Voltage)
                  </label>
                  <input
                    id="bk-series"
                    type="number"
                    min={1}
                    max={8}
                    step={1}
                    value={bankConfig.seriesCount}
                    onChange={(e) => updateBankConfig({ seriesCount: Number(e.target.value) })}
                    className="mt-1 vp-field px-3 font-mono-num text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="bk-parallel" className="vp-label">
                    In Parallel (P → Ah)
                  </label>
                  <input
                    id="bk-parallel"
                    type="number"
                    min={1}
                    max={16}
                    step={1}
                    value={bankConfig.parallelCount}
                    onChange={(e) => updateBankConfig({ parallelCount: Number(e.target.value) })}
                    className="mt-1 vp-field px-3 font-mono-num text-sm"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#0f766e]/20 pt-2.5 font-mono text-[11.5px] text-[#14181f]">
                <span>
                  <strong>
                    {bankPreview.seriesCount}S × {bankPreview.parallelCount}P
                  </strong>{" "}
                  ({bankPreview.totalBatteries}{" "}
                  {bankPreview.totalBatteries === 1 ? "battery" : "batteries"})
                </span>
                <span className="font-semibold text-[#0f766e]">
                  {bankPreview.bankVoltage}V · {bankPreview.bankAh}Ah ·{" "}
                  {bankPreview.bankWh.toLocaleString("en-US")} Wh
                </span>
              </div>
            </div>
          ) : (
            <div className="mt-2.5 space-y-3">
              <div>
                <span className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#646e7d]">
                  System Bus Voltage
                </span>
                <div className="mt-1.5 grid grid-cols-5 gap-1.5">
                  {STANDARD_SYSTEM_VOLTAGES.map((v) => {
                    const active = !customVoltageMode && state.systemVoltage === v;
                    return (
                      <button
                        key={v}
                        type="button"
                        aria-pressed={active}
                        onClick={() => selectVoltage(v)}
                        className={`vp-choice rounded-lg border px-1 font-mono text-xs font-semibold ${
                          active
                            ? "border-[#14181f] bg-[#14181f] text-white"
                            : "border-[#dfd9cc] bg-[#f7f5f0] text-[#3e4652] hover:border-[#b9b2a2]"
                        }`}
                      >
                        {v}V
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    aria-pressed={customVoltageMode}
                    onClick={() => {
                      setCustomVoltageDraft(String(state.systemVoltage));
                      setCustomVoltageMode(true);
                    }}
                    className={`vp-choice rounded-lg border px-1 font-mono text-[11px] font-semibold ${
                      customVoltageMode
                        ? "border-[#14181f] bg-[#14181f] text-white"
                        : "border-[#dfd9cc] bg-[#f7f5f0] text-[#3e4652] hover:border-[#b9b2a2]"
                    }`}
                  >
                    Custom
                  </button>
                </div>

                {customVoltageMode && (
                  <div className="mt-2">
                    <label htmlFor="rt-custom-v" className="vp-label">
                      Custom Nominal Voltage (e.g. 12.8V, 25.6V, 51.2V)
                    </label>
                    <input
                      id="rt-custom-v"
                      type="number"
                      min={3}
                      max={120}
                      step={0.1}
                      value={customVoltageDraft}
                      onChange={(e) => handleCustomVoltageInput(e.target.value)}
                      onBlur={handleCustomVoltageBlur}
                      className="mt-1 vp-field px-3 font-mono-num text-sm"
                    />
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="rt-capacity" className="vp-label">
                    Battery Capacity ({state.capacityUnit === "ah" ? "Amp-Hours" : "Watt-Hours"})
                  </label>
                  <div className="vp-seg" role="group" aria-label="Capacity input unit">
                    <button
                      type="button"
                      aria-pressed={state.capacityUnit === "ah"}
                      onClick={() => switchCapacityUnit("ah")}
                    >
                      Ah
                    </button>
                    <button
                      type="button"
                      aria-pressed={state.capacityUnit === "wh"}
                      onClick={() => switchCapacityUnit("wh")}
                    >
                      Wh
                    </button>
                  </div>
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    id="rt-capacity"
                    type="number"
                    min={state.capacityUnit === "ah" ? 1 : 10}
                    max={state.capacityUnit === "ah" ? 10000 : 200000}
                    step={state.capacityUnit === "ah" ? 10 : 100}
                    value={state.capacityUnit === "ah" ? state.capacityAh : state.capacityWh}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (state.capacityUnit === "ah") {
                        setState((p) => ({
                          ...p,
                          capacityAh: val,
                          capacityWh: Math.round(val * p.systemVoltage),
                        }));
                      } else {
                        setState((p) => ({
                          ...p,
                          capacityWh: val,
                          capacityAh: Math.round((val / p.systemVoltage) * 10) / 10,
                        }));
                      }
                    }}
                    className="vp-field px-3 font-mono-num text-sm font-semibold"
                  />
                  <span className="shrink-0 font-mono-num text-xs text-[#646e7d]">
                    {state.capacityUnit === "ah"
                      ? `= ${result.nominalWh.toLocaleString("en-US")} Wh`
                      : `= ${result.nominalAh.toFixed(1)} Ah`}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 3. Load Mode & Inverter Losses */}
        <div className="border-t border-[#efece4] pt-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="vp-label">3. Load Mode &amp; Inverter</span>
            {result.usesMultiDevice && (
              <span className="rounded bg-[#fffbeb] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#b45309] border border-[#fde68a]">
                Multi-Device Active
              </span>
            )}
          </div>

          {result.usesMultiDevice ? (
            <div className="rounded-lg border border-[#fde68a] bg-[#fffbeb] p-3 text-xs leading-relaxed text-[#78350f]">
              Runtime is currently driven by <strong>{activeDevices.length} active device{activeDevices.length === 1 ? "" : "s"}</strong>{" "}
              in the Multi-Device Load Builder.{" "}
              <button
                type="button"
                onClick={clearAllDevices}
                className="font-semibold text-[#b45309] underline underline-offset-2 hover:text-[#92400e]"
              >
                Clear devices to use single-load mode
              </button>
              .
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-pressed={state.loadMode === "dc"}
                  onClick={() => switchLoadMode("dc")}
                  className={`vp-choice rounded-lg border px-2.5 text-xs font-semibold ${
                    state.loadMode === "dc"
                      ? "border-[#14181f] bg-[#14181f] text-white"
                      : "border-[#dfd9cc] bg-[#f7f5f0] text-[#3e4652] hover:border-[#b9b2a2]"
                  }`}
                >
                  Direct DC (A / W)
                </button>
                <button
                  type="button"
                  aria-pressed={state.loadMode === "ac-inverter"}
                  onClick={() => switchLoadMode("ac-inverter")}
                  className={`vp-choice rounded-lg border px-2.5 text-xs font-semibold ${
                    state.loadMode === "ac-inverter"
                      ? "border-[#14181f] bg-[#14181f] text-white"
                      : "border-[#dfd9cc] bg-[#f7f5f0] text-[#3e4652] hover:border-[#b9b2a2]"
                  }`}
                >
                  AC Inverter Load
                </button>
              </div>

              {state.loadMode === "dc" ? (
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="rt-dc-load" className="vp-label">
                      Direct DC Load ({state.dcInputUnit === "watts" ? "Watts" : "Amps"})
                    </label>
                    <div className="vp-seg" role="group" aria-label="Direct DC load unit">
                      <button
                        type="button"
                        aria-pressed={state.dcInputUnit === "watts"}
                        onClick={() => switchDcUnit("watts")}
                      >
                        Watts
                      </button>
                      <button
                        type="button"
                        aria-pressed={state.dcInputUnit === "amps"}
                        onClick={() => switchDcUnit("amps")}
                      >
                        Amps
                      </button>
                    </div>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <input
                      id="rt-dc-load"
                      type="number"
                      min={0}
                      max={state.dcInputUnit === "watts" ? 20000 : 1000}
                      step={state.dcInputUnit === "watts" ? 5 : 0.5}
                      value={state.dcInputUnit === "watts" ? state.dcLoadWatts : state.dcLoadAmps}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (state.dcInputUnit === "watts") {
                          setState((p) => ({
                            ...p,
                            dcLoadWatts: val,
                            dcLoadAmps: Math.round((val / result.effectiveVoltage) * 10) / 10,
                          }));
                        } else {
                          setState((p) => ({
                            ...p,
                            dcLoadAmps: val,
                            dcLoadWatts: Math.round(val * result.effectiveVoltage),
                          }));
                        }
                      }}
                      className="vp-field px-3 font-mono-num text-sm font-semibold"
                    />
                    <span className="shrink-0 font-mono-num text-xs text-[#646e7d]">
                      {state.dcInputUnit === "watts"
                        ? `= ${result.totalBatteryDcAmps.toFixed(1)} A`
                        : `= ${result.totalBatteryDcWatts.toFixed(0)} W`}
                    </span>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <label htmlFor="rt-ac-load" className="vp-label">
                      AC Appliance Load (Watts)
                    </label>
                    <span className="font-mono-num text-xs text-[#646e7d]">
                      DC draw: {result.totalBatteryDcWatts.toFixed(0)}W ({result.totalBatteryDcAmps.toFixed(1)}A)
                    </span>
                  </div>
                  <input
                    id="rt-ac-load"
                    type="number"
                    min={0}
                    max={20000}
                    step={10}
                    value={state.acLoadWatts}
                    onChange={(e) => setState((p) => ({ ...p, acLoadWatts: Number(e.target.value) }))}
                    className="mt-1.5 vp-field px-3 font-mono-num text-sm font-semibold"
                  />
                  <input
                    aria-label="AC load watts slider"
                    type="range"
                    min={0}
                    max={2000}
                    step={10}
                    value={Math.min(2000, state.acLoadWatts)}
                    onChange={(e) => setState((p) => ({ ...p, acLoadWatts: Number(e.target.value) }))}
                    style={rangeStyle(Math.min(2000, state.acLoadWatts), 0, 2000, "#d97706")}
                  />
                </div>
              )}
            </>
          )}

          {showInverterControls && (
            <div className="grid grid-cols-1 gap-3 rounded-lg border border-[#efece4] bg-[#f7f5f0]/80 p-3 sm:grid-cols-2">
              <div>
                <div className="flex items-baseline justify-between gap-1">
                  <label
                    htmlFor="rt-inv-eff"
                    className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#47505e]"
                  >
                    Inverter Efficiency
                  </label>
                  <span className="font-mono-num text-xs font-bold text-[#14181f]">
                    {state.inverterEfficiencyPct}%
                  </span>
                </div>
                <input
                  id="rt-inv-eff"
                  type="range"
                  min={85}
                  max={95}
                  step={1}
                  value={state.inverterEfficiencyPct}
                  onChange={(e) =>
                    setState((p) => ({ ...p, inverterEfficiencyPct: Number(e.target.value) }))
                  }
                  style={rangeStyle(state.inverterEfficiencyPct, 85, 95, "#0f766e")}
                />
              </div>
              <div>
                <label
                  htmlFor="rt-inv-idle"
                  className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#47505e]"
                >
                  Idle Standby Draw (W)
                </label>
                <input
                  id="rt-inv-idle"
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={state.inverterIdleWatts}
                  onChange={(e) =>
                    setState((p) => ({ ...p, inverterIdleWatts: Number(e.target.value) }))
                  }
                  className="mt-1 vp-field px-3 font-mono-num text-sm"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right Column — Telemetry, KPIs, Multi-Device Builder, Curve & Chemistry Ledger */}
      <div className="min-w-0 space-y-5 lg:col-span-7">
        {/* Dark Telemetry Action Bar */}
        <div className="no-print flex flex-col gap-3 rounded-[10px] bg-[#14181f] p-3 pl-4 text-white shadow-[0_10px_24px_-16px_rgba(20,24,31,0.7)] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <span aria-hidden="true" className="relative flex h-2 w-2 shrink-0">
              <span className="absolute inline-flex h-full w-full rounded-full bg-[#10b981] opacity-60 motion-safe:animate-ping" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[#10b981]" />
            </span>
            <div className="min-w-0 leading-tight">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate font-display text-[15px] font-bold tracking-[-0.01em]">
                  {result.effectiveVoltage}V · {result.nominalAh}Ah {result.chemistry.shortName}
                </span>
                <span className="shrink-0 rounded-[3px] border border-[#0f766e] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[#5eead4]">
                  {result.nominalWh.toLocaleString("en-US")} Wh Nominal
                </span>
              </div>
              <div className="mt-1 font-mono-num text-[11px] text-[#a8b0bc]">
                {result.dodPct}% DoD · Peukert k={result.peukertExponent.toFixed(2)} ·{" "}
                {result.inverterActive
                  ? `AC Inverter (${result.inverterEfficiencyPct}% eff + ${result.inverterIdleWattsApplied}W idle)`
                  : "Direct DC"}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleCopyShareUrl}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#374151] bg-[#1f2633] px-3.5 text-xs font-semibold text-white transition-colors hover:border-[#f59e0b] sm:flex-none"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[#10b981]" />
              ) : (
                <Share2 className="h-3.5 w-3.5 text-[#f59e0b]" />
              )}
              {copied ? "Link Copied" : "Share URL"}
            </button>
            <button
              type="button"
              onClick={resetAll}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#374151] bg-[#1f2633] px-3 text-xs font-semibold text-[#d2d7df] transition-colors hover:border-[#f59e0b] hover:text-white"
              aria-label="Reset calculator to defaults"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>
        </div>

        {/* 4-Tile KPI Strip */}
        <div className="vp-kpi-grid grid-cols-2 lg:grid-cols-4">
          <div className="vp-card p-4">
            <div className="vp-kpi-label">Estimated Runtime</div>
            <div className="vp-kpi-value text-[#0f766e]">{result.runtimeFormatted}</div>
            <div className="vp-kpi-sub">
              {result.runtimeHours >= 24
                ? `${result.runtimeDays.toFixed(1)} days · linear ${result.linearRuntimeFormatted}`
                : `Linear est: ${result.linearRuntimeFormatted}`}
            </div>
          </div>
          <div className="vp-card p-4">
            <div className="vp-kpi-label">Usable Energy</div>
            <div className="vp-kpi-value text-[#14181f]">
              {Math.round(result.peukertUsableWh).toLocaleString("en-US")} Wh
            </div>
            <div className="vp-kpi-sub">
              {result.peukertUsableAh.toFixed(1)} Ah usable ({result.dodPct}% DoD)
            </div>
          </div>
          <div className="vp-card p-4">
            <div className="vp-kpi-label">Battery DC Draw</div>
            <div className="vp-kpi-value text-[#b45309]">
              {result.totalBatteryDcAmps.toFixed(1)} A
            </div>
            <div className="vp-kpi-sub">
              {result.totalBatteryDcWatts.toFixed(0)} W · {result.cRateLabel}
            </div>
          </div>
          <div className="vp-card p-4">
            <div className="vp-kpi-label">Peukert Effective</div>
            <div className="vp-kpi-value text-[#14181f]">
              {result.peukertEffectiveFullAh.toFixed(1)} Ah
            </div>
            <div className="vp-kpi-sub">
              {result.peukertCapacityLossPct > 0
                ? `−${result.peukertCapacityLossPct.toFixed(1)}% vs ${result.nominalAh}Ah C20`
                : `100% of ${result.nominalAh}Ah C20`}
            </div>
          </div>
        </div>

        {/* C-Rate Advisory when load exceeds chemistry sweet spot */}
        {result.cRateStatus !== "optimal" && (
          <div
            className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-xs leading-relaxed ${
              result.cRateStatus === "high"
                ? "border-[#fca5a5] bg-[#fef2f2] text-[#7f1d1d]"
                : "border-[#fde68a] bg-[#fffbeb] text-[#78350f]"
            }`}
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <strong>
                {result.cRateStatus === "high" ? "High discharge C-rate" : "Elevated discharge rate"} (
                {result.cRateLabel}):
              </strong>{" "}
              {result.chemistry.shortName} banks perform best at or below{" "}
              {result.chemistry.maxRecommendedCRate.toFixed(2)}C continuous. Consider adding parallel
              capacity, upgrading to a higher bus voltage (24V/48V), or switching to LiFePO4 to cut
              Peukert capacity loss and voltage sag.
            </div>
          </div>
        )}

        {/* Multi-Device Load Builder */}
        <section className="vp-card p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold tracking-[-0.01em] text-[#14181f]">
                Multi-Device Load Builder
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-[#646e7d]">
                Toggle real-world DC &amp; AC presets or load a bundle to build an itemized runtime budget.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={addCustomDevice}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] px-3 text-xs font-semibold text-[#14181f] transition-colors hover:border-[#14181f]"
              >
                <Plus className="h-3.5 w-3.5 text-[#b45309]" />
                Custom load
              </button>
              {activeDevices.length > 0 && (
                <button
                  type="button"
                  onClick={clearAllDevices}
                  className="inline-flex min-h-[38px] items-center rounded-lg border border-[#dfd9cc] bg-white px-2.5 text-xs font-medium text-[#646e7d] transition-colors hover:border-[#b91c1c] hover:text-[#b91c1c]"
                >
                  Clear ({activeDevices.length})
                </button>
              )}
            </div>
          </div>

          {/* Scenario Bundles */}
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 font-mono text-[10px] uppercase tracking-[0.08em] text-[#646e7d]">
              Bundles:
            </span>
            {SCENARIO_BUNDLES.map((bundle) => (
              <button
                key={bundle.id}
                type="button"
                onClick={() => applyScenarioBundle(bundle.deviceIds)}
                title={bundle.description}
                className="inline-flex min-h-[34px] items-center rounded-full border border-[#dfd9cc] bg-white px-3 font-mono text-[11px] font-medium text-[#3e4652] transition-colors hover:border-[#d97706] hover:bg-[#fffbeb] hover:text-[#14181f]"
              >
                {bundle.label}
              </button>
            ))}
          </div>

          {/* 7 Quick Device Preset Toggles */}
          <div className="mt-3 flex flex-wrap gap-2">
            {DEVICE_LOAD_PRESETS.map((preset) => {
              const selected = activeDeviceIds.has(preset.id);
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => togglePresetDevice(preset.id)}
                  title={preset.note}
                  className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    selected
                      ? "border-[#d97706] bg-[#fffbeb] text-[#14181f]"
                      : "border-[#dfd9cc] bg-[#f7f5f0] text-[#3e4652] hover:border-[#b9b2a2]"
                  }`}
                >
                  <span>{preset.label}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                      selected
                        ? "bg-[#14181f] text-[#f59e0b]"
                        : "bg-white text-[#646e7d] border border-[#efece4]"
                    }`}
                  >
                    {preset.watts}W {preset.powerType.toUpperCase()}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Active Device Itemized Table */}
          {activeDevices.length > 0 && (
            <div className="mt-4 space-y-2 border-t border-[#efece4] pt-4">
              {activeDevices.map((dev) => {
                const avgW = dev.watts * dev.qty * (dev.dutyCyclePct / 100);
                return (
                  <div
                    key={dev.id}
                    className="grid grid-cols-12 items-center gap-2 rounded-lg border border-[#efece4] bg-[#f7f5f0]/75 p-2.5 text-xs"
                  >
                    <div className="col-span-12 flex items-center justify-between gap-2 sm:col-span-4">
                      <input
                        type="text"
                        aria-label={`Device name for ${dev.label}`}
                        value={dev.label}
                        onChange={(e) => updateDevice(dev.id, { label: e.target.value })}
                        className="w-full min-w-0 rounded border border-transparent bg-transparent px-1 py-1 font-semibold text-[#14181f] focus:border-[#d97706] focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateDevice(dev.id, { powerType: dev.powerType === "dc" ? "ac" : "dc" })
                        }
                        aria-label={`Toggle ${dev.label} between DC and AC`}
                        className={`shrink-0 rounded px-2 py-1 font-mono text-[10.5px] font-bold uppercase ${
                          dev.powerType === "ac"
                            ? "bg-[#fef3c7] text-[#92400e] border border-[#f59e0b]/40"
                            : "bg-[#ccfbf1] text-[#0f766e] border border-[#0f766e]/30"
                        }`}
                      >
                        {dev.powerType}
                      </button>
                    </div>

                    <div className="col-span-4 sm:col-span-2">
                      <label className="block font-mono text-[9.5px] uppercase text-[#646e7d]">
                        Watts
                        <input
                          type="number"
                          min={1}
                          max={15000}
                          value={dev.watts}
                          onChange={(e) =>
                            updateDevice(dev.id, { watts: Math.max(1, Number(e.target.value) || 0) })
                          }
                          className="mt-0.5 w-full rounded border border-[#dfd9cc] bg-white px-2 py-1.5 font-mono-num text-xs text-[#14181f]"
                        />
                      </label>
                    </div>

                    <div className="col-span-3 sm:col-span-2">
                      <label className="block font-mono text-[9.5px] uppercase text-[#646e7d]">
                        Qty
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={dev.qty}
                          onChange={(e) =>
                            updateDevice(dev.id, { qty: Math.max(1, Math.round(Number(e.target.value) || 1)) })
                          }
                          className="mt-0.5 w-full rounded border border-[#dfd9cc] bg-white px-2 py-1.5 font-mono-num text-xs text-[#14181f]"
                        />
                      </label>
                    </div>

                    <div className="col-span-3 sm:col-span-2">
                      <label className="block font-mono text-[9.5px] uppercase text-[#646e7d]">
                        Duty %
                        <input
                          type="number"
                          min={5}
                          max={100}
                          step={5}
                          value={dev.dutyCyclePct}
                          onChange={(e) =>
                            updateDevice(dev.id, {
                              dutyCyclePct: Math.min(100, Math.max(1, Number(e.target.value) || 100)),
                            })
                          }
                          className="mt-0.5 w-full rounded border border-[#dfd9cc] bg-white px-2 py-1.5 font-mono-num text-xs text-[#14181f]"
                        />
                      </label>
                    </div>

                    <div className="col-span-2 flex items-center justify-end gap-1.5 pt-3.5 sm:col-span-2">
                      <span className="font-mono-num text-[11px] font-semibold text-[#14181f]">
                        {avgW.toFixed(0)}W
                      </span>
                      <button
                        type="button"
                        onClick={() => removeDevice(dev.id)}
                        aria-label={`Remove ${dev.label}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#646e7d] transition-colors hover:bg-[#fee2e2] hover:text-[#b91c1c]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}

              {/* Power Budget Summary */}
              <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-[#dfd9cc] bg-[#dfd9cc] text-xs sm:grid-cols-4">
                <div className="bg-white px-3 py-2">
                  <dt className="text-[10.5px] text-[#646e7d]">Direct DC avg</dt>
                  <dd className="font-mono-num font-bold text-[#0f766e]">
                    {result.directDcLoadWatts.toFixed(0)} W
                  </dd>
                </div>
                <div className="bg-white px-3 py-2">
                  <dt className="text-[10.5px] text-[#646e7d]">AC load avg</dt>
                  <dd className="font-mono-num font-bold text-[#14181f]">
                    {result.acLoadWatts.toFixed(0)} W
                  </dd>
                </div>
                <div className="bg-white px-3 py-2">
                  <dt className="text-[10.5px] text-[#646e7d]">Inverter loss + idle</dt>
                  <dd className="font-mono-num font-bold text-[#b45309]">
                    {(result.inverterConversionLossWatts + result.inverterIdleWattsApplied).toFixed(0)} W
                  </dd>
                </div>
                <div className="bg-white px-3 py-2">
                  <dt className="text-[10.5px] text-[#646e7d]">Peak simultaneous</dt>
                  <dd className="font-mono-num font-bold text-[#14181f]">
                    {result.peakSimultaneousDcWatts.toFixed(0)} W ({result.peakSimultaneousDcAmps.toFixed(1)}A)
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </section>

        {/* Runtime vs Load Curve Chart */}
        <BatteryRuntimeCurveChart result={result} />

        {/* Chemistry Comparison Ledger */}
        <section className="vp-card p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-display text-base font-bold tracking-[-0.01em] text-[#14181f]">
              Same Bank ({result.effectiveVoltage}V {result.nominalAh}Ah), Every Chemistry
            </h3>
            <span className="font-mono text-[11px] text-[#646e7d]">
              At {result.totalBatteryDcWatts.toFixed(0)}W ({result.totalBatteryDcAmps.toFixed(1)}A) DC draw
            </span>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="vp-table">
              <thead>
                <tr>
                  <th scope="col" className="py-2 pr-3">Chemistry</th>
                  <th scope="col" className="num py-2 pr-3">DoD</th>
                  <th scope="col" className="num py-2 pr-3">Peukert k</th>
                  <th scope="col" className="num py-2 pr-3">Peukert Loss</th>
                  <th scope="col" className="num py-2 pr-3">Usable Wh</th>
                  <th scope="col" className="num py-2">Runtime</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efece4] font-mono-num">
                {result.chemistryComparison.map((row) => {
                  const isCurrent = row.chemistry === state.chemistry;
                  return (
                    <tr key={row.chemistry} className={isCurrent ? "bg-[#fffbeb]/80" : undefined}>
                      <th scope="row" className="py-2.5 pr-3 text-left font-sans font-semibold text-[#14181f]">
                        <span className="inline-flex items-center gap-1.5">
                          {isCurrent && (
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 rounded-full bg-[#d97706]"
                            />
                          )}
                          {row.shortName}
                        </span>
                      </th>
                      <td className="num py-2.5 pr-3">{row.dodPct}%</td>
                      <td className="num py-2.5 pr-3">{row.peukertExponent.toFixed(2)}</td>
                      <td className="num py-2.5 pr-3 text-[#b45309]">
                        {row.peukertLossPct > 0 ? `−${row.peukertLossPct.toFixed(1)}%` : "0.0%"}
                      </td>
                      <td className="num py-2.5 pr-3">
                        {row.effectiveUsableWh.toLocaleString("en-US")} Wh
                      </td>
                      <td className="num py-2.5 font-bold text-[#0f766e]">{row.runtimeFormatted}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Link Callout to Whole-Home Battery Backup Studio */}
        <Link
          href="/battery-backup-calculator"
          prefetch={false}
          className="vp-card group flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
        >
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] text-[#0f766e] transition-colors group-hover:border-[#14181f] group-hover:bg-[#14181f] group-hover:text-[#5eead4]">
              <BatteryCharging className="h-5 w-5" />
            </div>
            <div>
              <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[#0f766e]">
                Whole-Home Utility Backup &amp; TOU Sizing
              </div>
              <div className="mt-1 font-display text-[15px] font-bold text-[#14181f]">
                Sizing a 13.5–40.5 kWh Home Backup Wall Instead?
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#47505e]">
                Use our Home Battery Backup Calculator for 240V AC compressor locked-rotor surge kW,
                multi-day solar recharge, and 4–9 PM Time-of-Use utility payback.
              </p>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 font-mono text-xs font-semibold text-[#14181f] group-hover:text-[#b45309]">
            Open Studio 02
            <ArrowUpRight className="h-4 w-4 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
          </span>
        </Link>

        {/* Quick DC Power Loss Note */}
        <div className="flex items-center gap-2 px-1 font-mono text-[11px] text-[#646e7d]">
          <Zap className="h-3.5 w-3.5 shrink-0 text-[#b45309]" />
          <span>
            Pure client-side Peukert C20 physics · All calculations run locally in your browser.
          </span>
        </div>
      </div>
    </div>
  );
}
