"use client";
import { useState, type ReactNode } from "react";
import Image from "next/image";
import { chartSvgImage, safeKundliMedia } from "./report-media";
import s from "./kundli-premium.module.css";
import ExtendedKundliReport from "./ExtendedKundliReport";
import type {
  KundliChartData,
  KundliGeneratedData,
} from "@/services/kundliService";

type KundliResultProps = {
  result: KundliGeneratedData;
  predictionActions?: ReactNode;
};

function formatDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function formatDashaDate(value?: string) {
  if (!value) return "Date not supplied";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "UTC" });
}

function DashaPeriod({ period }: { period: NonNullable<KundliGeneratedData["dashas"]>[number] }) {
  const [open, setOpen] = useState(false);
  return <details className="rounded-xl border border-[#D4AF37]/30 bg-[#FAF7F0] p-3" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold text-[#0B1026]">{period.planet} <span className="mt-1 block text-sm font-normal" title={`${period.startDate || ""} to ${period.endDate || ""} (UTC)`}>{formatDashaDate(period.startDate)} to {formatDashaDate(period.endDate)}</span></summary>
    {open && period.subPeriods?.length ? <div className="mt-3 space-y-2 border-l border-[#D4AF37] pl-3">{period.subPeriods.map((child, index) => <DashaPeriod key={index} period={child} />)}</div> : null}
  </details>;
}

/** Fixed North Indian house layout. Positions/signs are supplied, never calculated. */
function SuppliedChartDiagram({ chart, title }: { chart: KundliChartData; title: string }) {
  const anchors = [[200,95],[100,38],[38,100],[95,200],[38,300],[100,362],[200,305],[300,362],[362,300],[305,200],[362,100],[300,38]];
  const names: Record<string,string> = { Ascendant:"Asc", Sun:"Su", Moon:"Mo", Mars:"Ma", Mercury:"Me", Jupiter:"Ju", Venus:"Ve", Saturn:"Sa", Rahu:"Ra", Ketu:"Ke" };
  return <svg viewBox="0 0 400 400" role="img" aria-label={`${title}: supplied house placements; full names listed below`} className="mt-5 h-auto w-full rounded-xl bg-white p-2">
    <rect x="1" y="1" width="398" height="398" fill="#FAF7F0" stroke="#0B1026" />
    <path d="M0 0L400 400M400 0L0 400M200 0L400 200L200 400L0 200Z" fill="none" stroke="#B88A2D" />
    {anchors.map(([x,y], index) => { const house=chart.houses?.find(value=>value.house===index+1);return <g key={index} textAnchor="middle" fill="#0B1026"><text x={x} y={y} fontSize="10">H{index+1}</text><text x={x} y={y+14} fontSize="11" fontWeight="600">{house?.planets?.map(name=>names[name]||name).join(" ")||""}</text></g>; })}
  </svg>;
}

function ChartCard({
  title,
  chart,
}: {
  title: string;
  chart?: KundliChartData;
}) {
  if (!chart) {
    return (
      <div className="rounded-2xl border bg-[#FAF7F0] p-6">
        <h3 className="text-xl font-bold text-[#0B1026]">
          {title}
        </h3>

        <p className="mt-3 text-sm leading-6 text-gray-600">
          This chart is not included in this report. Other available
          sections are shown below.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border bg-[#FAF7F0] p-6">
      <h3 className="text-xl font-bold text-[#0B1026]">
        {title}
      </h3>

      {safeKundliMedia(chart.imageUrl) ? (
        <Image
          src={safeKundliMedia(chart.imageUrl)!}
          alt={title}
          width={900}
          height={900}
          unoptimized
          className="mt-5 w-full rounded-xl bg-white object-contain"
        />
      ) : chartSvgImage(chart.svg) ? (
        <Image
          src={chartSvgImage(chart.svg)!}
          alt={title}
          width={900}
          height={900}
          unoptimized
          className="mt-5 h-auto w-full rounded-xl bg-white p-4"
        />
      ) : chart.houses?.length ? (
        <div><SuppliedChartDiagram chart={chart} title={title} /><div className="mt-5 grid gap-3 sm:grid-cols-2">
          {chart.houses.map((house) => (
            <div
              key={house.house}
              className="rounded-xl bg-white p-4"
            >
              <p className="font-bold text-[#0B1026]">
                House {house.house}
              </p>

              <p className="mt-1 text-sm text-gray-600">
                Sign: {house.sign || "—"}
              </p>

              <p className="mt-1 text-sm text-gray-600">
                Planets:{" "}
                {house.planets?.length
                  ? house.planets.join(", ")
                  : "None"}
              </p>
            </div>
          ))}
        </div></div>
      ) : (
        <p className="mt-3 text-sm text-gray-600">
          Chart details are currently unavailable.
        </p>
      )}
    </div>
  );
}

export function KundliResult({
  result,
  predictionActions,
}: KundliResultProps) {
  const [tab, setTab] = useState("basics");
  const tabs = [["basics", "BASICS"], ["charts", "CHARTS"], ["dashas", "DASHAS & YOGAS"], ["predictions", "PREDICTIONS"]];
  const sectionKeys: Record<string, string[]> = { basics: ["status", "completeness", "positions", "ascendant", "panchang"], charts: ["d1-source", "d9-source", "divisional", "analysis-d1Explanation", "analysis-d9Explanation"], dashas: ["dasha", "yogas", "dosha", "sade-sati", "shadbala", "ashtakavarga"], predictions: ["analysis-character", "analysis-career", "analysis-finance", "analysis-health", "analysis-marriage", "analysis-remedies", "transit", "gems", "houses", "kp-houses", "kp-planets"] };
  const visibleSections = result.sections?.filter(section => sectionKeys[tab].includes(section.key));
  const predictionFields = [["analysis-character","Character"],["analysis-career","Career"],["analysis-finance","Finance"],["analysis-health","Health"],["analysis-marriage","Marriage"],["analysis-remedies","Suggested Remedies"],["transit","Transit Overview"],["gems","Gemstone Suggestions"]];
  const missingPredictionFields = predictionFields.filter(([key]) => !result.sections?.some(section => section.key === key));
  const summaryItems = [
    ["Ascendant", result.ascendant],
    ["Moon Sign", result.moonSign],
    ["Sun Sign", result.sunSign],
    ["Nakshatra", result.nakshatra],
  ].filter((item) => Boolean(item[1]));

  function handlePrint() {
    window.print();
  }

  return (
    <section className={`${s.result} mt-8 rounded-3xl bg-white p-6 shadow-lg sm:p-8`}>
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="font-semibold text-[#D4AF37]">
            Kundli Generated
          </p>

          <h2 className="mt-2 text-3xl font-bold text-[#0B1026]">
            {result.name
              ? `${result.name}'s Vedic Kundli`
              : "Your Vedic Kundli"}
          </h2>

          <p className="mt-2 text-gray-600">
            Generated on {formatDate(result.createdAt)}
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          {safeKundliMedia(result.pdfUrl) ? (
            <a
              href={safeKundliMedia(result.pdfUrl)!}
              target="_blank"
              rel="noreferrer"
              className="rounded-xl bg-[#D4AF37] px-5 py-3 font-semibold text-[#0B1026]"
            >
              Download PDF
            </a>
          ) : (
            <button
              type="button"
              onClick={handlePrint}
              className="rounded-xl border border-[#D4AF37] px-5 py-3 font-semibold text-[#0B1026]"
            >
              Print / Save PDF
            </button>
          )}
        </div>
      </div>

      <div role="tablist" aria-label="My Kundli sections" className="mt-8 flex flex-wrap gap-2 border-b border-[#D4AF37] pb-3">{tabs.map(([key, label]) => <button key={key} id={`kundli-tab-${key}`} type="button" role="tab" aria-selected={tab === key} aria-controls={`kundli-panel-${key}`} onClick={() => setTab(key)} className={`rounded-lg px-4 py-3 font-semibold ${tab === key ? "bg-[#0B1026] text-[#D4AF37]" : "bg-[#FAF7F0] text-[#0B1026]"}`}>{label}</button>)}</div>
      <div role="tabpanel" id={`kundli-panel-${tab}`} aria-labelledby={`kundli-tab-${tab}`}>
      {tab === "basics" && <>
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl bg-[#FAF7F0] p-5">
          <p className="text-sm text-gray-500">
            Date of Birth
          </p>
          <p className="mt-1 font-bold text-[#0B1026]">
            {result.dob}
          </p>
        </div>

        <div className="rounded-2xl bg-[#FAF7F0] p-5">
          <p className="text-sm text-gray-500">
            Time of Birth
          </p>
          <p className="mt-1 font-bold text-[#0B1026]">
            {result.tob}
          </p>
        </div>

        <div className="rounded-2xl bg-[#FAF7F0] p-5">
          <p className="text-sm text-gray-500">
            Birth Place
          </p>
          <p className="mt-1 font-bold text-[#0B1026]">
            {result.birthPlace || "Not provided"}
          </p>
        </div>

        <div className="rounded-2xl bg-[#FAF7F0] p-5">
          <p className="text-sm text-gray-500">
            Coordinates
          </p>
          <p className="mt-1 font-bold text-[#0B1026]">
            {result.lat}, {result.lon}
          </p>
        </div>
      </div>

      {summaryItems.length > 0 && (
        <div className="mt-8">
          <h3 className="text-2xl font-bold text-[#0B1026]">
            Vedic Summary
          </h3>

          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {summaryItems.map(([label, value]) => (
              <div
                key={label}
                className="rounded-2xl border border-[#D4AF37]/30 bg-[#D4AF37]/10 p-5"
              >
                <p className="text-sm text-gray-600">
                  {label}
                </p>

                <p className="mt-1 text-lg font-bold text-[#0B1026]">
                  {value}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      </>}
      {tab === "charts" && <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <ChartCard
          title="Birth Chart (D1)"
          chart={result.charts?.d1}
        />

        <ChartCard
          title="Navamsa Chart (D9)"
          chart={result.charts?.d9}
        />
      </div>}

      {tab === "basics" && <div className="mt-8 rounded-2xl border p-6">
        <h3 className="text-2xl font-bold text-[#0B1026]">
          Planetary Positions
        </h3>

        {result.planets?.length ? (
          <div className="mt-5 overflow-x-auto" role="region" aria-label="Planetary positions" tabIndex={0}>
            <table className="w-full min-w-[700px] text-left">
              <thead>
                <tr className="border-b text-sm text-gray-500">
                  <th className="px-3 py-3">Planet</th>
                  <th className="px-3 py-3">Sign</th>
                  <th className="px-3 py-3">House</th>
                  <th className="px-3 py-3">Degree</th>
                  <th className="px-3 py-3">Nakshatra</th>
                  <th className="px-3 py-3">Motion</th>
                </tr>
              </thead>

              <tbody>
                {result.planets.map((planet) => (
                  <tr
                    key={`${planet.name}-${planet.house ?? ""}`}
                    className="border-b last:border-0"
                  >
                    <td className="px-3 py-4 font-semibold">
                      {planet.name}
                    </td>
                    <td className="px-3 py-4">
                      {planet.sign || "—"}
                    </td>
                    <td className="px-3 py-4">
                      {planet.house ?? "—"}
                    </td>
                    <td className="px-3 py-4">
                      {typeof planet.degree === "number"
                        ? planet.degree.toFixed(2)
                        : "—"}
                    </td>
                    <td className="px-3 py-4">
                      {planet.nakshatra || "—"}
                    </td>
                    <td className="px-3 py-4">
                      {planet.retrograde === undefined ? "Not supplied" : planet.retrograde ? "Retrograde" : "Direct"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-4 text-gray-600">
            Planetary positions are not included in this report.
          </p>
        )}
      </div>}

      {tab === "dashas" && <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border p-6">
          <h3 className="text-2xl font-bold text-[#0B1026]">
            Dasha Analysis
          </h3>

          <div className="my-4 grid gap-3 sm:grid-cols-2">{[["Current Mahadasha", result.currentDashas?.maha], ["Current Antardasha", result.currentDashas?.antar]].map(([label, value]) => <div key={String(label)} className="rounded-xl bg-[#FAF7F0] p-3"><h4 className="mb-2 font-semibold">{String(label)}</h4>{value && typeof value !== "string" ? <DashaPeriod period={value} /> : <p>Current period is not supplied or identifiable from the saved dates.</p>}</div>)}</div>
          {result.dashas?.length ? (
            <div className="mt-5 space-y-4">
              {result.dashas.map((period, index) => <DashaPeriod key={`${period.planet}-${index}`} period={period} />)}
            </div>
          ) : (
            <p className="mt-4 text-gray-600">
              Dasha details are not included in this report.
            </p>
          )}
        </div>

        <div className="rounded-2xl border p-6">
          <h3 className="text-2xl font-bold text-[#0B1026]">
            Dosha Analysis
          </h3>

          {result.doshas?.length ? (
            <div className="mt-5 space-y-4">
              {result.doshas.map((dosha) => (
                <div
                  key={dosha.name}
                  className="rounded-xl bg-[#FAF7F0] p-4"
                >
                  <div className="flex items-center justify-between gap-4">
                    <p className="font-bold text-[#0B1026]">
                      {dosha.name}
                    </p>

                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold ${
                        dosha.present
                          ? "bg-red-100 text-red-700"
                          : "bg-green-100 text-green-700"
                      }`}
                    >
                      {dosha.present
                        ? "Present"
                        : "Not Present"}
                    </span>
                  </div>

                  {dosha.description && (
                    <p className="mt-3 text-sm leading-6 text-gray-600">
                      {dosha.description}
                    </p>
                  )}

                  {dosha.remedies?.length ? (
                    <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-gray-600">
                      {dosha.remedies.map((remedy) => (
                        <li key={remedy}>{remedy}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-gray-600">
              A Dosha summary is not included in this report. Additional recorded
              details, when available, appear in the report sections below.
            </p>
          )}
        </div>
      </div>}
      {tab === "predictions" && predictionActions}
      {tab === "predictions" && !visibleSections?.length && <p className="mt-6" role="status">Detailed guidance for this chart is not available yet.</p>}
      {tab === "predictions" && missingPredictionFields.length > 0 && <div className="mt-6 grid gap-4 sm:grid-cols-2">{missingPredictionFields.map(([key,label]) => <section key={key} className="rounded-xl border border-[#D4AF37]/30 bg-[#FAF7F0] p-4"><h3 className="font-semibold">{label}</h3><p className="mt-2 text-sm">Detailed guidance for this section is not available yet.</p></section>)}</div>}
      <ExtendedKundliReport sections={visibleSections} expanded={tab === "predictions"} readerMode={tab === "predictions"} />
      </div>
      <div className="mt-8 rounded-xl bg-[#FAF7F0] p-4 text-xs text-gray-500">
        Kundli ID: {result.id}
      </div>
    </section>
  );
}
