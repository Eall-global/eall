import { useEffect, useMemo, useState } from "react";
import { FiX, FiRefreshCw, FiSave, FiZap } from "react-icons/fi";
import CountryFlag from "../common/CountryFlag";
import { useCountry } from "../../context/CountryContext";
import { saveLocationConfig, AED_PER_USD } from "../../config/locationsConfig";
import { fetchLiveAedRates } from "../../services/fxRateService";
import { logAuditEvent } from "../../services/auditService";

const fmt = (n) =>
  Number(n) >= 100
    ? Number(n).toFixed(2)
    : Number(n) >= 1
    ? Number(n).toFixed(3)
    : Number(n).toFixed(4);

/**
 * Exchange Rate Sheet: admin / sales can fetch live market rates or set
 * the rate manually. Rates are entered as "1 USD = X local currency" and
 * stored per country as fxRateFromAed (AED is pegged at 3.6725 per USD).
 */
export default function FxRatesModal({ onClose }) {
  const { allLocations, refreshLocations } = useCountry();
  const rows = useMemo(
    () => allLocations.filter((l) => l.code !== "AE" && l.currency !== "AED"),
    [allLocations]
  );

  const [draft, setDraft] = useState({});
  const [live, setLive] = useState(null);
  const [loadingLive, setLoadingLive] = useState(false);
  const [savingCode, setSavingCode] = useState("");
  const [msg, setMsg] = useState({ type: "", text: "" });

  const usdOf = (loc) => (Number(loc.fxRateFromAed) || 1) * AED_PER_USD;
  const liveUsdOf = (loc) =>
    live?.rates?.[loc.currency] ? live.rates[loc.currency] * AED_PER_USD : 0;

  const loadLive = async () => {
    setLoadingLive(true);
    setMsg({ type: "", text: "" });
    try {
      const res = await fetchLiveAedRates();
      setLive(res);
      setMsg({
        type: "ok",
        text: `Live rates loaded from ${res.source}. Review and click "Apply" per country, or "Apply all live".`,
      });
    } catch (e) {
      setMsg({ type: "err", text: e.message });
    } finally {
      setLoadingLive(false);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadLive();
  }, []);

  const applyRate = async (loc, usdRate, source) => {
    const usd = Number(usdRate);
    if (!(usd > 0)) {
      setMsg({ type: "err", text: `Enter a valid rate for ${loc.currency}.` });
      return false;
    }
    setSavingCode(loc.code);
    try {
      await saveLocationConfig({
        ...loc,
        fxRateFromAed: Math.round((usd / AED_PER_USD) * 1e6) / 1e6,
        fxSource: source,
        fxUpdatedAt: new Date().toISOString(),
      });
      logAuditEvent({
        module: "settings",
        action: "update",
        severity: "warning",
        targetId: loc.code,
        targetLabel: `${loc.name} FX`,
        summary: `FX ${source}: 1 USD = ${fmt(usd)} ${loc.currency} (${loc.code})`,
      });
      return true;
    } catch (e) {
      setMsg({ type: "err", text: e.message || "Could not save rate." });
      return false;
    } finally {
      setSavingCode("");
    }
  };

  const applyOne = async (loc, usdRate, source) => {
    if (await applyRate(loc, usdRate, source)) {
      await refreshLocations();
      setDraft((d) => ({ ...d, [loc.code]: "" }));
      setMsg({
        type: "ok",
        text: `${loc.name}: 1 USD = ${fmt(usdRate)} ${loc.currency} saved.`,
      });
    }
  };

  const applyAllLive = async () => {
    let n = 0;
    for (const loc of rows) {
      const l = liveUsdOf(loc);
      if (l > 0 && (await applyRate(loc, l, "live"))) n += 1;
    }
    await refreshLocations();
    setMsg({ type: "ok", text: `Applied live rates to ${n} countries.` });
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-3xl w-full max-w-4xl shadow-2xl border border-slate-200 dark:border-slate-800 my-6">
        <div className="flex items-start justify-between gap-3 p-5 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-base font-black text-slate-900 dark:text-white">
              Exchange Rate Sheet
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Used for hub cost, freight &amp; landed cost. Pull live market rates or set a manual
              rate. 1 USD = {AED_PER_USD} AED (peg).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <FiX />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadLive}
              disabled={loadingLive}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
            >
              <FiRefreshCw className={loadingLive ? "animate-spin" : ""} />
              {loadingLive ? "Fetching…" : "Fetch Live Rates"}
            </button>
            <button
              type="button"
              onClick={applyAllLive}
              disabled={!live || Boolean(savingCode)}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
            >
              <FiZap /> Apply all live
            </button>
            {live && (
              <span className="text-[11px] text-slate-500">
                Source: {live.source} · {new Date(live.fetchedAt).toLocaleTimeString()}
              </span>
            )}
          </div>

          {msg.text && (
            <div
              className={`text-xs font-semibold rounded-xl px-3 py-2 ${
                msg.type === "err"
                  ? "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300"
                  : "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
              }`}
            >
              {msg.text}
            </div>
          )}

          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="text-left px-3 py-2">Country</th>
                  <th className="text-right px-3 py-2">Current (1 USD =)</th>
                  <th className="text-right px-3 py-2">Live (1 USD =)</th>
                  <th className="text-right px-3 py-2">Manual rate</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((loc) => {
                  const liveUsd = liveUsdOf(loc);
                  const busy = savingCode === loc.code;
                  return (
                    <tr key={loc.code}>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2 font-bold text-slate-800 dark:text-slate-100">
                          <CountryFlag code={loc.code} size="sm" />
                          <span>{loc.shortName || loc.name}</span>
                          <span className="text-slate-400 font-medium">{loc.currency}</span>
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {loc.fxSource === "manual"
                            ? "Manual"
                            : loc.fxSource === "live"
                            ? "Live"
                            : "Default"}
                          {loc.fxUpdatedAt
                            ? ` · ${new Date(loc.fxUpdatedAt).toLocaleDateString()}`
                            : ""}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-bold">
                        {fmt(usdOf(loc))}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">
                        {liveUsd > 0 ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => applyOne(loc, liveUsd, "live")}
                            className="text-emerald-700 dark:text-emerald-400 font-bold hover:underline cursor-pointer"
                            title="Apply live rate"
                          >
                            {fmt(liveUsd)}
                          </button>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          value={draft[loc.code] ?? ""}
                          onChange={(e) =>
                            setDraft((d) => ({ ...d, [loc.code]: e.target.value }))
                          }
                          placeholder={fmt(usdOf(loc))}
                          className="w-28 text-right font-mono px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          disabled={busy || !draft[loc.code]}
                          onClick={() => applyOne(loc, draft[loc.code], "manual")}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-sky-600 text-white font-bold cursor-pointer disabled:opacity-40"
                        >
                          <FiSave /> Set
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-slate-500">
            New rates apply to future receipts and recalculations. Already-received transfers keep
            the rate used at receiving until you edit their charges.
          </p>
        </div>
      </div>
    </div>
  );
}

