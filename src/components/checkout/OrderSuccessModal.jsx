import { useNavigate } from "react-router-dom";
import {
  FiCheckCircle,
  FiX,
  FiCopy,
  FiPackage,
  FiArrowRight,
  FiMessageCircle,
  FiCreditCard,
} from "react-icons/fi";
import { useState } from "react";
import { WAVE_PAYMENT_CONFIG } from "../../constants/paymentConfig";
import { useCountry } from "../../context/CountryContext";
import { AedPrice } from "../common/AedSymbol";

const OrderSuccessModal = ({ order, onClose }) => {
  const [copied, setCopied] = useState(false);
  const navigate = useNavigate();
  const { activeCountry, countryPath } = useCountry();

  if (!order) return null;

  const handleCopyMerchantCode = () => {
    navigator.clipboard.writeText(WAVE_PAYMENT_CONFIG.merchantPhone);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const whatsappDigits = String(
    activeCountry?.whatsappDesk || "+971526073267"
  ).replace(/[^\d]/g, "");
  const whatsappHref = `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(
    `Hello E-ALL Team, my order reference is ${order.orderId} (${order.currency || activeCountry.currency} ${Number(order.total || 0).toLocaleString()}). Payment option: ${order.paymentMethodName}.`
  )}`;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 text-left">
      <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden border border-slate-200 animate-in fade-in zoom-in duration-200">
        {/* HEADER */}
        <div className="p-6 bg-linear-to-br from-emerald-600 via-teal-700 to-sky-900 text-white relative">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 p-2 text-white/70 hover:text-white rounded-xl hover:bg-white/10 transition cursor-pointer"
          >
            <FiX className="text-xl" />
          </button>

          <div className="flex items-center gap-3">
            <div className="p-3 bg-white/20 text-white rounded-2xl border border-white/30 shrink-0">
              <FiCheckCircle className="text-3xl" />
            </div>
            <div>
              <span className="text-[10px] font-extrabold uppercase bg-white/20 px-2.5 py-0.5 rounded-full text-white tracking-wider">
                Order Received
              </span>
              <h2 className="text-xl font-black text-white mt-1">
                Thank You for Your Order!
              </h2>
              <p className="text-xs text-emerald-100 font-mono">
                Order Ref: <strong>{order.orderId}</strong>
              </p>
            </div>
          </div>
        </div>

        {/* BODY */}
        <div className="p-6 space-y-4 text-xs">
          {/* WAVE TRANSFER INSTRUCTIONS CARD */}
          {order.paymentMethod === "wave" && (
            <div className="bg-sky-50 border border-sky-200 rounded-2xl p-4 space-y-3">
              <div className="flex justify-between items-center border-b border-sky-200/60 pb-2">
                <span className="font-bold text-sky-950 flex items-center gap-1.5 text-xs">
                  🌊 Wave Money Transfer Payment Details
                </span>
                <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-2 py-0.5 rounded-full">
                  Pending Transfer
                </span>
              </div>

              <div className="bg-white p-3 rounded-xl border border-sky-100 flex items-center justify-between">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">
                    Wave Merchant Phone
                  </span>
                  <span className="font-mono font-black text-slate-900 text-sm">
                    {WAVE_PAYMENT_CONFIG.merchantPhone}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyMerchantCode}
                  className="px-3 py-1.5 bg-sky-700 hover:bg-sky-800 text-white text-[10px] font-bold uppercase rounded-lg transition cursor-pointer flex items-center gap-1"
                >
                  <FiCopy />
                  <span>{copied ? "Copied!" : "Copy Number"}</span>
                </button>
              </div>

              <div className="text-[11px] text-slate-600 space-y-1 leading-relaxed">
                <p>
                  <strong>1.</strong> Open your Wave App on your phone.
                </p>
                <p>
                  <strong>2.</strong> Send{" "}
                  <strong>
                    <AedPrice amount={order.total} />
                  </strong>{" "}
                  to <strong>{WAVE_PAYMENT_CONFIG.merchantPhone}</strong>.
                </p>
                <p>
                  <strong>3.</strong> Include Note:{" "}
                  <strong className="font-mono text-sky-800">{order.orderId}</strong>.
                </p>
              </div>
            </div>
          )}

          {/* CARD ON DELIVERY / PAYMENT LINK HONEST CONFIRMATION */}
          {order.paymentMethod === "card" && (
            <div className="bg-sky-50 border border-sky-200 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-sky-950 flex items-center gap-1.5">
                  <FiCreditCard className="text-sky-700" />
                  <span>{order.paymentMethodName}</span>
                </span>
                <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-2 py-0.5 rounded-full">
                  Payable:{" "}
                  <AedPrice amount={order.total} />
                </span>
              </div>
              <p className="text-[11px] text-slate-700 leading-relaxed">
                {order.cardFulfillmentPreference === "payment_link"
                  ? "No card charge has been made yet. Our sales desk will send an official payment link to your WhatsApp / Email, or tap below to receive it immediately."
                  : "No online card charge was made — simply tap your Debit/Credit Card or Apple Pay on our courier's POS terminal upon delivery."}
              </p>
              {order.cardFulfillmentPreference === "payment_link" && (
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition"
                >
                  <FiMessageCircle />
                  <span>Request Official Payment Link on WhatsApp</span>
                </a>
              )}
            </div>
          )}

          {/* DIRECT BANK TRANSFER INSTRUCTIONS */}
          {order.paymentMethod === "wire" && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900">
                  Direct Bank Transfer ({activeCountry.legalEntityName})
                </span>
                <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-2 py-0.5 rounded-full">
                  Awaiting Wire
                </span>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Quote reference <strong className="font-mono text-slate-900">{order.orderId}</strong> on your bank transfer and share your transfer receipt with our sales desk for priority dispatch.
              </p>
              <a
                href={whatsappHref}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition"
              >
                <FiMessageCircle />
                <span>Get IBAN / Share Receipt on WhatsApp</span>
              </a>
            </div>
          )}

          {/* COD REMINDER */}
          {order.paymentMethod === "cod" && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-600 font-medium">
                Cash on Delivery — payable at doorstep:
              </span>
              <span className="font-mono font-black text-slate-900 text-xs">
                <AedPrice amount={order.total} />
              </span>
            </div>
          )}

          {/* ORDER ITEMS SUMMARY */}
          <div className="space-y-2">
            <h3 className="font-bold text-slate-900 text-xs border-b border-slate-100 pb-1">
              Order Items ({order.items?.length || 0})
            </h3>
            <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 pr-1">
              {order.items?.map((item, idx) => (
                <div
                  key={idx}
                  className="py-2 first:pt-0 flex justify-between items-center text-slate-700"
                >
                  <div className="truncate pr-2">
                    <span className="font-bold text-slate-900 block truncate">
                      {item.name}
                    </span>
                    <span className="text-[10.5px] text-slate-400 font-mono">
                      Qty: {item.quantity}
                    </span>
                  </div>
                  <span className="font-mono font-bold text-slate-900 shrink-0">
                    <AedPrice amount={item.price * item.quantity} />
                  </span>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-slate-200 flex justify-between items-center text-xs font-bold">
              <span>Grand Total</span>
              <span className="font-mono text-sky-800 text-sm font-black">
                <AedPrice amount={order.total} />
              </span>
            </div>
          </div>

          {/* FOOTER ACTIONS */}
          <div className="pt-2 space-y-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate(countryPath("/profile"));
              }}
              className="w-full py-3 px-4 bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold uppercase tracking-wider rounded-xl transition flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <FiPackage />
              <span>Track Order in Profile</span>
              <FiArrowRight />
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                navigate(countryPath("/products"));
              }}
              className="w-full py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold uppercase rounded-xl transition cursor-pointer"
            >
              Continue Shopping
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default OrderSuccessModal;
