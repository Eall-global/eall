/**
 * Live FX rate fetcher (AED base). Uses free no-key public APIs with a fallback.
 * Returns { rates: { KES: 35.1, ... }, source, fetchedAt }.
 */
const PROVIDERS = [
  {
    name: "open.er-api.com",
    url: "https://open.er-api.com/v6/latest/AED",
    parse: (j) => (j && j.result === "success" ? j.rates : null),
  },
  {
    name: "currency-api (jsDelivr)",
    url: "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/aed.json",
    parse: (j) => {
      if (!j || !j.aed) return null;
      const out = {};
      Object.entries(j.aed).forEach(([k, v]) => {
        out[k.toUpperCase()] = v;
      });
      return out;
    },
  },
];

export const fetchLiveAedRates = async () => {
  let lastErr = null;
  for (const p of PROVIDERS) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch(p.url, { signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`${p.name} HTTP ${res.status}`);
      const rates = p.parse(await res.json());
      if (rates && Number(rates.USD) > 0) {
        return { rates, source: p.name, fetchedAt: new Date().toISOString() };
      }
      throw new Error(`${p.name} returned no rates`);
    } catch (e) {
      lastErr = e;
    }
  }
  throw new Error(
    `Could not fetch live exchange rates (${lastErr?.message || "network error"}). Enter rates manually.`
  );
};

