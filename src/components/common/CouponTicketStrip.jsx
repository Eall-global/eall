import { useState, useEffect, useMemo } from "react";
import { FiCheck, FiCopy } from "react-icons/fi";
import {
  fetchCoupons,
  DEFAULT_COUPONS,
  filterCouponsForLocation,
} from "../../services/couponService";
import { useCountryOptional } from "../../context/CountryContext";
import { DEFAULT_LOCATIONS } from "../../config/locationsConfig";

/**
 * Shared hook that fetches active coupons once and resolves all values & descriptions
 * into the active country's currency (KES, XOF, AED, SAR, etc.).
 */
// eslint-disable-next-line react-refresh/only-export-components
export const useLocalizedCoupons = (overrideLocationConfig = null) => {
  const countryCtx = useCountryOptional();
  const activeLocation =
    overrideLocationConfig || countryCtx?.activeCountry || DEFAULT_LOCATIONS[0];
  const [rawCoupons, setRawCoupons] = useState(DEFAULT_COUPONS);

  useEffect(() => {
    let mounted = true;
    fetchCoupons()
      .then((list) => {
        if (mounted && Array.isArray(list) && list.length > 0) {
          setRawCoupons(list);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  return useMemo(
    () =>
      filterCouponsForLocation(rawCoupons, activeLocation, {
        activeOnly: true,
      }),
    [rawCoupons, activeLocation]
  );
};

/**
 * Frameless Floating Perforated Voucher Ticket in E-ALL Brand Theme
 * (Royal Sky Gradient + Crisp White Code Stub + Page-Matched Semicircular Notches).
 */
export const CouponTicketCard = ({
  coupon,
  copied,
  onCopy,
  accentVariant = "primary", // "primary" | "highlight"
  compact = false,
  surfaceBg = "bg-white",
}) => {
  if (!coupon) return null;

  const isHighlight =
    accentVariant === "highlight" || coupon.badgeLabel === "BEST VALUE";

  return (
    <button
      type="button"
      onClick={() => onCopy(coupon.code)}
      aria-label={`Copy coupon code ${coupon.code}: ${coupon.headline}, ${coupon.subtitle}`}
      className="group relative w-full text-left flex items-stretch overflow-hidden rounded-xl sm:rounded-2xl border border-sky-200/90 dark:border-sky-500/30 shadow-[0_1px_6px_-1px_rgba(3,105,161,0.12)] sm:shadow-[0_2px_10px_-2px_rgba(3,105,161,0.14)] hover:shadow-[0_6px_18px_-4px_rgba(3,105,161,0.22)] hover:border-sky-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 cursor-pointer select-none transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.995]"
    >
      {/* LEFT: E-ALL ROYAL SKY PROMOTIONAL OFFER BODY (Sleek ~54px ribbon on mobile | Full ticket on sm+) */}
      <div
        className={`relative flex-1 min-w-0 flex flex-col justify-center ${
          compact
            ? "px-3 py-2 sm:px-5 sm:py-3.5"
            : "px-3 py-2 sm:px-6 sm:py-4"
        } ${
          isHighlight
            ? "bg-gradient-to-r from-[#0369A1] via-[#0284C7] to-[#0EA5E9]"
            : "bg-gradient-to-r from-[#0B3B66] via-[#0369A1] to-[#0284C7]"
        } text-white`}
      >
        {/* Subtle geometric sheen */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              "radial-gradient(circle at 12% 18%, rgba(255,255,255,0.45), transparent 55%)",
          }}
        />

        <div className="relative z-10 min-w-0">
          {/* Desktop/Tablet (sm+): Stacked badge above headline */}
          {coupon.badgeLabel && (
            <span
              className={`hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase tracking-wider mb-1.5 shadow-2xs ${
                coupon.badgeLabel === "BEST VALUE"
                  ? "bg-gradient-to-r from-orange-500 to-amber-500 text-white"
                  : coupon.badgeLabel === "1ST ORDER"
                  ? "bg-orange-500 text-white"
                  : "bg-white/20 text-white border border-white/30"
              }`}
            >
              {coupon.badgeLabel}
            </span>
          )}

          {/* Mobile (< sm): Inline micro-badge + crisp headline on 1 compact line */}
          <div className="flex items-center gap-1.5 min-w-0">
            {coupon.badgeLabel && (
              <span
                className={`sm:hidden inline-flex items-center px-1.5 py-0.5 rounded-md text-[8px] font-black uppercase tracking-wider leading-none shrink-0 ${
                  coupon.badgeLabel === "BEST VALUE"
                    ? "bg-gradient-to-r from-orange-500 to-amber-500 text-white"
                    : coupon.badgeLabel === "1ST ORDER"
                    ? "bg-orange-500 text-white"
                    : "bg-white/20 text-white border border-white/30"
                }`}
              >
                {coupon.badgeLabel}
              </span>
            )}

            <p
              className={`font-black tracking-tight leading-none text-white truncate ${
                compact
                  ? "text-[13px] sm:text-lg"
                  : "text-[13.5px] sm:text-xl lg:text-[21px]"
              }`}
            >
              {coupon.headline}
            </p>
          </div>

          <p className="text-[10px] sm:text-xs text-sky-50/90 font-medium mt-0.5 sm:mt-1 leading-tight truncate">
            {coupon.subtitle}
          </p>
        </div>
      </div>

      {/* CENTER PERFORATED SEAM + PAGE-MATCHED SEMICIRCULAR TICKET NOTCHES */}
      <div
        aria-hidden="true"
        className="relative w-0 shrink-0 z-20 flex flex-col justify-between"
      >
        <span
          className={`absolute -top-1.5 -left-1.5 w-3 h-3 sm:-top-2.5 sm:-left-2 sm:w-4 sm:h-4 rounded-full border border-sky-200/90 dark:border-sky-500/30 ${surfaceBg}`}
        />
        <span className="absolute inset-y-2 sm:inset-y-2.5 -left-[0.5px] border-l-[1.5px] border-dashed border-sky-300/90" />
        <span
          className={`absolute -bottom-1.5 -left-1.5 w-3 h-3 sm:-bottom-2.5 sm:-left-2 sm:w-4 sm:h-4 rounded-full border border-sky-200/90 dark:border-sky-500/30 ${surfaceBg}`}
        />
      </div>

      {/* RIGHT: CRISP WHITE / ICE-SKY CODE STUB */}
      <div
        className={`relative shrink-0 flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2.5 ${
          compact
            ? "w-[98px] sm:w-auto sm:min-w-[168px] px-2 sm:px-4 py-1.5 sm:py-2.5"
            : "w-[102px] sm:w-auto sm:min-w-[190px] px-2.5 sm:px-5 py-1.5 sm:py-3"
        } transition-colors ${
          copied
            ? "bg-emerald-50"
            : "bg-[#F7FBFF] group-hover:bg-white"
        }`}
      >
        <span className="text-[7.5px] sm:text-[10px] font-extrabold uppercase tracking-wider sm:tracking-widest text-slate-500 whitespace-nowrap leading-none">
          {copied ? "COPIED" : "USE CODE:"}
        </span>

        <span
          className={`inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-0.5 sm:py-1.5 rounded-md sm:rounded-lg border sm:border-[1.5px] border-dashed font-mono font-black text-[10.5px] sm:text-sm tracking-wide transition-colors whitespace-nowrap ${
            copied
              ? "bg-emerald-600 border-emerald-600 text-white"
              : "bg-white border-sky-600/45 text-[#0B2240] group-hover:border-orange-500 group-hover:text-sky-900"
          }`}
        >
          {copied ? (
            <>
              <FiCheck className="text-xs shrink-0" />
              <span>{coupon.code}</span>
            </>
          ) : (
            <>
              <span>{coupon.code}</span>
              <FiCopy className="text-[10px] text-sky-600/80 hidden sm:inline shrink-0" />
            </>
          )}
        </span>
      </div>
    </button>
  );
};

/**
 * Frameless Interleaved Perforated Coupon Strip
 * Sits directly on the clean storefront canvas with zero heavy dark box:
 * - 1 single sleek floating ticket on mobile
 * - 2 side-by-side floating tickets on desktop
 */
const CouponTicketStrip = ({
  coupons = [],
  className = "",
  compact = false,
  surfaceBg = "bg-white",
}) => {
  const [copiedCode, setCopiedCode] = useState(null);

  if (!Array.isArray(coupons) || coupons.length === 0) return null;

  const visible = coupons.slice(0, 2);
  const isTwin = visible.length === 2;

  const handleCopy = (code) => {
    if (!code) return;
    navigator.clipboard?.writeText(code);
    setCopiedCode(code);
    window.setTimeout(() => {
      setCopiedCode((prev) => (prev === code ? null : prev));
    }, 2000);
  };

  return (
    <div
      className={`col-span-full ${className}`}
      role="region"
      aria-label="Active promotional voucher offers"
    >
      <div
        className={`grid gap-2.5 sm:gap-4 ${
          isTwin ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1"
        }`}
      >
        {visible.map((coupon, idx) => (
          <CouponTicketCard
            key={coupon.id || coupon.code}
            coupon={coupon}
            copied={copiedCode === coupon.code}
            onCopy={handleCopy}
            accentVariant={idx === 1 ? "highlight" : "primary"}
            compact={compact}
            surfaceBg={surfaceBg}
          />
        ))}
      </div>
    </div>
  );
};

export default CouponTicketStrip;
