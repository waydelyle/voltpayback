"use client";

import { ArrowRight, Check, Compass, Share2, Sun } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { TiltAngleDiagram } from "@/components/charts/TiltAngleDiagram";
import { TiltMonthlyChart } from "@/components/charts/TiltMonthlyChart";
import { ProvenanceChip } from "@/components/ProvenanceChip";
import { rangeStyle } from "@/components/ui/range";
import { useWebMcpTools } from "@/hooks/useWebMcpTools";
import { FEED_METADATA, getStateBenchmark } from "@/lib/energy/benchmarks";
import {
  applySolarTiltHandoffParams,
  applyTiltCity,
  applyTiltLatitude,
  buildDefaultSolarTiltState,
  calculateSolarTilt,
  COMPASS_POINTS,
  degreesToRoofPitch,
  METERS_PER_FOOT,
  parseSolarTiltFromParams,
  PRACTICAL_MIN_TILT_DEG,
  resolveTypedLatitudeDeg,
  ROOF_PITCH_TABLE,
  serializeSolarTiltToParams,
  SOLAR_TILT_LIMITS,
  SOLAR_TILT_URL_KEYS,
  TILT_LATITUDE_MAX,
  TILT_LATITUDE_MIN,
  type SolarTiltState,
} from "@/lib/energy/solar-tilt";
import {
  findTiltCity,
  findTiltCityForState,
  formatLatitude,
  TILT_CITIES,
  TILT_CITY_REGION_LABELS,
  tiltCityLabel,
  type TiltCityRegion,
} from "@/lib/energy/solar-tilt-cities";
import {
  clearHandoffHash,
  clearTiltJobSnapshot,
  handoffHref,
  readHandoffParams,
  readVpJob,
  saveTiltJobSnapshot,
  type SavedTiltSnapshot,
} from "@/lib/job";
import { solarTiltWebMcpTools } from "@/lib/webmcp/solar-tilt-tool";

const PAGE_PATH = "/solar-panel-tilt-angle-calculator";
const CITY_REGIONS = Object.keys(TILT_CITY_REGION_LABELS) as TiltCityRegion[];
const CUSTOM_CITY = "custom";
const CUSTOM_PITCH = "custom";

type DiagramView = "fixed" | "summer" | "winter";

interface ProvenanceBanner {
  message: string;
  actionLabel: string;
  tone: "amber" | "emerald";
  onAction: () => void;
}

function deg(value: number): string {
  return `${value.toFixed(1)}°`;
}

function usd(value: number): string {
  const abs = Math.abs(value).toLocaleString("en-US");
  return value < 0 ? `−$${abs}` : `$${abs}`;
}

function signedKwh(value: number): string {
  const abs = Math.abs(value).toLocaleString("en-US");
  return value < 0 ? `−${abs}` : value > 0 ? `+${abs}` : "0";
}

function stateFromSnapshot(saved: SavedTiltSnapshot): SolarTiltState {
  return {
    cityId: findTiltCity(saved.cityId)?.id ?? null,
    latitudeDeg: saved.latitudeDeg,
    mount: saved.mount,
    roofPitchDeg: saved.roofPitchDeg,
    azimuthDeg: saved.azimuthDeg,
    systemSizeKw: saved.systemSizeKw,
    electricityRateCentsKwh: saved.electricityRateCentsKwh,
    peakSunHours: saved.peakSunHours,
    panelLengthM: saved.panelLengthM,
    lengthUnit: saved.lengthUnit,
    rowTiltDeg: saved.rowTiltDeg,
  };
}

