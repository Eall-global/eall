/**
 * UAE TDRA 2G GSM Telecom Regulatory & Re-Export Restriction Helper
 *
 * In the UAE (AE), 2G GSM mobile networks are decommissioned by TDRA, so 2G-only
 * feature phones are stocked in Dubai HQ strictly for B2B re-export / international
 * wholesale (Africa, CIS, Asia) and cannot be used on domestic UAE SIM networks.
 * In destination markets where 2G is active (KE, SN, UG, CI, GH, etc.), they sell normally.
 */

const NON_PHONE_KEYWORDS =
  /\b(earbud|earphone|airpod|buds|tws|dub\b|watch|smartwatch|ring|ipad|tablet|galaxy\s*tab|charger|cable|case|adapter|speaker|headphone)/i;

const KNOWN_2G_SERIES_REGEX =
  /\b(hmd[-\s_]*(100|101|102|105|130|150)|nokia[-\s_]*(105|106|108|110|125|130|150)|nok[-\s_]*150)\b/i;

const KNOWN_4G_SERIES_REGEX =
  /\b(4g|5g|lte|volte|nokia[-\s_]*(215|220|225|235|2660|3210|5710|8210))\b/i;

/**
 * Determine whether a catalog product or stock item is a 2G-only phone
 * (respecting explicit admin override `uaeExportOnly: true | false` if set).
 */
export const is2GExportOnlyItem = (item) => {
  if (!item) return false;

  // 1. Explicit Admin Override in Firestore Stock Manager always wins
  if (item.uaeExportOnly === true) return true;
  if (item.uaeExportOnly === false) return false;

  // Check if any matched liveVariant has an explicit admin override
  if (item.liveVariants && typeof item.liveVariants === "object") {
    const variants = Object.values(item.liveVariants);
    if (variants.some((v) => v?.uaeExportOnly === true)) return true;
    if (variants.length > 0 && variants.every((v) => v?.uaeExportOnly === false)) {
      return false;
    }
  }

  const combinedText = [
    item.sku,
    item.activeStockSku,
    item.slug,
    item.name,
    item.activeStockName,
    item.model,
    item.subCategory,
    item.category,
  ]
    .filter(Boolean)
    .join(" ");

  if (NON_PHONE_KEYWORDS.test(combinedText)) {
    return false;
  }

  // 2. Explicit 4G / 5G / LTE capability -> legal for domestic UAE usage
  const connOpts = Array.isArray(item.connectivityOptions)
    ? item.connectivityOptions.map((c) => String(c).toUpperCase())
    : [];
  if (connOpts.some((c) => c.includes("4G") || c.includes("5G") || c.includes("3G"))) {
    return false;
  }

  const specConn = `${item.specifications?.connectivity || ""} ${
    item.specifications?.network || ""
  }`;
  if (KNOWN_4G_SERIES_REGEX.test(combinedText) || /\b(4g|5g|lte|volte)\b/i.test(specConn)) {
    return false;
  }

  // 3. Explicit 2G connectivity metadata
  if (connOpts.some((c) => c.includes("2G")) || /\b2g\b/i.test(specConn)) {
    return true;
  }

  // 4. Known 2G HMD / Nokia feature phone model families (including custom Excel SKUs like HMD-100-WEA)
  if (KNOWN_2G_SERIES_REGEX.test(combinedText)) {
    return true;
  }

  return false;
};

/**
 * Returns true ONLY when the active market is UAE (`AE`) AND the item is 2G / Export-Only.
 * In Kenya (`KE`), Senegal (`SN`), Uganda (`UG`), etc., returns false so local retail works normally.
 */
export const isExportOnlyForCountry = (item, countryCode = "AE") => {
  const code = String(countryCode || "AE").trim().toUpperCase();
  if (code !== "AE") return false;
  return is2GExportOnlyItem(item);
};