export function SolarTiltCalculator() {
  useWebMcpTools(solarTiltWebMcpTools);
  const [state, setState] = useState<SolarTiltState>(() => buildDefaultSolarTiltState());
  const [diagramView, setDiagramView] = useState<DiagramView>("fixed");
  // Raw text of the latitude field while it has focus. React resets a controlled number input to its
  // value prop after every keystroke, which would erase a typed "-" before the digits arrive.
  const [latitudeDraft, setLatitudeDraft] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [provenance, setProvenance] = useState<ProvenanceBanner | null>(null);
  const userEditedRef = useRef(false);
  const handoffAppliedAtRef = useRef(0);

  const result = useMemo(() => calculateSolarTilt(state), [state]);

  function updateState(updater: (prev: SolarTiltState) => SolarTiltState) {
    userEditedRef.current = true;
    setState(updater);
  }

  // Hydrate fragment handoff, shareable URL query state, or vp_job_v1 profile strictly post-mount (SSR parity intact)
  useEffect(() => {
    const resetToDefaults = () => {
      clearTiltJobSnapshot();
      userEditedRef.current = false;
      setState(buildDefaultSolarTiltState());
      setProvenance(null);
    };

    const syncFromUrlOrJob = () => {
      const job = readVpJob();
      const handoff = readHandoffParams();

      if (handoff?.source === "hash") {
        const { params } = handoff;
        const base = job?.tilt
          ? stateFromSnapshot(job.tilt)
          : buildDefaultSolarTiltState(findTiltCityForState(job?.homeProfile?.stateCode)?.id);
        const next = applySolarTiltHandoffParams(base, params);
        const city = findTiltCity(next.cityId);
        setState(next);
        userEditedRef.current = true;
        saveTiltJobSnapshot(next);
        setProvenance({
          message:
            params.get("from") === "solar"
              ? `Pre-filled from Solar Payback: ${next.systemSizeKw} kW array · ${next.electricityRateCentsKwh}¢/kWh${city ? ` · ${tiltCityLabel(city)}` : ""}.`
              : "Loaded handoff parameters into the tilt model.",
          actionLabel: "Undo",
          tone: "emerald",
          onAction: () => {
            setState(base);
            saveTiltJobSnapshot(base);
            setProvenance(null);
          },
        });
        clearHandoffHash();
        handoffAppliedAtRef.current = Date.now();
        return;
      }

      // A same-page fragment navigation fires both popstate and hashchange; the second event
      // arrives after the hash is cleared and must not replace the handoff notice with a restore.
      if (Date.now() - handoffAppliedAtRef.current < 1000) return;

      if (handoff?.source === "search" && SOLAR_TILT_URL_KEYS.some((key) => handoff.params.has(key))) {
        setState(parseSolarTiltFromParams(handoff.params));
        return;
      }

      if (job?.tilt) {
        const restored = stateFromSnapshot(job.tilt);
        const city = findTiltCity(restored.cityId);
        setState(restored);
        setProvenance({
          message: `Restored your saved tilt study for ${city ? tiltCityLabel(city) : formatLatitude(restored.latitudeDeg)}.`,
          actionLabel: "Reset to defaults",
          tone: "emerald",
          onAction: resetToDefaults,
        });
        return;
      }

      if (job?.solarSummary) {
        const summary = job.solarSummary;
        const city = findTiltCityForState(summary.stateCode);
        const base = buildDefaultSolarTiltState(city?.id);
        const params = new URLSearchParams({
          kw: String(summary.recommendedSystemKw),
          rate: String(summary.utilityRateCentsKwh),
        });
        setState(applySolarTiltHandoffParams(base, params));
        setProvenance({
          message: `Using your saved ${summary.stateName} solar scenario: ${summary.recommendedSystemKw} kW · ${summary.utilityRateCentsKwh}¢/kWh.`,
          actionLabel: "Reset to defaults",
          tone: "emerald",
          onAction: resetToDefaults,
        });
        return;
      }

      const homeCity = findTiltCityForState(job?.homeProfile?.stateCode);
      if (homeCity && homeCity.stateCode !== "CA") {
        setState(buildDefaultSolarTiltState(homeCity.id));
        setProvenance({
          message: `Using ${tiltCityLabel(homeCity)} from your saved home profile.`,
          actionLabel: "Reset to defaults",
          tone: "emerald",
          onAction: resetToDefaults,
        });
      }
    };

    const timer = window.setTimeout(syncFromUrlOrJob, 0);
    window.addEventListener("popstate", syncFromUrlOrJob);
    window.addEventListener("hashchange", syncFromUrlOrJob);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("popstate", syncFromUrlOrJob);
      window.removeEventListener("hashchange", syncFromUrlOrJob);
    };
  }, []);

  // Persist user-edited inputs to vp_job_v1 (never writes SSR defaults on an untouched page load)
  useEffect(() => {
    if (!userEditedRef.current) return;
    const timer = window.setTimeout(() => {
      saveTiltJobSnapshot({ ...state, ...result.effectiveInputs });
    }, 200);
    return () => window.clearTimeout(timer);
  }, [state, result]);

  async function handleCopyShareUrl() {
    const query = serializeSolarTiltToParams(state).toString();
    const url = `${window.location.origin}${PAGE_PATH}?${query}`;
    window.history.replaceState(null, "", `${PAGE_PATH}?${query}`);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    } catch {
      setCopied(false);
    }
  }

  const city = findTiltCity(state.cityId);
  const stateBench = city?.stateCode ? getStateBenchmark(city.stateCode) : null;
  const locationName = city ? tiltCityLabel(city) : "Custom latitude";
  const isSouthern = result.hemisphere === "S";
  const isRoof = state.mount === "roof";
  const eff = result.effectiveInputs;

  const matchedPitch = ROOF_PITCH_TABLE.find((row) => Math.abs(row.angleDeg - state.roofPitchDeg) < 0.02);
  const pitchRise = degreesToRoofPitch(eff.roofPitchDeg);

  const unitFactor = state.lengthUnit === "ft" ? METERS_PER_FOOT : 1;
  const unitLabel = state.lengthUnit;
  const inUnit = (meters: number) => (meters / unitFactor).toFixed(2);

  const diagramTilt =
    diagramView === "summer"
      ? result.twoSeason.summerTiltDeg
      : diagramView === "winter"
        ? result.twoSeason.winterTiltDeg
        : result.fixed.tiltDeg;

  const tiltGap = result.array.tiltDeg - result.fixed.tiltDeg;
  const rowTiltIsAuto = state.rowTiltDeg === null;
  const activeAzimuthRow = result.azimuthTable.find((row) => row.offsetDeg === result.array.azimuthOffsetDeg);

  const solarHref = handoffHref(
    "/",
    {
      st: city?.stateCode,
      kw: result.handoff.systemSizeKw,
      yf: result.handoff.yieldFactorPct,
    },
    "tilt",
  );

  return (
    <div>
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Controls Column */}
        <div className="min-w-0 space-y-6 vp-card p-5 sm:p-6 lg:col-span-5 lg:self-start">
          {provenance && (
            <ProvenanceChip
              message={provenance.message}
              actionLabel={provenance.actionLabel}
              tone={provenance.tone}
              onAction={provenance.onAction}
              onDismiss={() => setProvenance(null)}
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#14181f] pb-3">
            <h2 className="flex items-center gap-2.5 font-display text-base font-bold tracking-[-0.01em] text-[#14181f]">
              <span className="font-mono text-[11px] font-semibold text-[#b45309]">01</span>
              Location
            </h2>
            <span className="vp-eyebrow text-[10px] text-[#0f766e]">{TILT_CITIES.length} Cities · Any Latitude</span>
          </div>

          <div>
            <label htmlFor="tilt-city" className="vp-label">
              Nearest City (Sets Latitude &amp; Hemisphere)
            </label>
            <select
              id="tilt-city"
              value={state.cityId ?? CUSTOM_CITY}
              onChange={(e) => {
                const id = e.target.value;
                if (id === CUSTOM_CITY) updateState((p) => ({ ...p, cityId: null }));
                else updateState((p) => applyTiltCity(p, id));
              }}
              className="mt-1.5 vp-field px-3 text-sm font-medium"
            >
              <option value={CUSTOM_CITY}>Custom latitude — set below</option>
              {CITY_REGIONS.map((region) => (
                <optgroup key={region} label={TILT_CITY_REGION_LABELS[region]}>
                  {TILT_CITIES.filter((c) => c.region === region).map((c) => (
                    <option key={c.id} value={c.id}>
                      {tiltCityLabel(c)} — {formatLatitude(c.latitudeDeg)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-3 text-xs">
              <span className="vp-label">Latitude</span>
              <span className="font-mono-num text-sm font-bold text-[#14181f]">{formatLatitude(state.latitudeDeg)}</span>
            </div>
            <input
              aria-label="Latitude in degrees, negative for the Southern Hemisphere"
              type="range"
              min={TILT_LATITUDE_MIN}
              max={TILT_LATITUDE_MAX}
              step={0.5}
              value={state.latitudeDeg}
              onChange={(e) => updateState((p) => applyTiltLatitude(p, Number(e.target.value)))}
              style={rangeStyle(state.latitudeDeg, TILT_LATITUDE_MIN, TILT_LATITUDE_MAX, "#0f766e")}
            />
            <div className="flex justify-between font-mono text-[10px] text-[#646e7d]">
              <span>65° S</span>
              <span>Equator</span>
              <span>65° N</span>
            </div>
            <div className="mt-3 grid grid-cols-[1fr_auto] items-end gap-3">
              <div>
                <label htmlFor="tilt-lat" className="vp-label">
                  Latitude ° (− = South)
                </label>
                <input
                  id="tilt-lat"
                  type="number"
                  inputMode="decimal"
                  min={TILT_LATITUDE_MIN}
                  max={TILT_LATITUDE_MAX}
                  step={0.01}
                  value={latitudeDraft ?? Math.abs(state.latitudeDeg)}
                  onChange={(e) => {
                    // At rest the field shows |latitude|. A typed minus flips to the Southern Hemisphere,
                    // and a blank mid-edit keeps the current latitude instead of snapping to 0° N.
                    const typed = e.target.value;
                    setLatitudeDraft(typed);
                    updateState((p) => {
                      const next = resolveTypedLatitudeDeg(p.latitudeDeg, typed);
                      return next === null ? p : applyTiltLatitude(p, next);
                    });
                  }}
                  onBlur={() => setLatitudeDraft(null)}
                  className="mt-1.5 vp-field px-3 font-mono-num text-sm"
                />
              </div>
              <div className="vp-seg" role="group" aria-label="Hemisphere">
                <button
                  type="button"
                  aria-pressed={!isSouthern}
                  onClick={() => updateState((p) => applyTiltLatitude(p, Math.abs(p.latitudeDeg)))}
                >
                  North
                </button>
                <button
                  type="button"
                  aria-pressed={isSouthern}
                  onClick={() => updateState((p) => applyTiltLatitude(p, -Math.abs(p.latitudeDeg)))}
                >
                  South
                </button>
              </div>
            </div>
          </div>

          {/* Roof / mount */}
          <div className="space-y-4 border-t border-[#dfd9cc] pt-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2.5 font-display text-base font-bold tracking-[-0.01em] text-[#14181f]">
                <span className="font-mono text-[11px] font-semibold text-[#b45309]">02</span>
                Roof Pitch &amp; Direction
              </h2>
              <div className="vp-seg shrink-0" role="group" aria-label="Mount type">
                <button
                  type="button"
                  aria-pressed={isRoof}
                  onClick={() => updateState((p) => ({ ...p, mount: "roof" }))}
                >
                  Roof
                </button>
                <button
                  type="button"
                  aria-pressed={!isRoof}
                  onClick={() => updateState((p) => ({ ...p, mount: "ground" }))}
                >
                  Ground
                </button>
              </div>
            </div>

            {isRoof ? (
              <div>
                <div className="grid grid-cols-2 items-end gap-3">
                  <div>
                    <label htmlFor="tilt-pitch" className="vp-label">
                      Roof Pitch (Rise / 12)
                    </label>
                    <select
                      id="tilt-pitch"
                      value={matchedPitch ? String(matchedPitch.rise) : CUSTOM_PITCH}
                      onChange={(e) => {
                        const row = ROOF_PITCH_TABLE.find((r) => String(r.rise) === e.target.value);
                        if (row) updateState((p) => ({ ...p, roofPitchDeg: row.angleDeg }));
                      }}
                      className="mt-1.5 vp-field px-3 font-mono-num text-sm"
                    >
                      {!matchedPitch && <option value={CUSTOM_PITCH}>≈ {pitchRise.toFixed(1)}/12 (custom)</option>}
                      {ROOF_PITCH_TABLE.map((row) => (
                        <option key={row.rise} value={row.rise}>
                          {row.label} — {row.angleDeg.toFixed(1)}°
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="tilt-pitch-deg" className="vp-label">
                      …or Angle (°)
                    </label>
                    <input
                      id="tilt-pitch-deg"
                      type="number"
                      inputMode="decimal"
                      min={SOLAR_TILT_LIMITS.roofPitchDeg.min}
                      max={SOLAR_TILT_LIMITS.roofPitchDeg.max}
                      step={0.1}
                      value={state.roofPitchDeg}
                      onChange={(e) => updateState((p) => ({ ...p, roofPitchDeg: Number(e.target.value) }))}
                      className="mt-1.5 vp-field px-3 font-mono-num text-sm"
                    />
                  </div>
                </div>
                <p className="mt-2 border-l-2 border-[#0f766e] pl-2.5 text-xs leading-relaxed text-[#47505e]">
                  <span className="font-semibold text-[#14181f]">Converter:</span>{" "}
                  <span className="font-mono-num">
                    {deg(eff.roofPitchDeg)} = {pitchRise.toFixed(1)}/12 pitch = {(pitchRise / 0.12).toFixed(0)}% slope
                  </span>
                  . Optimal here is{" "}
                  <span className="font-mono-num">
                    {deg(result.fixed.tiltDeg)} ({result.fixed.equivalentRoofPitch})
                  </span>
                  .
                </p>
              </div>
            ) : (
              <p className="border-l-2 border-[#0f766e] pl-2.5 text-xs leading-relaxed text-[#47505e]">
                Ground and adjustable racks are modeled at the optimal year-round tilt of{" "}
                <span className="font-mono-num font-semibold text-[#14181f]">{deg(result.fixed.tiltDeg)}</span>. Set
                the direction below, then see the seasonal schedule and row spacing.
              </p>
            )}

            <div>
              <div className="flex items-baseline justify-between gap-3">
                <span className="vp-label">Panels Face (True Bearing)</span>
                <span className="font-mono text-[11px] text-[#0f766e]">
                  Ideal: {result.idealFacing} {result.idealAzimuthDeg}°
                </span>
              </div>
              <div className="mt-2 grid grid-cols-4 gap-2" role="group" aria-label="Compass direction the panels face">
                {COMPASS_POINTS.map((point) => {
                  const active = eff.azimuthDeg === point.bearingDeg;
                  return (
                    <button
                      key={point.abbr}
                      type="button"
                      aria-pressed={active}
                      title={point.name}
                      onClick={() => updateState((p) => ({ ...p, azimuthDeg: point.bearingDeg }))}
                      className={`vp-choice rounded-lg border px-2 text-center ${
                        active
                          ? "border-[#14181f] bg-[#14181f] text-white"
                          : "border-[#dfd9cc] bg-[#f7f5f0] text-[#2c333d] hover:border-[#b9b2a2]"
                      }`}
                    >
                      <span aria-hidden="true" className="text-xs font-semibold">
                        {point.abbr}
                      </span>
                      <span className="sr-only">{point.name}</span>
                      <span className={`ml-1 font-mono text-[10px] ${active ? "text-[#f59e0b]" : "text-[#646e7d]"}`}>
                        {point.bearingDeg}°
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-3">
                <label htmlFor="tilt-azimuth" className="vp-label">
                  Exact Bearing (0–359°, 180 = South)
                </label>
                <input
                  id="tilt-azimuth"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={359}
                  step={1}
                  value={state.azimuthDeg}
                  onChange={(e) => updateState((p) => ({ ...p, azimuthDeg: Number(e.target.value) }))}
                  className="mt-1.5 vp-field px-3 font-mono-num text-sm"
                />
              </div>
            </div>
          </div>

          {/* System & rate */}
          <div className="space-y-4 border-t border-[#dfd9cc] pt-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2.5 font-display text-base font-bold tracking-[-0.01em] text-[#14181f]">
                <span className="font-mono text-[11px] font-semibold text-[#b45309]">03</span>
                System Size &amp; Rate
              </h2>
              <span className="vp-eyebrow text-[10px]">kWh &amp; $ Impact</span>
            </div>
            <div className="grid grid-cols-2 items-end gap-3">
              <div>
                <label htmlFor="tilt-kw" className="vp-label">
                  System Size (kW DC)
                </label>
                <input
                  id="tilt-kw"
                  type="number"
                  inputMode="decimal"
                  min={SOLAR_TILT_LIMITS.systemSizeKw.min}
                  max={SOLAR_TILT_LIMITS.systemSizeKw.max}
                  step={0.1}
                  value={state.systemSizeKw}
                  onChange={(e) => updateState((p) => ({ ...p, systemSizeKw: Number(e.target.value) }))}
                  className="mt-1.5 vp-field px-3 font-mono-num text-sm"
                />
              </div>
              <div>
                <label htmlFor="tilt-rate" className="vp-label">
                  Electricity Rate (¢/kWh)
                </label>
                <input
                  id="tilt-rate"
                  type="number"
                  inputMode="decimal"
                  min={SOLAR_TILT_LIMITS.electricityRateCentsKwh.min}
                  max={SOLAR_TILT_LIMITS.electricityRateCentsKwh.max}
                  step={0.1}
                  value={state.electricityRateCentsKwh}
                  onChange={(e) => updateState((p) => ({ ...p, electricityRateCentsKwh: Number(e.target.value) }))}
                  className="mt-1.5 vp-field px-3 font-mono-num text-sm"
                />
              </div>
            </div>
            <div>
              <label htmlFor="tilt-psh" className="vp-label">
                Peak Sun Hours (kWh/m²/day at Optimal Tilt)
              </label>
              <input
                id="tilt-psh"
                type="number"
                inputMode="decimal"
                min={SOLAR_TILT_LIMITS.peakSunHours.min}
                max={SOLAR_TILT_LIMITS.peakSunHours.max}
                step={0.05}
                value={state.peakSunHours}
                onChange={(e) => updateState((p) => ({ ...p, peakSunHours: Number(e.target.value) }))}
                className="mt-1.5 vp-field px-3 font-mono-num text-sm"
              />
              <p className="mt-2 text-xs leading-relaxed text-[#646e7d]">
                {stateBench ? (
                  <>
                    {stateBench.name} defaults: NREL PVWatts baseline{" "}
                    <span className="font-mono-num">{stateBench.peakSunHours} PSH</span> and EIA{" "}
                    {FEED_METADATA.electricity.periodLabel} average{" "}
                    <span className="font-mono-num">{stateBench.electricityCentsKwh}¢/kWh</span>. Edit either to match
                    your bill.
                  </>
                ) : (
                  <>
                    No built-in sun-hour or tariff data for this location. Enter your local peak sun hours (PVGIS,
                    Global Solar Atlas, or PVWatts) and tariff, and read $ as your own currency.
                  </>
                )}
              </p>
            </div>
          </div>

          {/* Ground-mount rows */}
          <div className="space-y-4 border-t border-[#dfd9cc] pt-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2.5 font-display text-base font-bold tracking-[-0.01em] text-[#14181f]">
                <span className="font-mono text-[11px] font-semibold text-[#b45309]">04</span>
                Ground-Mount Rows
              </h2>
              <div className="vp-seg shrink-0" role="group" aria-label="Length unit">
                <button
                  type="button"
                  aria-pressed={state.lengthUnit === "m"}
                  onClick={() => updateState((p) => ({ ...p, lengthUnit: "m" }))}
                >
                  m
                </button>
                <button
                  type="button"
                  aria-pressed={state.lengthUnit === "ft"}
                  onClick={() => updateState((p) => ({ ...p, lengthUnit: "ft" }))}
                >
                  ft
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 items-end gap-3">
              <div>
                <label htmlFor="tilt-panel-length" className="vp-label">
                  Panel Slope Length ({unitLabel})
                </label>
                <input
                  id="tilt-panel-length"
                  type="number"
                  inputMode="decimal"
                  min={Number((SOLAR_TILT_LIMITS.panelLengthM.min / unitFactor).toFixed(2))}
                  max={Number((SOLAR_TILT_LIMITS.panelLengthM.max / unitFactor).toFixed(2))}
                  step={state.lengthUnit === "ft" ? 0.1 : 0.01}
                  value={Number((state.panelLengthM / unitFactor).toFixed(2))}
                  onChange={(e) => updateState((p) => ({ ...p, panelLengthM: Number(e.target.value) * unitFactor }))}
                  className="mt-1.5 vp-field px-3 font-mono-num text-sm"
                />
              </div>
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <label htmlFor="tilt-row-tilt" className="vp-label">
                    Row Tilt (°)
                  </label>
                  {!rowTiltIsAuto && (
                    <button
                      type="button"
                      onClick={() => updateState((p) => ({ ...p, rowTiltDeg: null }))}
                      className="font-mono text-[11px] font-semibold text-[#0f766e] underline underline-offset-2"
                    >
                      Use optimal
                    </button>
                  )}
                </div>
                <input
                  id="tilt-row-tilt"
                  type="number"
                  inputMode="decimal"
                  min={SOLAR_TILT_LIMITS.rowTiltDeg.min}
                  max={SOLAR_TILT_LIMITS.rowTiltDeg.max}
                  step={0.5}
                  value={state.rowTiltDeg ?? result.fixed.tiltDeg}
                  onChange={(e) => updateState((p) => ({ ...p, rowTiltDeg: Number(e.target.value) }))}
                  className="mt-1.5 vp-field px-3 font-mono-num text-sm"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Results Column */}
        <div className="min-w-0 space-y-5 lg:col-span-7">
          <div className="no-print flex flex-col gap-3 rounded-[10px] bg-[#14181f] p-3 pl-4 text-white shadow-[0_10px_24px_-16px_rgba(20,24,31,0.7)] sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <span aria-hidden="true" className="relative flex h-2 w-2 shrink-0">
                <span className="absolute inline-flex h-full w-full rounded-full bg-[#10b981] opacity-60 motion-safe:animate-ping" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#10b981]" />
              </span>
              <div className="min-w-0 leading-tight">
                <div className="flex items-center gap-2">
                  <span className="truncate font-display text-[15px] font-bold tracking-[-0.01em]">{locationName}</span>
                  <span className="shrink-0 rounded-[3px] border border-[#0f766e] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-[0.1em] text-[#5eead4]">
                    {formatLatitude(result.latitudeDeg)}
                  </span>
                </div>
                <div className="mt-1 font-mono-num text-[11px] text-[#a8b0bc]">
                  Face {result.idealFacing.toLowerCase()} ({result.idealAzimuthDeg}°) · {eff.systemSizeKw} kW ·{" "}
                  {eff.electricityRateCentsKwh}¢/kWh
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCopyShareUrl}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#374151] bg-[#1f2633] px-3.5 text-xs font-semibold text-white transition-colors hover:border-[#f59e0b]"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[#10b981]" /> : <Share2 className="h-3.5 w-3.5 text-[#f59e0b]" />}
              {copied ? "Link Copied" : "Share URL"}
            </button>
          </div>

          <div className="vp-kpi-grid grid-cols-2 lg:grid-cols-4">
            <div className="vp-card p-4">
              <div className="vp-kpi-label">Optimal Year-Round Tilt</div>
              <div className="vp-kpi-value text-[#14181f]">{deg(result.fixed.tiltDeg)}</div>
              <div className="vp-kpi-sub">
                ≈ {result.fixed.equivalentRoofPitch} pitch · face {result.idealFacing.toLowerCase()}
              </div>
            </div>
            <div className="vp-card p-4">
              <div className="vp-kpi-label">Summer / Winter Tilt</div>
              <div className="vp-kpi-value text-[#b45309]">
                {result.twoSeason.summerTiltDeg.toFixed(0)}° / {result.twoSeason.winterTiltDeg.toFixed(0)}°
              </div>
              <div className="vp-kpi-sub">2 adjustments · +{result.twoSeason.annualGainPct}%/yr</div>
            </div>
            <div className="vp-card p-4">
              <div className="vp-kpi-label">{isRoof ? "Your Roof Captures" : "Your Array Captures"}</div>
              <div className="vp-kpi-value text-[#0f766e]">{result.array.capturePct.toFixed(1)}%</div>
              <div className="vp-kpi-sub">
                {deg(result.array.tiltDeg)} facing {result.array.facing.toLowerCase()}
              </div>
            </div>
            <div className="vp-card p-4">
              <div className="vp-kpi-label">Orientation Cost</div>
              <div className="vp-kpi-value text-[#14181f]">{usd(result.energy.deltaUsd)}/yr</div>
              <div className="vp-kpi-sub">
                {signedKwh(result.energy.deltaKwh)} of {result.energy.optimalAnnualKwh.toLocaleString("en-US")} kWh
              </div>
            </div>
          </div>

          {/* Diagram */}
          <div className="vp-card p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold tracking-[-0.01em] text-[#14181f]">
                  Tilt Angle vs Solstice Noon Sun
                </h3>
                <p className="mt-0.5 text-xs leading-relaxed text-[#646e7d]">
                  Side view looking along the array. Rays show the noon sun on the longest and shortest days.
                </p>
              </div>
              <div className="vp-seg" role="group" aria-label="Tilt shown in diagram">
                <button type="button" aria-pressed={diagramView === "fixed"} onClick={() => setDiagramView("fixed")}>
                  Year-round
                </button>
                <button type="button" aria-pressed={diagramView === "summer"} onClick={() => setDiagramView("summer")}>
                  Summer
                </button>
                <button type="button" aria-pressed={diagramView === "winter"} onClick={() => setDiagramView("winter")}>
                  Winter
                </button>
              </div>
            </div>

            <div className="mt-3">
              <TiltAngleDiagram
                equatorSide={result.idealFacing}
                panelTiltDeg={diagramTilt}
                roofPitchDeg={isRoof ? result.array.tiltDeg : null}
                roofPitchLabel={result.array.roofPitch}
                summerNoonElevationDeg={result.solstices.summerNoonElevationDeg}
                equinoxNoonElevationDeg={result.solstices.equinoxNoonElevationDeg}
                winterNoonElevationDeg={result.solstices.winterNoonElevationDeg}
                summerSunPolewardOfZenith={result.solstices.summerSunPolewardOfZenith}
              />
            </div>

            <dl className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-[#dfd9cc] bg-[#dfd9cc] text-xs">
              <div className="bg-[#f7f5f0] px-3 py-2.5">
                <dt className="text-[11px] leading-snug text-[#646e7d]">Summer solstice · {result.solstices.summerLabel}</dt>
                <dd className="mt-0.5 font-mono-num text-sm font-bold text-[#b45309]">
                  {deg(result.solstices.summerNoonElevationDeg)}
                </dd>
              </div>
              <div className="bg-[#f7f5f0] px-3 py-2.5">
                <dt className="text-[11px] leading-snug text-[#646e7d]">Equinoxes · Mar &amp; Sep</dt>
                <dd className="mt-0.5 font-mono-num text-sm font-bold text-[#14181f]">
                  {deg(result.solstices.equinoxNoonElevationDeg)}
                </dd>
              </div>
              <div className="bg-[#f7f5f0] px-3 py-2.5">
                <dt className="text-[11px] leading-snug text-[#646e7d]">Winter solstice · {result.solstices.winterLabel}</dt>
                <dd className="mt-0.5 font-mono-num text-sm font-bold text-[#0f766e]">
                  {deg(result.solstices.winterNoonElevationDeg)}
                </dd>
              </div>
            </dl>
            <p className="mt-3 text-xs leading-relaxed text-[#646e7d]">
              Noon sun elevation above the {result.idealFacing.toLowerCase()}ern horizon. The dotted line is the panel
              normal: a year-round tilt aims it between the solstice suns
              {isRoof ? ", and the dashed line is your roof pitch" : ""}.
              {result.solstices.summerSunPolewardOfZenith &&
                ` Inside the tropics the midsummer noon sun passes on the ${isSouthern ? "southern" : "northern"} side of straight up.`}
            </p>
          </div>

          {/* Fixed tilt cross-check */}
          <div className="vp-card p-5">
            <h3 className="font-display text-sm font-bold text-[#14181f]">
              Year-Round Fixed Tilt: Formula vs Simple Latitude Rule
            </h3>
            <dl className="mt-3 space-y-2.5 text-xs">
              <div className="vp-leader">
                <dt>
                  Latitude-adjusted rule{" "}
                  <span className="font-mono-num text-[#14181f]">({result.fixed.formula})</span>
                </dt>
                <dd className="font-mono-num font-bold text-[#14181f]">
                  {deg(result.fixed.tiltDeg)} · {result.fixed.capturePct.toFixed(1)}%
                </dd>
              </div>
              <div className="vp-leader">
                <dt>Simple rule (tilt = latitude)</dt>
                <dd className="font-mono-num font-bold text-[#14181f]">
                  {deg(result.fixed.latitudeRuleTiltDeg)} · {result.fixed.latitudeRuleCapturePct.toFixed(1)}%
                </dd>
              </div>
              <div className="vp-leader">
                <dt>Clear-sky model optimum (cross-check)</dt>
                <dd className="font-mono-num font-bold text-[#0f766e]">{deg(result.fixed.modelTiltDeg)} · 100.0%</dd>
              </div>
            </dl>
            <p className="mt-3 text-xs leading-relaxed text-[#646e7d]">
              Percentages are annual clear-sky energy relative to the best fixed tilt facing{" "}
              {result.idealFacing.toLowerCase()}.
              {result.fixed.belowPracticalMinimum &&
                ` This close to the equator the geometric optimum is nearly flat; install at ${PRACTICAL_MIN_TILT_DEG}° or more so rain keeps the glass clean.`}
            </p>
          </div>

          {/* Seasonal schedules */}
          <div className="vp-card p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h3 className="font-display text-sm font-bold text-[#14181f]">Seasonal Adjustment Schedules</h3>
              <span className="font-mono text-[11px] text-[#646e7d]">Gain vs best fixed tilt</span>
            </div>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="vp-eyebrow text-[10px] text-[#14181f]">2-Season</span>
                  <span className="rounded-[3px] bg-[#14181f] px-1.5 py-0.5 font-mono-num text-[11px] font-semibold text-[#f59e0b]">
                    +{result.twoSeason.annualGainPct.toFixed(1)}%
                  </span>
                </div>
                <dl className="mt-2.5 space-y-2 text-xs">
                  <div className="vp-leader">
                    <dt>Summer · from {result.twoSeason.toSummer.label}</dt>
                    <dd className="font-mono-num font-bold text-[#b45309]">{deg(result.twoSeason.summerTiltDeg)}</dd>
                  </div>
                  <div className="vp-leader">
                    <dt>Winter · from {result.twoSeason.toWinter.label}</dt>
                    <dd className="font-mono-num font-bold text-[#0f766e]">{deg(result.twoSeason.winterTiltDeg)}</dd>
                  </div>
                </dl>
                <p className="mt-2.5 font-mono-num text-[11px] text-[#646e7d]">
                  ≈ +{result.energy.twoSeasonGainKwh.toLocaleString("en-US")} kWh · +{usd(result.energy.twoSeasonGainUsd)}/yr
                </p>
              </div>
              <div className="rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="vp-eyebrow text-[10px] text-[#14181f]">4-Season</span>
                  <span className="rounded-[3px] bg-[#14181f] px-1.5 py-0.5 font-mono-num text-[11px] font-semibold text-[#f59e0b]">
                    +{result.fourSeason.annualGainPct.toFixed(1)}%
                  </span>
                </div>
                <dl className="mt-2.5 space-y-2 text-xs">
                  <div className="vp-leader">
                    <dt>Spring · from {result.fourSeason.toSpring.label}</dt>
                    <dd className="font-mono-num font-bold text-[#14181f]">{deg(result.fourSeason.springTiltDeg)}</dd>
                  </div>
                  <div className="vp-leader">
                    <dt>Summer · from {result.fourSeason.toSummer.label}</dt>
                    <dd className="font-mono-num font-bold text-[#b45309]">{deg(result.fourSeason.summerTiltDeg)}</dd>
                  </div>
                  <div className="vp-leader">
                    <dt>Fall · from {result.fourSeason.toFall.label}</dt>
                    <dd className="font-mono-num font-bold text-[#14181f]">{deg(result.fourSeason.fallTiltDeg)}</dd>
                  </div>
                  <div className="vp-leader">
                    <dt>Winter · from {result.fourSeason.toWinter.label}</dt>
                    <dd className="font-mono-num font-bold text-[#0f766e]">{deg(result.fourSeason.winterTiltDeg)}</dd>
                  </div>
                </dl>
                <p className="mt-2.5 font-mono-num text-[11px] text-[#646e7d]">
                  ≈ +{result.energy.fourSeasonGainKwh.toLocaleString("en-US")} kWh · +{usd(result.energy.fourSeasonGainUsd)}/yr
                </p>
              </div>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#646e7d]">
              Tilts and switch dates are solved together to maximize annual energy for this latitude. Seasonal
              adjustment suits ground and pole mounts; a fixed roof array cannot use it.
            </p>
          </div>
        </div>
      </div>

      {/* Roof comparison & azimuth penalty */}
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        {/* Roof vs optimal */}
        <div className="min-w-0 vp-card p-5">
          <h3 className="font-display text-sm font-bold text-[#14181f]">
            {isRoof ? "Your Roof vs the Optimal Tilt" : "Your Array vs the Optimum"}
          </h3>
          <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-1">
            <div className="flex justify-between gap-3 border-b border-[#efece4] pb-2">
              <dt className="text-[#646e7d]">{isRoof ? "Roof pitch" : "Array tilt"}</dt>
              <dd className="font-mono-num font-bold text-[#14181f]">
                {deg(result.array.tiltDeg)} ({result.array.roofPitch})
              </dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-[#efece4] pb-2">
              <dt className="text-[#646e7d]">Difference from optimal</dt>
              <dd className="font-mono-num font-bold text-[#14181f]">
                {Math.abs(tiltGap) < 0.05
                  ? "On optimum"
                  : `${Math.abs(tiltGap).toFixed(1)}° ${tiltGap < 0 ? "flatter" : "steeper"}`}
              </dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-[#efece4] pb-2">
              <dt className="text-[#646e7d]">Capture if facing {result.idealFacing.toLowerCase()}</dt>
              <dd className="font-mono-num font-bold text-[#14181f]">{result.array.tiltOnlyCapturePct.toFixed(1)}%</dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-[#efece4] pb-2">
              <dt className="text-[#646e7d]">
                Loss from facing {result.array.facing.toLowerCase()} ({result.array.azimuthDeg}°)
              </dt>
              <dd className="font-mono-num font-bold text-[#b45309]">
                {result.array.azimuthLossPct > 0 ? `−${result.array.azimuthLossPct.toFixed(1)}%` : "0.0%"}
              </dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-[#efece4] pb-2">
              <dt className="text-[#646e7d]">Annual irradiance capture</dt>
              <dd className="font-mono-num font-bold text-[#0f766e]">{result.array.capturePct.toFixed(1)}%</dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-[#efece4] pb-2">
              <dt className="text-[#646e7d]">Best tilt for this direction</dt>
              <dd className="font-mono-num font-bold text-[#14181f]">
                {deg(result.array.bestTiltForAzimuthDeg)} → {result.array.bestTiltForAzimuthCapturePct.toFixed(1)}%
              </dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-[#efece4] pb-2">
              <dt className="text-[#646e7d]">Est. production</dt>
              <dd className="font-mono-num font-bold text-[#14181f]">
                {result.energy.arrayAnnualKwh.toLocaleString("en-US")} kWh/yr
              </dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-[#efece4] pb-2">
              <dt className="text-[#646e7d]">At optimal tilt &amp; direction</dt>
              <dd className="font-mono-num font-bold text-[#14181f]">
                {result.energy.optimalAnnualKwh.toLocaleString("en-US")} kWh/yr
              </dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-[#efece4] pb-2 sm:col-span-2 lg:col-span-1">
              <dt className="text-[#646e7d]">
                Annual difference ({eff.systemSizeKw} kW at {eff.electricityRateCentsKwh}¢/kWh)
              </dt>
              <dd className="font-mono-num font-bold text-[#14181f]">
                {signedKwh(result.energy.deltaKwh)} kWh · {usd(result.energy.deltaUsd)}/yr
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-xs leading-relaxed text-[#646e7d]">
            Production uses {eff.peakSunHours} peak sun hours × 365 × 0.86 system efficiency ={" "}
            <span className="font-mono-num">{result.energy.specificYieldKwhPerKw.toLocaleString("en-US")} kWh per kW</span>{" "}
            at the optimum, scaled by the capture percentage. Shading is not included.
          </p>
        </div>

        {/* Azimuth table */}
        <div className="min-w-0 vp-card p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#dfd9cc] bg-[#f7f5f0] text-[#b45309]">
              <Compass className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-base font-bold tracking-[-0.01em] text-[#14181f]">
                Azimuth Orientation Penalty at {deg(result.array.tiltDeg)} Tilt
              </h3>
              <p className="mt-0.5 text-xs leading-relaxed text-[#646e7d]">
                Facing true {result.idealFacing.toLowerCase()} ({result.idealAzimuthDeg}°) is ideal in the{" "}
                {isSouthern ? "Southern" : "Northern"} Hemisphere. East and west mirror each other in a clear-sky
                model.
              </p>
            </div>
          </div>
          <div className="mt-2 overflow-x-auto">
            <table className="vp-table">
              <thead>
                <tr>
                  <th scope="col" className="py-2 pr-3">Panels face</th>
                  <th scope="col" className="num py-2 pr-3">Bearing</th>
                  <th scope="col" className="num py-2 pr-3">Capture vs optimum</th>
                  <th scope="col" className="num py-2">Loss vs {result.idealFacing.toLowerCase()}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efece4] font-mono-num">
                {result.azimuthTable.map((row) => {
                  const active = row === activeAzimuthRow;
                  return (
                    <tr key={row.offsetDeg} className={active ? "bg-[#fffbeb]" : undefined}>
                      <th scope="row" className="py-2 pr-3 text-left font-sans font-medium text-[#14181f]">
                        {row.label}
                        {active && <span className="ml-2 font-mono text-[10px] font-semibold uppercase text-[#b45309]">yours</span>}
                      </th>
                      <td className="num py-2 pr-3">{row.bearingsDeg.map((b) => `${b}°`).join(" / ")}</td>
                      <td className="num py-2 pr-3 font-semibold">{row.capturePct.toFixed(1)}%</td>
                      <td className="num py-2">
                        {row.lossVsIdealPct > 0 ? `−${row.lossVsIdealPct.toFixed(1)}%` : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Tilt -> Solar Payback handoff dock (in normal flow, # fragment href) */}
      <div className="no-print mt-5 flex flex-col gap-3 rounded-[10px] border border-[#dfd9cc] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#f3d199] bg-[#fffbeb] text-[#b45309]">
            <Sun className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-sm font-bold text-[#14181f]">
              Run the 25-Year Payback for This {isRoof ? "Roof" : "Array"}
            </div>
            <p className="mt-0.5 text-xs leading-relaxed text-[#47505e]">
              Carries your {result.handoff.systemSizeKw} kW array and its {result.handoff.yieldFactorPct}% orientation
              yield factor to Studio 01
              {stateBench
                ? ` for ${stateBench.name}, with live EIA rates and state incentives.`
                : ". Solar Payback models US state tariffs, so choose the closest state there."}
            </p>
          </div>
        </div>
        <a
          href={solarHref}
          onClick={() => saveTiltJobSnapshot({ ...state, ...result.effectiveInputs })}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#14181f] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#272f3d]"
        >
          <span>
            Apply {result.handoff.systemSizeKw} kW at {result.handoff.yieldFactorPct}% to Solar Payback
          </span>
          <ArrowRight className="h-3.5 w-3.5 text-[#f59e0b]" />
        </a>
      </div>

      <div className="mt-5 space-y-5">
        {/* Monthly breakdown */}
        <div className="vp-card p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <div className="min-w-0">
              <h3 className="font-display text-base font-bold tracking-[-0.01em] text-[#14181f]">
                12-Month Optimal Tilt &amp; Capture
              </h3>
              <p className="mt-0.5 text-xs leading-relaxed text-[#646e7d]">
                Bars are each month&apos;s best tilt; the percentage under each month is what your array captures of
                that month&apos;s best.
              </p>
            </div>
            <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-[#47505e]">
              <li className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[2px] bg-[#e0a54a]" />
                Monthly best tilt
              </li>
              <li className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="h-0.5 w-4 bg-[#14181f]" />
                Year-round {deg(result.fixed.tiltDeg)}
              </li>
              {isRoof && (
                <li className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="w-4 border-t-2 border-dashed border-[#b45309]" />
                  Roof {deg(result.array.tiltDeg)}
                </li>
              )}
            </ul>
          </div>

          <div className="mt-3">
            <TiltMonthlyChart
              months={result.monthly}
              fixedTiltDeg={result.fixed.tiltDeg}
              arrayTiltDeg={isRoof ? result.array.tiltDeg : null}
            />
          </div>

          <div className="mt-2 overflow-x-auto">
            <table className="vp-table">
              <thead>
                <tr>
                  <th scope="col" className="py-2 pr-3">Month</th>
                  <th scope="col" className="num py-2 pr-3">Noon sun</th>
                  <th scope="col" className="num py-2 pr-3">Best tilt</th>
                  <th scope="col" className="num py-2 pr-3">Year-round tilt captures</th>
                  <th scope="col" className="num py-2 pr-3">Your array captures</th>
                  <th scope="col" className="num py-2">Share of year</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efece4] font-mono-num">
                {result.monthly.map((m) => (
                  <tr key={m.monthIndex}>
                    <th scope="row" className="py-1.5 pr-3 text-left font-sans font-medium text-[#14181f]">{m.label}</th>
                    <td className="num py-1.5 pr-3">{deg(m.noonElevationDeg)}</td>
                    <td className="num py-1.5 pr-3 font-semibold">{deg(m.optimalTiltDeg)}</td>
                    <td className="num py-1.5 pr-3">{m.fixedCapturePct.toFixed(1)}%</td>
                    <td className="num py-1.5 pr-3 font-semibold">{m.arrayCapturePct.toFixed(1)}%</td>
                    <td className="num py-1.5">{m.shareOfAnnualPct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[#646e7d]">
            Monthly tilts are limited to 0–90° facing {result.idealFacing.toLowerCase()}. &quot;Share of year&quot; is
            the clear-sky seasonal shape for your array; local cloud cover shifts it.
          </p>
        </div>

        {/* Row spacing */}
        <div className="vp-card p-4 sm:p-5">
          <h3 className="font-display text-base font-bold tracking-[-0.01em] text-[#14181f]">
            Ground-Mount Inter-Row Spacing (Winter Solstice, {result.solstices.winterLabel})
          </h3>
          <p className="mt-0.5 text-xs leading-relaxed text-[#646e7d]">
            A {inUnit(result.rowSpacing.panelLengthM)} {unitLabel} row tilted {deg(result.rowSpacing.tiltDeg)} stands{" "}
            {inUnit(result.rowSpacing.panelHeightM)} {unitLabel} tall. Spacing keeps the row behind unshaded for the
            whole design window on the shortest day.
          </p>
          <div className="mt-2 overflow-x-auto">
            <table className="vp-table">
              <thead>
                <tr>
                  <th scope="col" className="py-2 pr-3">Shade-free window</th>
                  <th scope="col" className="num py-2 pr-3">Sun elevation</th>
                  <th scope="col" className="num py-2 pr-3">Clear gap</th>
                  <th scope="col" className="num py-2 pr-3">Row pitch</th>
                  <th scope="col" className="num py-2">Ground cover</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efece4] font-mono-num">
                {result.rowSpacing.cases.map((c) => (
                  <tr key={c.id}>
                    <th scope="row" className="py-2 pr-3 text-left font-sans font-medium text-[#14181f]">{c.label}</th>
                    <td className="num py-2 pr-3">{deg(c.sunElevationDeg)}</td>
                    {c.gapM === null || c.rowPitchM === null ? (
                      <td colSpan={3} className="num py-2 font-sans text-[#b45309]">
                        Sun too low to design for
                      </td>
                    ) : (
                      <>
                        <td className="num py-2 pr-3 font-semibold">
                          {inUnit(c.gapM)} {unitLabel}
                        </td>
                        <td className="num py-2 pr-3">
                          {inUnit(c.rowPitchM)} {unitLabel}
                        </td>
                        <td className="num py-2">
                          {c.groundCoverageRatio === null ? "—" : `${Math.round(c.groundCoverageRatio * 100)}%`}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[#646e7d]">
            Clear gap is measured on level ground from the back of one row to the front of the next; row pitch is front
            edge to front edge. Windows are in solar time. Sloping ground changes the result.
          </p>
        </div>
      </div>
    </div>
  );
}
