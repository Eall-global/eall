import { useState, useMemo, useEffect } from "react";
import {
  FiRepeat,
  FiPlus,
  FiSearch,
  FiCheckCircle,
  FiTruck,
  FiPackage,
  FiClock,
  FiX,
  FiAlertCircle,
  FiArrowRight,
  FiTrash2,
  FiSend,
  FiDownload,
  FiEye,
  FiEdit2,
  FiChevronLeft,
  FiChevronRight,
  FiDollarSign,
} from "react-icons/fi";
import PortalKpiGrid from "./PortalKpiGrid";
import FxRatesModal from "./FxRatesModal";
import CountryFlag from "../common/CountryFlag";
import { useCountry } from "../../context/CountryContext";
import {
  getLocationStockEntry,
  getSupplyHubTotals,
} from "../../services/stockService";
import {
  createTransferRequest,
  approveTransferRequest,
  rejectTransferRequest,
  dispatchTransferShipment,
  receiveTransferShipment,
  updateReceivedTransferCharges,
  cancelTransferRequest,
} from "../../services/transferService";
import { convertAedToLocalPrice, convertUsdToLocalCost } from "../../config/locationsConfig";

const STATUS_BADGES = {
  "Pending Approval":
    "bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30",
  Approved:
    "bg-sky-50 dark:bg-sky-500/15 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-500/30",
  "In Transit":
    "bg-indigo-50 dark:bg-indigo-500/15 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30",
  Received:
    "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30",
  Rejected:
    "bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-500/30",
  Cancelled:
    "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700",
};

/** Freight in destination currency = USD freight x live/manual FX (pure FX, no retail uplift). */
const resolveFreightLocal = (trf, destLoc) => {
  const usd = Number(trf?.freightCostUsd) || 0;
  if (usd > 0) {
    const fx = Number(trf?.fxRateUsed) || Number(destLoc?.fxRateFromAed) || 1;
    return convertUsdToLocalCost(usd, { ...destLoc, fxRateFromAed: fx });
  }
  return Number(trf?.freightCostLocal) || 0;
};

const StockTransfersManagement = ({
  transfers = [],
  globalStock = [],
  activePortalLocation = "AE",
  currentUser,
  isAdmin = false,
  isHubManager = false,
  canSwitchLocations = false,
  prefillSku = null,
  onClearPrefill,
  onTransfersUpdated,
}) => {
  const { allLocations, supplyHubs, getLocationByCode } = useCountry();

  const [search, setSearch] = useState("");
  const [showFxModal, setShowFxModal] = useState(false);
  const [statusFilter, setStatusFilter] = useState("All");
  const [actionError, setActionError] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");
  const [busyId, setBusyId] = useState("");

  // Create Requisition Modal State
  const [showCreateModal, setShowCreateModal] = useState(Boolean(prefillSku));
  const [sourceHub, setSourceHub] = useState("AE");
  const [destinationCountry, setDestinationCountry] = useState(() => {
    if (!canSwitchLocations && activePortalLocation && activePortalLocation !== "ALL") {
      return activePortalLocation;
    }
    return activePortalLocation && !["ALL", "AE", "CN", "HK"].includes(activePortalLocation)
      ? activePortalLocation
      : "KE";
  });
  const [priority, setPriority] = useState("Normal");
  const [requestNotes, setRequestNotes] = useState("");
  const [skuSearch, setSkuSearch] = useState("");
  const [draftItems, setDraftItems] = useState(() => {
    if (!prefillSku) return [];
    return [
      {
        sku: prefillSku.sku,
        name: prefillSku.name,
        brand: prefillSku.brand,
        image: prefillSku.image || "/logo.png",
        requestedQty: 5,
        unitCostAed: Number(prefillSku.costPriceAed || prefillSku.costPrice || 0),
        unitPriceAed: Number(prefillSku.priceAed || prefillSku.price || 0),
      },
    ];
  });

  // Dispatch Modal State
  const [dispatchingTransfer, setDispatchingTransfer] = useState(null);
  const [carrier, setCarrier] = useState("DHL Express Air Cargo");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [freightCostUsd, setFreightCostUsd] = useState("120");
  const [dispatchNotes, setDispatchNotes] = useState("");

  // Receive & Landed Cost Modal State
  const [receivingTransfer, setReceivingTransfer] = useState(null);
  const [customsDutyLocal, setCustomsDutyLocal] = useState("0");
  const [localLogisticsLocal, setLocalLogisticsLocal] = useState("0");
  const [applyPriceUpdates, setApplyPriceUpdates] = useState(true);
  const [receiveNotes, setReceiveNotes] = useState("");
  const [receiveDraftLines, setReceiveDraftLines] = useState([]);

  // Right-Side Transfer Detail & Landed Cost Drawer State + Pagination
  const [viewingTransferId, setViewingTransferId] = useState(null);
  const [drawerSkuSearch, setDrawerSkuSearch] = useState("");
  const [editingCharges, setEditingCharges] = useState(false);
  const [editFreightUsd, setEditFreightUsd] = useState("0");
  const [editCustomsLocal, setEditCustomsLocal] = useState("0");
  const [editLogisticsLocal, setEditLogisticsLocal] = useState("0");

  const pageSize = 15;
  const pageFilterKey = `${activePortalLocation}|${statusFilter}|${search}`;
  const [pageState, setPageState] = useState({ key: pageFilterKey, page: 1 });
  const currentPage = pageState.key === pageFilterKey ? pageState.page : 1;
  const setCurrentPage = (p) => setPageState({ key: pageFilterKey, page: p });

  const viewingTransfer = useMemo(
    () =>
      (transfers || []).find((t) => t.transferId === viewingTransferId) || null,
    [transfers, viewingTransferId]
  );

  const openTransferDrawer = (trf) => {
    setViewingTransferId(trf.transferId);
    setDrawerSkuSearch("");
    setEditingCharges(false);
    setEditFreightUsd(String(Number(trf.freightCostUsd || 0)));
    setEditCustomsLocal(String(Number(trf.customsDutyLocal || 0)));
    setEditLogisticsLocal(String(Number(trf.localLogisticsLocal || 0)));
  };

  useEffect(() => {
    if (!viewingTransferId) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") setViewingTransferId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [viewingTransferId]);

  const handleSaveLandedCharges = async (e) => {
    e.preventDefault();
    if (!viewingTransfer) return;
    setActionError("");
    setActionSuccess("");
    setBusyId(viewingTransfer.transferId);
    try {
      const destCfg = getLocationByCode(viewingTransfer.destinationCountry);
      await updateReceivedTransferCharges(viewingTransfer.transferId, {
        freightCostUsd: Number(editFreightUsd) || 0,
        customsDutyLocal: Number(editCustomsLocal) || 0,
        localLogisticsLocal: Number(editLogisticsLocal) || 0,
        destinationConfig: destCfg,
        updatedBy: currentUser?.name || "Admin",
      });
      setEditingCharges(false);
      setActionSuccess(
        `Updated landed charges for ${viewingTransfer.transferId} and synced unit landed costs to [${destCfg.code}] Stock Manager.`
      );
      if (onTransfersUpdated) await onTransfersUpdated();
    } catch (err) {
      setActionError(err.message || "Could not update landed charges.");
    } finally {
      setBusyId("");
    }
  };

  const handleExportTransferCsv = (trf) => {
    if (!trf || !Array.isArray(trf.items) || trf.items.length === 0) return;
    const srcLoc = getLocationByCode(trf.sourceHub);
    const destLoc = getLocationByCode(trf.destinationCountry);
    const fx = Number(trf.fxRateUsed || destLoc.fxRateFromAed) || 1;
    const totalUnits =
      Number(trf.totalReceivedUnits || trf.totalDispatchedUnits || trf.totalRequestedUnits) || 1;
    const freightLocal =
      resolveFreightLocal(trf, destLoc);
    const totalOverhead =
      freightLocal + (Number(trf.customsDutyLocal) || 0) + (Number(trf.localLogisticsLocal) || 0);
    const overheadPerUnit = totalUnits > 0 ? totalOverhead / totalUnits : 0;

    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const headers = [
      "Transfer ID",
      "Route",
      "Status",
      "SKU",
      "Product Name",
      "Requested Qty",
      "Dispatched Qty",
      "Received Qty",
      `Hub Cost (${srcLoc.currency || "AED"})`,
      `FX Base (${destLoc.currency})`,
      `Charges / Unit (${destLoc.currency})`,
      `Unit Landed Cost (${destLoc.currency})`,
      `Dest Retail (${destLoc.currency})`,
      `Unit Margin (${destLoc.currency})`,
    ];
    const rows = trf.items.map((item) => {
      const hubCost = Number(item.unitCostAed || 0);
      const baseLocal = Math.round(hubCost * fx * 100) / 100;
      const landed =
        Number(item.landedCostLocal) > 0
          ? Number(item.landedCostLocal)
          : Math.round((baseLocal + overheadPerUnit) * 100) / 100;
      const retail = Number(item.appliedPriceLocal || item.targetPriceLocal || 0);
      const margin = retail > 0 && landed > 0 ? Math.round((retail - landed) * 100) / 100 : "";
      return [
        trf.transferId,
        `${trf.sourceHub} -> ${trf.destinationCountry}`,
        trf.status,
        item.sku,
        item.name,
        Number(item.requestedQty || 0),
        Number(item.dispatchedQty || 0),
        Number(item.receivedQty || 0),
        hubCost,
        baseLocal,
        Math.round(overheadPerUnit * 100) / 100,
        landed,
        retail || "",
        margin,
      ];
    });
    const csv = [headers, ...rows].map((r) => r.map(esc).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${trf.transferId}-landed-breakdown.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const locationOptions = useMemo(
    () => allLocations.filter((l) => l.isActive !== false),
    [allLocations]
  );

  const hubOptions = useMemo(
    () =>
      supplyHubs.length > 0
        ? supplyHubs
        : allLocations.filter((l) => ["AE", "CN", "HK"].includes(l.code)),
    [supplyHubs, allLocations]
  );

  // Scoped transfers (country staff see transfers involving their assigned country; admins see all or active location)
  const scopedTransfers = useMemo(() => {
    return (transfers || []).filter((t) => {
      if (activePortalLocation && activePortalLocation !== "ALL") {
        const matchesRoute =
          t.sourceHub === activePortalLocation ||
          t.destinationCountry === activePortalLocation;
        if (!matchesRoute) return false;
      }
      if (statusFilter !== "All" && t.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase().trim();
        const hit =
          (t.transferId || "").toLowerCase().includes(q) ||
          (t.sourceHub || "").toLowerCase().includes(q) ||
          (t.destinationCountry || "").toLowerCase().includes(q) ||
          (t.trackingNumber || "").toLowerCase().includes(q) ||
          (t.requestedBy || "").toLowerCase().includes(q) ||
          (t.items || []).some(
            (i) =>
              (i.sku || "").toLowerCase().includes(q) ||
              (i.name || "").toLowerCase().includes(q)
          );
        if (!hit) return false;
      }
      return true;
    });
  }, [transfers, activePortalLocation, statusFilter, search]);

  // KPI metrics
  const kpiItems = useMemo(() => {
    const pending = scopedTransfers.filter((t) => t.status === "Pending Approval").length;
    const inTransit = scopedTransfers.filter((t) => t.status === "In Transit");
    const unitsInTransit = inTransit.reduce(
      (s, t) => s + Number(t.totalDispatchedUnits || t.totalRequestedUnits || 0),
      0
    );
    const received = scopedTransfers.filter((t) => t.status === "Received").length;

    return [
      {
        label: "Pending Approval",
        value: pending,
        icon: FiClock,
        tone: pending > 0 ? "amber" : "slate",
        sub: "Awaiting supply hub review",
      },
      {
        label: "Shipments In Transit",
        value: inTransit.length,
        icon: FiTruck,
        tone: "sky",
        sub: "Dispatched from AE / CN / HK",
      },
      {
        label: "Units In Transit",
        value: unitsInTransit.toLocaleString(),
        icon: FiPackage,
        tone: "indigo",
        sub: "Pending branch verification",
      },
      {
        label: "Completed Transfers",
        value: received,
        icon: FiCheckCircle,
        tone: "emerald",
        sub: "Stock live in destination hubs",
      },
    ];
  }, [scopedTransfers]);

  // SKU Picker matches for Create Requisition Modal
  const skuMatches = useMemo(() => {
    const q = skuSearch.trim().toLowerCase();
    const list = (globalStock || []).filter((item) => {
      if (!q) return getLocationStockEntry(item, sourceHub).quantity > 0;
      return (
        (item.name || "").toLowerCase().includes(q) ||
        (item.sku || "").toLowerCase().includes(q) ||
        (item.brand || "").toLowerCase().includes(q)
      );
    });
    return list
      .sort(
        (a, b) =>
          getLocationStockEntry(b, sourceHub).quantity -
          getLocationStockEntry(a, sourceHub).quantity
      )
      .slice(0, 12);
  }, [globalStock, skuSearch, sourceHub]);

  const handleAddDraftSku = (stockItem) => {
    setDraftItems((prev) => {
      const exists = prev.find((i) => i.sku === stockItem.sku);
      if (exists) {
        return prev.map((i) =>
          i.sku === stockItem.sku
            ? { ...i, requestedQty: i.requestedQty + 1 }
            : i
        );
      }
      return [
        ...prev,
        {
          sku: stockItem.sku,
          name: stockItem.name,
          brand: stockItem.brand,
          image: stockItem.image || "/logo.png",
          requestedQty: 5,
          unitCostAed: Number(stockItem.costPrice || 0),
          unitPriceAed: Number(stockItem.price || 0),
        },
      ];
    });
  };

  const handleSubmitCreate = async (e) => {
    e.preventDefault();
    setActionError("");
    setActionSuccess("");
    setBusyId("create");
    try {
      const rec = await createTransferRequest({
        sourceHub,
        destinationCountry,
        items: draftItems,
        requestedBy: currentUser?.name || "Staff",
        priority,
        notes: requestNotes,
      });
      setShowCreateModal(false);
      setDraftItems([]);
      setRequestNotes("");
      setSkuSearch("");
      if (onClearPrefill) onClearPrefill();
      setActionSuccess(
        `Transfer request ${rec.transferId} (${rec.sourceHub} → ${rec.destinationCountry}) created.`
      );
      if (onTransfersUpdated) await onTransfersUpdated();
    } catch (err) {
      setActionError(err.message || "Could not create transfer request.");
    } finally {
      setBusyId("");
    }
  };

  const handleApprove = async (transfer) => {
    setActionError("");
    setActionSuccess("");
    setBusyId(transfer.transferId);
    try {
      await approveTransferRequest(transfer.transferId, {
        approvedBy: currentUser?.name || "Admin",
      });
      setActionSuccess(`Approved ${transfer.transferId}. Ready for warehouse dispatch.`);
      if (onTransfersUpdated) await onTransfersUpdated();
    } catch (err) {
      setActionError(err.message || "Approval failed.");
    } finally {
      setBusyId("");
    }
  };

  const handleReject = async (transfer) => {
    const reason = window.prompt(`Reason for rejecting ${transfer.transferId}:`, "Insufficient hub allocation");
    if (reason === null) return;
    setActionError("");
    setActionSuccess("");
    setBusyId(transfer.transferId);
    try {
      await rejectTransferRequest(transfer.transferId, {
        rejectedBy: currentUser?.name || "Admin",
        reason,
      });
      setActionSuccess(`Rejected transfer ${transfer.transferId}.`);
      if (onTransfersUpdated) await onTransfersUpdated();
    } catch (err) {
      setActionError(err.message || "Rejection failed.");
    } finally {
      setBusyId("");
    }
  };

  const handleConfirmDispatch = async (e) => {
    e.preventDefault();
    if (!dispatchingTransfer) return;
    setActionError("");
    setActionSuccess("");
    setBusyId(dispatchingTransfer.transferId);
    try {
      await dispatchTransferShipment(dispatchingTransfer.transferId, {
        dispatchedBy: currentUser?.name || "Hub Manager",
        carrier,
        trackingNumber,
        freightCostUsd: Number(freightCostUsd) || 0,
        dispatchNotes,
      });
      setActionSuccess(
        `Dispatched ${dispatchingTransfer.transferId} from ${dispatchingTransfer.sourceHub} → ${dispatchingTransfer.destinationCountry}. Source stock deducted & marked In Transit.`
      );
      setDispatchingTransfer(null);
      setTrackingNumber("");
      setDispatchNotes("");
      if (onTransfersUpdated) await onTransfersUpdated();
    } catch (err) {
      setActionError(err.message || "Dispatch failed.");
    } finally {
      setBusyId("");
    }
  };

  const openReceiveModal = (transfer) => {
    const destCfg = getLocationByCode(transfer.destinationCountry);
    setReceivingTransfer(transfer);
    setCustomsDutyLocal("0");
    setLocalLogisticsLocal("0");
    setApplyPriceUpdates(true);
    setReceiveNotes("");
    setReceiveDraftLines(
      (transfer.items || []).map((item) => {
        const liveStockDoc = (globalStock || []).find(
          (s) => String(s.sku || "").toUpperCase() === String(item.sku || "").toUpperCase()
        );
        const existingDestPrice = liveStockDoc
          ? getLocationStockEntry(liveStockDoc, transfer.destinationCountry).priceLocal
          : 0;
        const refAed = Number(liveStockDoc?.price || item.unitPriceAed || 0);
        const baseCostAed = Number(item.unitCostAed || liveStockDoc?.costPrice || 0);
        const autoLocalPrice =
          existingDestPrice > 0
            ? existingDestPrice
            : convertAedToLocalPrice(refAed, destCfg, item.targetPriceLocal || 0);
        return {
          sku: item.sku,
          name: item.name,
          baseCostAed,
          dispatchedQty: Number(item.dispatchedQty || item.approvedQty || item.requestedQty || 0),
          receivedQty: Number(item.dispatchedQty || item.approvedQty || item.requestedQty || 0),
          priceLocal: autoLocalPrice,
        };
      })
    );
  };

  const handleConfirmReceive = async (e) => {
    e.preventDefault();
    if (!receivingTransfer) return;
    setActionError("");
    setActionSuccess("");
    setBusyId(receivingTransfer.transferId);
    try {
      const destCfg = getLocationByCode(receivingTransfer.destinationCountry);
      await receiveTransferShipment(receivingTransfer.transferId, {
        receivedBy: currentUser?.name || "Branch Staff",
        receivedItems: receiveDraftLines,
        destinationConfig: destCfg,
        customsDutyLocal: Number(customsDutyLocal) || 0,
        localLogisticsLocal: Number(localLogisticsLocal) || 0,
        applyPriceUpdates,
        receiveNotes,
      });
      setActionSuccess(
        `Received ${receivingTransfer.transferId} into ${destCfg.flag} ${destCfg.hubName}! Local stock & ${destCfg.currency} storefront prices are now LIVE.`
      );
      setReceivingTransfer(null);
      if (onTransfersUpdated) await onTransfersUpdated();
    } catch (err) {
      setActionError(err.message || "Receiving failed.");
    } finally {
      setBusyId("");
    }
  };

  const handleCancel = async (transfer) => {
    if (
      !window.confirm(
        `Cancel transfer ${transfer.transferId}? ${
          transfer.status === "In Transit"
            ? `Dispatched stock will be returned to [${transfer.sourceHub}].`
            : ""
        }`
      )
    ) {
      return;
    }
    setActionError("");
    setActionSuccess("");
    setBusyId(transfer.transferId);
    try {
      await cancelTransferRequest(transfer.transferId, {
        cancelledBy: currentUser?.name || "Admin",
        reason: "Cancelled in Portal",
      });
      setActionSuccess(`Cancelled ${transfer.transferId}.`);
      if (onTransfersUpdated) await onTransfersUpdated();
    } catch (err) {
      setActionError(err.message || "Cancel failed.");
    } finally {
      setBusyId("");
    }
  };

  const canApproveOrDispatch = (transfer) => {
    if (isAdmin || isHubManager) return true;
    return activePortalLocation === transfer.sourceHub;
  };

  const canReceive = (transfer) => {
    if (isAdmin) return true;
    return activePortalLocation === transfer.destinationCountry;
  };

  return (
    <div className="space-y-5 text-left">
      <PortalKpiGrid items={kpiItems} />

      {/* Notices */}
      {actionError && (
        <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-200 text-xs font-semibold flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <FiAlertCircle className="shrink-0 text-base" />
            {actionError}
          </span>
          <button type="button" onClick={() => setActionError("")} className="cursor-pointer">
            <FiX />
          </button>
        </div>
      )}

      {actionSuccess && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <FiCheckCircle className="shrink-0 text-base" />
            {actionSuccess}
          </span>
          <button type="button" onClick={() => setActionSuccess("")} className="cursor-pointer">
            <FiX />
          </button>
        </div>
      )}

      {/* Toolbar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Transfer ID, SKU, AWB, country..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-xs text-slate-900 dark:text-white outline-none focus:border-sky-600"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {["All", "Pending Approval", "Approved", "In Transit", "Received", "Rejected"].map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                    statusFilter === st
                      ? "bg-slate-900 dark:bg-sky-600 text-white"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                  }`}
                >
                  {st}
                </button>
              )
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setShowFxModal(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-extrabold hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
        >
          <FiDollarSign className="text-sm" />
          <span>FX Rates</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActionError("");
            setShowCreateModal(true);
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-extrabold shadow-xs transition cursor-pointer shrink-0"
        >
          <FiPlus className="text-sm" />
          <span>New Transfer Request</span>
        </button>
        </div>
      </div>

      {showFxModal && <FxRatesModal onClose={() => setShowFxModal(false)} />}

      {/* Transfers List */}
      {scopedTransfers.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-12 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto text-2xl">
            <FiRepeat />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            No inter-hub stock transfers yet
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Country branches (Kenya, Senegal, Uganda, Ghana, Côte d&apos;Ivoire, Saudi Arabia) can
            submit stock requisitions from <strong>Dubai (AE)</strong>,{" "}
            <strong>China (CN)</strong>, or <strong>Hong Kong (HK)</strong> supply hubs here.
          </p>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold transition cursor-pointer"
          >
            <FiPlus /> Create First Transfer Request
          </button>
        </div>
      ) : (() => {
        const totalPages = Math.max(1, Math.ceil(scopedTransfers.length / pageSize));
        const safePage = Math.min(currentPage, totalPages);
        const pageSlice = scopedTransfers.slice(
          (safePage - 1) * pageSize,
          safePage * pageSize
        );

        return (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/90 dark:bg-slate-800/70 border-b border-slate-200/80 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-[10.5px] font-bold uppercase tracking-wider">
                    <th className="py-3.5 px-4">Transfer # &amp; Date</th>
                    <th className="py-3.5 px-3">Route</th>
                    <th className="py-3.5 px-3">SKUs &amp; Carrier</th>
                    <th className="py-3.5 px-3 text-center">Units</th>
                    <th className="py-3.5 px-3 text-right">Added Charges</th>
                    <th className="py-3.5 px-3 text-center">Status</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-slate-700 dark:text-slate-300 font-medium">
                  {pageSlice.map((trf) => {
                    const destLoc = getLocationByCode(trf.destinationCountry);
                    const badgeCls =
                      STATUS_BADGES[trf.status] || STATUS_BADGES["Pending Approval"];
                    const isBusy = busyId === trf.transferId;
                    const isViewing = viewingTransferId === trf.transferId;
                    const itemsCount = (trf.items || []).length || Number(trf.skuCount || 0);
                    const firstItem = trf.items?.[0];

                    const totalUnits =
                      trf.status === "Received"
                        ? Number(trf.totalReceivedUnits || trf.totalDispatchedUnits || trf.totalRequestedUnits || 0)
                        : trf.status === "In Transit"
                        ? Number(trf.totalDispatchedUnits || trf.totalRequestedUnits || 0)
                        : Number(trf.totalRequestedUnits || 0);

                    const freightLocal =
                      resolveFreightLocal(trf, destLoc);
                    const totalAddedLocal =
                      freightLocal +
                      (Number(trf.customsDutyLocal) || 0) +
                      (Number(trf.localLogisticsLocal) || 0);

                    const formattedDate = new Date(trf.createdAt).toLocaleDateString(
                      "en-US",
                      { year: "numeric", month: "short", day: "numeric" }
                    );

                    return (
                      <tr
                        key={trf.transferId}
                        onClick={() => openTransferDrawer(trf)}
                        className={`cursor-pointer transition-colors ${
                          isViewing
                            ? "bg-sky-50/70 dark:bg-sky-500/10"
                            : "hover:bg-slate-50/80 dark:hover:bg-slate-800/60"
                        }`}
                      >
                        {/* 1. Transfer # & Date */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-black text-slate-900 dark:text-white">
                              {trf.transferId}
                            </span>
                            {trf.priority === "Urgent" && (
                              <span className="text-[9px] font-black uppercase px-1.5 py-0.2 rounded bg-rose-100 text-rose-700">
                                Urgent
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-400 dark:text-slate-500 block mt-0.5">
                            {formattedDate} · {trf.requestedBy || "Admin"}
                          </span>
                        </td>

                        {/* 2. Route */}
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-800 dark:text-slate-200">
                            <CountryFlag code={trf.sourceHub} size="xs" />
                            <span>{trf.sourceHub}</span>
                            <FiArrowRight className="text-sky-600 text-[11px]" />
                            <CountryFlag code={trf.destinationCountry} size="xs" />
                            <span>
                              {trf.destinationCountry} ({destLoc.currency})
                            </span>
                          </div>
                        </td>

                        {/* 3. SKUs & Carrier */}
                        <td className="py-3.5 px-3">
                          {firstItem ? (
                            <div className="max-w-[230px]">
                              <span className="font-bold text-slate-900 dark:text-white block truncate">
                                {firstItem.name}
                              </span>
                              <div className="flex items-center gap-2 text-[10.5px] mt-0.5">
                                {itemsCount > 1 ? (
                                  <span className="text-sky-600 dark:text-sky-400 font-bold">
                                    +{itemsCount - 1} more SKU{itemsCount - 1 === 1 ? "" : "s"}
                                  </span>
                                ) : (
                                  <span className="font-mono text-slate-400">
                                    {firstItem.sku}
                                  </span>
                                )}
                                {trf.carrier && (
                                  <span className="text-slate-400 truncate">
                                    · {trf.carrier}
                                  </span>
                                )}
                              </div>
                            </div>
                          ) : (
                            <div>
                              <span className="font-semibold text-slate-600 dark:text-slate-300 block">
                                {itemsCount > 0
                                  ? `${itemsCount} SKU${itemsCount === 1 ? "" : "s"} (Summary)`
                                  : "Audit Summary"}
                              </span>
                              {trf.carrier && (
                                <span className="text-[10.5px] text-slate-400 block">
                                  {trf.carrier}
                                  {trf.trackingNumber ? ` · ${trf.trackingNumber}` : ""}
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        {/* 4. Units */}
                        <td className="py-3.5 px-3 text-center font-mono whitespace-nowrap">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-black bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200/80 dark:border-slate-700">
                            {totalUnits.toLocaleString()} pcs
                          </span>
                        </td>

                        {/* 5. Added Charges (Freight + Customs + Clearance) */}
                        <td className="py-3.5 px-3 text-right font-mono whitespace-nowrap">
                          {totalAddedLocal > 0 ? (
                            <div>
                              <span className="font-bold text-amber-700 dark:text-amber-300 block">
                                +{destLoc.currencySymbol}{" "}
                                {Math.round(totalAddedLocal).toLocaleString()}
                              </span>
                              {totalUnits > 0 && (
                                <span className="text-[10px] text-slate-400 block">
                                  +{destLoc.currencySymbol}{" "}
                                  {(totalAddedLocal / totalUnits).toFixed(
                                    destLoc.decimals === 0 ? 1 : 2
                                  )}
                                  /pc
                                </span>
                              )}
                            </div>
                          ) : trf.status === "Received" ? (
                            <span className="text-[11px] text-slate-400 font-sans">
                              0 added
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400 font-sans">
                              —
                            </span>
                          )}
                        </td>

                        {/* 6. Status */}
                        <td className="py-3.5 px-3 text-center whitespace-nowrap">
                          <span
                            className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border ${badgeCls}`}
                          >
                            {trf.status}
                          </span>
                        </td>

                        {/* 7. Contextual Stage Action + View Drawer */}
                        <td
                          className="py-3.5 px-4 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {trf.status === "Pending Approval" &&
                              canApproveOrDispatch(trf) && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setDispatchingTransfer(trf)}
                                  className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold transition cursor-pointer disabled:opacity-50"
                                >
                                  Dispatch
                                </button>
                              )}

                            {trf.status === "Approved" && canApproveOrDispatch(trf) && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setDispatchingTransfer(trf)}
                                className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold transition cursor-pointer disabled:opacity-50"
                              >
                                Dispatch
                              </button>
                            )}

                            {trf.status === "In Transit" && canReceive(trf) && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => openReceiveModal(trf)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition cursor-pointer disabled:opacity-50"
                              >
                                Receive
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => openTransferDrawer(trf)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-500/15 text-slate-700 dark:text-slate-200 hover:text-sky-700 dark:hover:text-sky-300 text-[11px] font-bold transition cursor-pointer"
                              title="Open Transfer & Landed Cost Drawer"
                            >
                              <FiEye className="text-xs" />
                              <span className="hidden xl:inline">Details</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer (Scales cleanly to 100+ transfer entries) */}
            {totalPages > 1 && (
              <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
                <span>
                  Showing{" "}
                  <strong className="text-slate-900 dark:text-white font-mono">
                    {(safePage - 1) * pageSize + 1}–
                    {Math.min(safePage * pageSize, scopedTransfers.length)}
                  </strong>{" "}
                  of{" "}
                  <strong className="text-slate-900 dark:text-white font-mono">
                    {scopedTransfers.length}
                  </strong>{" "}
                  transfers
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage === 1}
                    onClick={() => setCurrentPage(safePage - 1)}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    <FiChevronLeft />
                  </button>
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200 px-2">
                    {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage === totalPages}
                    onClick={() => setCurrentPage(safePage + 1)}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                  >
                    <FiChevronRight />
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* ===================================================================== */}
      {/* MODAL 1: CREATE INTER-HUB STOCK REQUISITION                           */}
      {/* ===================================================================== */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 w-full max-w-3xl shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4 my-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                  New Inter-Hub Stock Transfer Request
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Request stock transfer from Tier-1 Global Supply Hubs (Dubai AE, China CN, Hong Kong HK)
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowCreateModal(false);
                  if (onClearPrefill) onClearPrefill();
                }}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-xl cursor-pointer"
              >
                <FiX className="text-lg" />
              </button>
            </div>

            <form onSubmit={handleSubmitCreate} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold uppercase text-[10px] text-slate-500 mb-1">
                    Source Supply Hub *
                  </label>
                  <select
                    value={sourceHub}
                    onChange={(e) => setSourceHub(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold text-slate-900 dark:text-white"
                  >
                    {hubOptions.map((h) => (
                      <option key={h.code} value={h.code}>
                        {h.flag} {h.hubName} ({h.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold uppercase text-[10px] text-slate-500 mb-1">
                    Destination Country Hub *
                  </label>
                  <select
                    value={destinationCountry}
                    disabled={!canSwitchLocations}
                    onChange={(e) => setDestinationCountry(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold text-slate-900 dark:text-white disabled:opacity-60"
                  >
                    {locationOptions.map((loc) => (
                      <option key={loc.code} value={loc.code}>
                        {loc.flag} {loc.name} — {loc.hubName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold uppercase text-[10px] text-slate-500 mb-1">
                    Dispatch Priority
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold text-slate-900 dark:text-white"
                  >
                    <option value="Normal">Normal Consolidation</option>
                    <option value="Urgent">Urgent Air Cargo (24–48h)</option>
                  </select>
                </div>
              </div>

              {/* Live Hub Stock Picker */}
              <div className="space-y-2">
                <label className="block font-bold uppercase text-[10px] text-slate-500">
                  Add SKUs (Showing Live Supply Hub Availability: AE · CN · HK)
                </label>
                <div className="relative">
                  <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={skuSearch}
                    onChange={(e) => setSkuSearch(e.target.value)}
                    placeholder="Search iPhone, Galaxy, HMD, Nokia, SKU..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-sky-600"
                  />
                </div>

                <div className="max-h-44 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                  {skuMatches.length === 0 ? (
                    <div className="p-4 text-center text-slate-400">
                      No matching SKUs found. Type a model name or SKU above.
                    </div>
                  ) : (
                    skuMatches.map((item) => {
                      const hubs = getSupplyHubTotals(item);
                      const srcAvail = getLocationStockEntry(item, sourceHub).quantity;
                      return (
                        <div
                          key={item.sku}
                          className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 dark:text-white truncate">
                              {item.name}
                            </p>
                            <div className="flex items-center gap-2 text-[10.5px] font-mono text-slate-500">
                              <span>{item.sku}</span>
                              <span className="px-1.5 py-0.2 rounded bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 font-bold">
                                🇦🇪 AE: {hubs.AE} · 🇨🇳 CN: {hubs.CN} · 🇭🇰 HK: {hubs.HK}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleAddDraftSku(item)}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer transition ${
                              srcAvail > 0
                                ? "bg-sky-700 hover:bg-sky-800 text-white"
                                : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300"
                            }`}
                          >
                            + Add
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Selected Line Items */}
              {draftItems.length > 0 && (
                <div className="bg-slate-50 dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                  <p className="text-[10.5px] font-extrabold uppercase text-slate-500">
                    Transfer Cart ({draftItems.length} SKU{draftItems.length === 1 ? "" : "s"} /{" "}
                    {draftItems
                      .reduce((s, i) => s + Number(i.requestedQty || 0), 0)
                      .toLocaleString()}{" "}
                    units)
                  </p>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                    {draftItems.map((item) => {
                      const liveDoc = (globalStock || []).find(
                        (s) => String(s.sku || "").toUpperCase() === String(item.sku || "").toUpperCase()
                      );
                      const srcAvail = liveDoc
                        ? getLocationStockEntry(liveDoc, sourceHub).quantity
                        : 0;
                      const exceedsHub = Number(item.requestedQty || 0) > srcAvail;
                      return (
                        <div
                          key={item.sku}
                          className={`flex items-center justify-between gap-2 bg-white dark:bg-slate-900 p-2 rounded-xl border ${
                            exceedsHub
                              ? "border-amber-300 dark:border-amber-500/40"
                              : "border-slate-200/80 dark:border-slate-800"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-bold text-slate-900 dark:text-white truncate">
                              {item.name}
                            </p>
                            <div className="flex items-center gap-2 text-[10px] font-mono">
                              <span className="text-slate-400">{item.sku}</span>
                              <span
                                className={
                                  exceedsHub
                                    ? "text-amber-600 dark:text-amber-400 font-bold"
                                    : "text-slate-400"
                                }
                              >
                                {sourceHub} avail: {srcAvail.toLocaleString()}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <label className="text-[10px] text-slate-400">Qty:</label>
                            <input
                              type="number"
                              min="1"
                              value={item.requestedQty}
                              onChange={(e) =>
                                setDraftItems((prev) =>
                                  prev.map((x) =>
                                    x.sku === item.sku
                                      ? {
                                          ...x,
                                          requestedQty: Math.max(
                                            1,
                                            parseInt(e.target.value, 10) || 1
                                          ),
                                        }
                                      : x
                                  )
                                )
                              }
                              className="w-24 p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold text-center text-slate-900 dark:text-white"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setDraftItems((prev) =>
                                  prev.filter((x) => x.sku !== item.sku)
                                )
                              }
                              className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <FiTrash2 />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="block font-bold uppercase text-[10px] text-slate-500 mb-1">
                  Shipping / Allocation Notes
                </label>
                <input
                  type="text"
                  value={requestNotes}
                  onChange={(e) => setRequestNotes(e.target.value)}
                  placeholder="e.g. Urgent Nairobi showroom replenishment — prefer sealed ME/Global spec"
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateModal(false);
                    if (onClearPrefill) onClearPrefill();
                  }}
                  className="px-4 py-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={draftItems.length === 0 || busyId === "create"}
                  className="px-5 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-40 text-white font-extrabold cursor-pointer transition"
                >
                  {busyId === "create" ? "Submitting..." : "Submit Transfer Requisition"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: DISPATCH SHIPMENT FROM SUPPLY HUB                            */}
      {/* ===================================================================== */}
      {dispatchingTransfer && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 w-full max-w-md shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Dispatch {dispatchingTransfer.transferId}
                </h3>
                <p className="text-xs text-slate-500">
                  Deducts stock from [{dispatchingTransfer.sourceHub}] and moves to In-Transit for [
                  {dispatchingTransfer.destinationCountry}]
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDispatchingTransfer(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <FiX />
              </button>
            </div>

            <form onSubmit={handleConfirmDispatch} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold uppercase text-[10px] text-slate-500 mb-1">
                  Freight Carrier / Airline *
                </label>
                <input
                  type="text"
                  required
                  value={carrier}
                  onChange={(e) => setCarrier(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold uppercase text-[10px] text-slate-500 mb-1">
                    AWB / Tracking Number
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. AWB-176-904218"
                    value={trackingNumber}
                    onChange={(e) => setTrackingNumber(e.target.value.toUpperCase())}
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase text-[10px] text-slate-500 mb-1">
                    Freight Cost (USD)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={freightCostUsd}
                    onChange={(e) => setFreightCostUsd(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold uppercase text-[10px] text-slate-500 mb-1">
                  Dispatch Remarks
                </label>
                <input
                  type="text"
                  placeholder="Carton count, seal number, flight details..."
                  value={dispatchNotes}
                  onChange={(e) => setDispatchNotes(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setDispatchingTransfer(null)}
                  className="px-4 py-2 rounded-xl text-slate-600 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={Boolean(busyId)}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold cursor-pointer"
                >
                  Confirm Dispatch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 3: RECEIVE GOODS, LANDED COST & PUSH LIVE TO COUNTRY STOREFRONT */}
      {/* ===================================================================== */}
      {receivingTransfer && (() => {
        const destCfg = getLocationByCode(receivingTransfer.destinationCountry);
        const totalRecvUnits = receiveDraftLines.reduce(
          (s, l) => s + Number(l.receivedQty || 0),
          0
        );
        const freightLocal = convertUsdToLocalCost(
          Number(receivingTransfer.freightCostUsd) || 0,
          destCfg
        );
        const sharedOverheadPerUnit =
          totalRecvUnits > 0
            ? (freightLocal +
                (Number(customsDutyLocal) || 0) +
                (Number(localLogisticsLocal) || 0)) /
              totalRecvUnits
            : 0;
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 w-full max-w-3xl shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4 my-6">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <span>Receive {receivingTransfer.transferId} into</span>
                    <CountryFlag code={destCfg.code} size="sm" />
                    <span>{destCfg.hubName}</span>
                  </h3>
                  <p className="text-xs text-slate-500">
                    Confirm arrived units, enter local customs duty &amp; set {destCfg.currency} retail prices
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReceivingTransfer(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <FiX />
                </button>
              </div>

              <form onSubmit={handleConfirmReceive} className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold uppercase text-[10px] text-slate-500 mb-1">
                      Import Customs Duty ({destCfg.currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={customsDutyLocal}
                      onChange={(e) => setCustomsDutyLocal(e.target.value)}
                      className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold uppercase text-[10px] text-slate-500 mb-1">
                      Local Port Clearance &amp; Delivery ({destCfg.currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={localLogisticsLocal}
                      onChange={(e) => setLocalLogisticsLocal(e.target.value)}
                      className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono font-bold text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden max-h-64 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/80 text-[10px] uppercase text-slate-500 sticky top-0 z-10">
                      <tr>
                        <th className="p-2.5 text-left">SKU / Item</th>
                        <th className="p-2.5 text-center">Shipped</th>
                        <th className="p-2.5 text-center">Received Qty</th>
                        <th className="p-2.5 text-right">
                          Est. Landed ({destCfg.currency})
                        </th>
                        <th className="p-2.5 text-right">
                          {destCfg.shortName} Retail ({destCfg.currency})
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {receiveDraftLines.map((line) => {
                        const baseLocal =
                          Number(line.baseCostAed || 0) *
                          (Number(destCfg.fxRateFromAed) || 1);
                        const estLanded = Math.round(
                          baseLocal + sharedOverheadPerUnit
                        );
                        return (
                          <tr key={line.sku}>
                            <td className="p-2.5">
                              <p className="font-bold text-slate-900 dark:text-white">
                                {line.name}
                              </p>
                              <span className="font-mono text-[10px] text-slate-400">
                                {line.sku}
                              </span>
                            </td>
                            <td className="p-2.5 text-center font-mono text-slate-500">
                              {Number(line.dispatchedQty || 0).toLocaleString()}
                            </td>
                            <td className="p-2.5 text-center">
                              <input
                                type="number"
                                min="0"
                                value={line.receivedQty}
                                onChange={(e) =>
                                  setReceiveDraftLines((prev) =>
                                    prev.map((x) =>
                                      x.sku === line.sku
                                        ? {
                                            ...x,
                                            receivedQty: Math.max(
                                              0,
                                              parseInt(e.target.value, 10) || 0
                                            ),
                                          }
                                        : x
                                    )
                                  )
                                }
                                className="w-24 p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold text-center"
                              />
                            </td>
                            <td className="p-2.5 text-right font-mono text-slate-500 dark:text-slate-400">
                              {estLanded > 0
                                ? `${destCfg.currencySymbol} ${estLanded.toLocaleString()}`
                                : "—"}
                            </td>
                            <td className="p-2.5 text-right">
                              <input
                                type="number"
                                min="0"
                                value={line.priceLocal}
                                onChange={(e) =>
                                  setReceiveDraftLines((prev) =>
                                    prev.map((x) =>
                                      x.sku === line.sku
                                        ? {
                                            ...x,
                                            priceLocal: Math.max(
                                              0,
                                              Number(e.target.value) || 0
                                            ),
                                          }
                                        : x
                                    )
                                  )
                                }
                                className="w-28 p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold text-right text-emerald-700 dark:text-emerald-400"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <label className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyPriceUpdates}
                    onChange={(e) => setApplyPriceUpdates(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600"
                  />
                  <span>
                    Publish local {destCfg.currency} selling prices immediately to{" "}
                    <strong className="font-mono">/{destCfg.slug}</strong> storefront
                  </span>
                </label>

                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setReceivingTransfer(null)}
                    className="px-4 py-2 rounded-xl text-slate-600 font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={Boolean(busyId)}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold cursor-pointer"
                  >
                    Confirm Receipt &amp; Push Stock Live
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* ===================================================================== */}
      {/* RIGHT-SIDE TRANSFER DETAILS, LANDED COST & RETAIL CALCULATION DRAWER  */}
      {/* ===================================================================== */}
      {viewingTransfer &&
        (() => {
          const srcLoc = getLocationByCode(viewingTransfer.sourceHub);
          const destLoc = getLocationByCode(viewingTransfer.destinationCountry);
          const badgeCls =
            STATUS_BADGES[viewingTransfer.status] || STATUS_BADGES["Pending Approval"];
          const isBusy = busyId === viewingTransfer.transferId;
          const allItems = viewingTransfer.items || [];
          const q = drawerSkuSearch.trim().toLowerCase();
          const visibleItems = q
            ? allItems.filter(
                (i) =>
                  (i.name || "").toLowerCase().includes(q) ||
                  (i.sku || "").toLowerCase().includes(q)
              )
            : allItems;

          const fxRate =
            Number(viewingTransfer.fxRateUsed || destLoc.fxRateFromAed) || 1;
          const freightUsd = Number(viewingTransfer.freightCostUsd || 0);
          const freightLocal =
            resolveFreightLocal(viewingTransfer, destLoc);
          const customsLocal = Number(viewingTransfer.customsDutyLocal || 0);
          const clearanceLocal = Number(viewingTransfer.localLogisticsLocal || 0);
          const totalAddedLocal = freightLocal + customsLocal + clearanceLocal;

          const activeUnits =
            viewingTransfer.status === "Received"
              ? Number(
                  viewingTransfer.totalReceivedUnits ||
                    viewingTransfer.totalDispatchedUnits ||
                    viewingTransfer.totalRequestedUnits ||
                    0
                )
              : Number(
                  viewingTransfer.totalDispatchedUnits ||
                    viewingTransfer.totalRequestedUnits ||
                    0
                );

          const overheadPerUnitLocal =
            activeUnits > 0 ? totalAddedLocal / activeUnits : 0;

          const totalHubCostAed = allItems.reduce((sum, it) => {
            const qty = Number(
              it.receivedQty || it.dispatchedQty || it.requestedQty || 0
            );
            return sum + Number(it.unitCostAed || 0) * qty;
          }, 0);
          const totalHubCostLocal = totalHubCostAed * fxRate;
          const totalShipmentLandedLocal = totalHubCostLocal + totalAddedLocal;

          const totalDestRetailLocal = allItems.reduce((sum, it) => {
            const qty = Number(
              it.receivedQty || it.dispatchedQty || it.requestedQty || 0
            );
            const retail = Number(it.appliedPriceLocal || it.targetPriceLocal || 0);
            return retail > 0 ? sum + retail * qty : sum;
          }, 0);

          const sym = destLoc.currencySymbol || destLoc.currency;
          const srcSym = srcLoc.currencySymbol || "AED";

          return (
            <div className="fixed inset-0 z-50 flex justify-end text-left">
              <div
                onClick={() => setViewingTransferId(null)}
                className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px]"
              />

              <aside
                role="dialog"
                aria-modal="true"
                aria-label={`Stock Transfer ${viewingTransfer.transferId}`}
                className="relative z-10 w-full sm:w-[700px] lg:w-[880px] h-dvh bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
              >
                {/* Sticky Drawer Header */}
                <div className="px-5 sm:px-6 py-4 bg-slate-50/90 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1.5">
                      <span
                        className={`text-[10.5px] font-extrabold px-2.5 py-0.5 rounded-full border ${badgeCls}`}
                      >
                        {viewingTransfer.status}
                      </span>
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                        <CountryFlag code={viewingTransfer.sourceHub} size="xs" />
                        <span>{viewingTransfer.sourceHub}</span>
                        <FiArrowRight className="text-sky-600 text-[10px]" />
                        <CountryFlag code={viewingTransfer.destinationCountry} size="xs" />
                        <span>
                          {viewingTransfer.destinationCountry} ({destLoc.currency})
                        </span>
                      </div>
                      {viewingTransfer.priority === "Urgent" && (
                        <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                          Urgent Air Cargo
                        </span>
                      )}
                      {viewingTransfer.recoveredFromAudit && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500">
                          Audit Recovered
                        </span>
                      )}
                    </div>

                    <h3 className="text-lg sm:text-xl font-black font-mono text-slate-900 dark:text-white">
                      {viewingTransfer.transferId}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Requested by <strong>{viewingTransfer.requestedBy || "Admin"}</strong> ·{" "}
                      {new Date(viewingTransfer.createdAt).toLocaleString()}
                      {viewingTransfer.carrier
                        ? ` · ${viewingTransfer.carrier}${
                            viewingTransfer.trackingNumber
                              ? ` (AWB: ${viewingTransfer.trackingNumber})`
                              : ""
                          }`
                        : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {allItems.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleExportTransferCsv(viewingTransfer)}
                        className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition cursor-pointer"
                        title="Export Landed Cost & Retail Breakdown CSV"
                      >
                        <FiDownload className="text-xs" />
                        <span className="hidden sm:inline">Export CSV</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setViewingTransferId(null)}
                      className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
                    >
                      <FiX className="text-lg" />
                    </button>
                  </div>
                </div>

                {/* Scrollable Drawer Body */}
                <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 text-xs">
                  {/* 1. LANDED COST & DESTINATION RETAIL PRICE WATERFALL */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                          Hub Cost → Landed Charges → {destLoc.shortName} Retail Breakdown
                        </h4>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          FX Rate Applied:{" "}
                          <strong className="font-mono text-slate-800 dark:text-slate-200">
                            1 {srcLoc.currency || "AED"} = {fxRate} {destLoc.currency} (1 USD ≈ {(fxRate * 3.6725).toFixed(2)} {destLoc.currency})
                          </strong>{" "}
                          · Shared across{" "}
                          <strong className="font-mono text-slate-800 dark:text-slate-200">
                            {activeUnits.toLocaleString()} pcs
                          </strong>
                        </p>
                      </div>

                      {viewingTransfer.status === "Received" &&
                        (isAdmin || canReceive(viewingTransfer)) && (
                          <button
                            type="button"
                            onClick={() => setEditingCharges((prev) => !prev)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-sky-50 border border-slate-200 dark:border-slate-700 text-sky-700 dark:text-sky-300 text-[11px] font-bold transition cursor-pointer"
                          >
                            <FiEdit2 className="text-xs" />
                            <span>
                              {editingCharges
                                ? "Cancel Edit"
                                : "Edit Freight / Duty Charges"}
                            </span>
                          </button>
                        )}
                    </div>

                    {/* Optional Inline Editor to Record/Adjust Charges on Received Transfers */}
                    {editingCharges && (
                      <form
                        onSubmit={handleSaveLandedCharges}
                        className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-500/30 space-y-3"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                              Air / Sea Freight (USD)
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={editFreightUsd}
                              onChange={(e) => setEditFreightUsd(e.target.value)}
                              className="w-full p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold text-slate-900 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                              Import Customs Duty ({destLoc.currency})
                            </label>
                            <input
                              type="number"
                              min="0"
                              value={editCustomsLocal}
                              onChange={(e) => setEditCustomsLocal(e.target.value)}
                              className="w-full p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold text-slate-900 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                              Port Clearance &amp; Local Logistics ({destLoc.currency})
                            </label>
                            <input
                              type="number"
                              min="0"
                              value={editLogisticsLocal}
                              onChange={(e) => setEditLogisticsLocal(e.target.value)}
                              className="w-full p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono font-bold text-slate-900 dark:text-white"
                            />
                          </div>
                        </div>
                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={isBusy}
                            className="px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white font-extrabold text-xs cursor-pointer disabled:opacity-50"
                          >
                            {isBusy
                              ? "Recalculating..."
                              : "Save Charges & Recalculate Landed Costs"}
                          </button>
                        </div>
                      </form>
                    )}

                    {/* 3-Card Landed Charges Breakdown */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 font-mono">
                      <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                        <span className="text-[10px] font-sans font-bold uppercase text-slate-400 block">
                          1. Hub Goods Cost
                        </span>
                        <span className="text-sm font-black text-slate-900 dark:text-white block mt-1">
                          {srcSym} {Math.round(totalHubCostAed).toLocaleString()}
                        </span>
                        <span className="text-[10.5px] text-slate-500 block mt-0.5">
                          ≈ {sym} {Math.round(totalHubCostLocal).toLocaleString()}
                        </span>
                      </div>

                      <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-500/30 col-span-1">
                        <span className="text-[10px] font-sans font-bold uppercase text-slate-400 block">
                          2. Total Shipping Charge
                        </span>
                        <span className="text-sm font-black text-amber-700 dark:text-amber-400 block mt-1">
                          +{sym} {Math.round(totalAddedLocal).toLocaleString()}
                        </span>
                        <span className="text-[10px] font-sans text-slate-500 block mt-0.5">
                          Freight USD {freightUsd.toLocaleString()} ({sym} {Math.round(freightLocal).toLocaleString()}) + Duty {Math.round(customsLocal).toLocaleString()} + Clearance {Math.round(clearanceLocal).toLocaleString()}
                        </span>
                      </div>

                      <div className="p-3 rounded-xl bg-sky-50/90 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/25">
                        <span className="text-[10px] font-sans font-extrabold uppercase text-sky-800 dark:text-sky-300 block">
                          3. Shipping Cost / Piece
                        </span>
                        <span className="text-sm font-black text-sky-900 dark:text-white block mt-1">
                          +{sym}{" "}
                          {overheadPerUnitLocal.toFixed(
                            destLoc.decimals === 0 ? 1 : 2
                          )}{" "}
                          / pc
                        </span>
                        <span className="text-[10px] font-sans text-sky-700 dark:text-sky-300 block mt-0.5">
                          {sym} {Math.round(totalAddedLocal).toLocaleString()} ÷ {activeUnits.toLocaleString()} pcs
                        </span>
                      </div>
                    </div>

                    {/* Clear Formula Callout */}
                    <div className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 font-medium">
                      <strong className="text-slate-900 dark:text-white">
                        Price Calculation:
                      </strong>{" "}
                      <span className="font-mono">
                        Unit Landed ({destLoc.currency}) = (Hub Cost {srcSym} × {fxRate}) +{" "}
                        {sym}{" "}
                        {overheadPerUnitLocal.toFixed(destLoc.decimals === 0 ? 1 : 2)}{" "}
                        charges/pc
                      </span>{" "}
                      → compared directly against{" "}
                      <strong className="text-emerald-700 dark:text-emerald-400">
                        {destLoc.shortName} Dest Retail
                      </strong>{" "}
                      below.
                    </div>
                  </div>

                  {/* 2. PER-SKU TRANSFER & LANDED PRICING TABLE */}
                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                        Transferred SKUs &amp; Unit Margin Breakdown ({allItems.length})
                      </h4>

                      {allItems.length > 4 && (
                        <div className="relative w-full sm:w-64">
                          <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs" />
                          <input
                            type="text"
                            placeholder="Filter SKU or product..."
                            value={drawerSkuSearch}
                            onChange={(e) => setDrawerSkuSearch(e.target.value)}
                            className="w-full h-8 pl-8 pr-7 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg outline-none focus:border-sky-600"
                          />
                          {drawerSkuSearch && (
                            <button
                              type="button"
                              onClick={() => setDrawerSkuSearch("")}
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
                            >
                              <FiX className="text-xs" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {allItems.length === 0 ? (
                      <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 space-y-1.5">
                        <p className="font-bold text-slate-900 dark:text-white">
                          Historical Transfer Summary (Audit Trail)
                        </p>
                        <p className="text-[11.5px]">
                          Requested:{" "}
                          <strong>
                            {Number(viewingTransfer.totalRequestedUnits || 0).toLocaleString()} pcs
                          </strong>{" "}
                          · Dispatched:{" "}
                          <strong>
                            {Number(viewingTransfer.totalDispatchedUnits || 0).toLocaleString()} pcs
                          </strong>{" "}
                          · Received:{" "}
                          <strong>
                            {Number(viewingTransfer.totalReceivedUnits || 0).toLocaleString()} pcs
                          </strong>
                        </p>
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                <th className="py-2.5 px-3 text-left">SKU / Product</th>
                                <th className="py-2.5 px-2 text-center">Req / Recv</th>
                                <th className="py-2.5 px-2 text-right">
                                  Hub Cost ({srcSym})
                                </th>
                                <th className="py-2.5 px-2 text-right">
                                  + Charges ({sym})
                                </th>
                                <th className="py-2.5 px-2 text-right">
                                  = Landed ({sym})
                                </th>
                                <th className="py-2.5 px-3 text-right">
                                  Dest Retail &amp; Margin
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
                              {visibleItems.map((item, idx) => {
                                const hubAed = Number(item.unitCostAed || 0);
                                const fxBaseLocal = hubAed * fxRate;
                                const unitOverhead =
                                  item.overheadPerUnitLocal !== undefined
                                    ? Number(item.overheadPerUnitLocal)
                                    : overheadPerUnitLocal;
                                const unitLanded =
                                  Number(item.landedCostLocal) > 0
                                    ? Number(item.landedCostLocal)
                                    : Math.round((fxBaseLocal + unitOverhead) * 100) /
                                      100;

                                const liveStockDoc = (globalStock || []).find(
                                  (s) =>
                                    String(s.sku || "").toUpperCase() ===
                                    String(item.sku || "").toUpperCase()
                                );
                                const liveDestPrice = liveStockDoc
                                  ? getLocationStockEntry(
                                      liveStockDoc,
                                      viewingTransfer.destinationCountry
                                    ).priceLocal
                                  : 0;
                                const destRetail =
                                  Number(item.appliedPriceLocal) > 0
                                    ? Number(item.appliedPriceLocal)
                                    : liveDestPrice > 0
                                    ? liveDestPrice
                                    : Number(item.targetPriceLocal || 0);

                                const unitMargin =
                                  destRetail > 0 && unitLanded > 0
                                    ? destRetail - unitLanded
                                    : null;
                                const marginPct =
                                  unitMargin !== null && destRetail > 0
                                    ? Math.round((unitMargin / destRetail) * 100)
                                    : null;

                                return (
                                  <tr
                                    key={`${item.sku}-${idx}`}
                                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                                  >
                                    <td className="py-3 px-3 font-sans">
                                      <div className="flex items-start gap-2.5 min-w-[200px]">
                                        <img
                                          src={item.image || liveStockDoc?.image || "/logo.png"}
                                          alt={item.name}
                                          className="w-9 h-9 rounded-lg object-contain bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-0.5 shrink-0"
                                          onError={(e) => {
                                            e.currentTarget.src = "/logo.png";
                                          }}
                                        />
                                        <div className="min-w-0">
                                          <p className="font-bold text-slate-900 dark:text-white leading-snug break-words">
                                            {item.name}
                                          </p>
                                          <span className="font-mono text-[10px] text-slate-400 block mt-0.5">
                                            {item.sku}
                                          </span>
                                        </div>
                                      </div>
                                    </td>

                                    <td className="py-3 px-2 text-center whitespace-nowrap">
                                      <span className="text-slate-600 dark:text-slate-300 font-bold">
                                        {Number(item.requestedQty || 0).toLocaleString()}
                                      </span>
                                      <span className="text-slate-300 dark:text-slate-600 mx-1">
                                        /
                                      </span>
                                      <span className="text-emerald-700 dark:text-emerald-400 font-black">
                                        {item.receivedQty
                                          ? Number(item.receivedQty).toLocaleString()
                                          : item.dispatchedQty
                                          ? Number(item.dispatchedQty).toLocaleString()
                                          : "—"}
                                      </span>
                                    </td>

                                    <td className="py-3 px-2 text-right whitespace-nowrap">
                                      {hubAed > 0 ? (
                                        <div>
                                          <span className="font-bold text-slate-800 dark:text-slate-200 block">
                                            {srcSym} {hubAed.toLocaleString()}
                                          </span>
                                          <span className="text-[10px] text-slate-400 block">
                                            {sym} {Math.round(fxBaseLocal).toLocaleString()}
                                          </span>
                                        </div>
                                      ) : (
                                        "—"
                                      )}
                                    </td>

                                    <td className="py-3 px-2 text-right whitespace-nowrap text-amber-700 dark:text-amber-400 font-bold">
                                      +{sym}{" "}
                                      {unitOverhead.toFixed(
                                        destLoc.decimals === 0 ? 1 : 2
                                      )}
                                    </td>

                                    <td className="py-3 px-2 text-right whitespace-nowrap font-black text-sky-900 dark:text-sky-300">
                                      {unitLanded > 0
                                        ? `${sym} ${Math.round(unitLanded).toLocaleString()}`
                                        : "—"}
                                    </td>

                                    <td className="py-3 px-3 text-right whitespace-nowrap">
                                      {destRetail > 0 ? (
                                        <div>
                                          <span className="font-black text-slate-900 dark:text-white block">
                                            {sym} {destRetail.toLocaleString()}
                                          </span>
                                          {unitMargin !== null && (
                                            <span
                                              className={`inline-block mt-0.5 px-1.5 py-0.2 rounded text-[9.5px] font-bold ${
                                                unitMargin >= 0
                                                  ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                                  : "bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300"
                                              }`}
                                            >
                                              {unitMargin >= 0 ? "+" : ""}
                                              {sym} {Math.round(unitMargin).toLocaleString()}{" "}
                                              ({marginPct}%)
                                            </span>
                                          )}
                                        </div>
                                      ) : (
                                        <span className="text-slate-400 font-sans text-[11px]">
                                          Auto FX
                                        </span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Notes & Audit Metadata */}
                  {(viewingTransfer.notes ||
                    viewingTransfer.dispatchNotes ||
                    viewingTransfer.receiveNotes) && (
                    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-1 text-slate-600 dark:text-slate-300">
                      {viewingTransfer.notes && (
                        <p>
                          <strong>Request Note:</strong> {viewingTransfer.notes}
                        </p>
                      )}
                      {viewingTransfer.dispatchNotes && (
                        <p>
                          <strong>Dispatch Note:</strong> {viewingTransfer.dispatchNotes}
                        </p>
                      )}
                      {viewingTransfer.receiveNotes && (
                        <p>
                          <strong>Receiving Note:</strong> {viewingTransfer.receiveNotes}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Sticky Drawer Footer */}
                <div className="px-5 sm:px-6 py-4 bg-slate-50/95 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                  <div className="flex flex-wrap items-center gap-5 font-mono">
                    <div>
                      <span className="text-[10px] font-sans font-semibold text-slate-500 block">
                        Total Landed Value
                      </span>
                      <span className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                        {sym} {Math.round(totalShipmentLandedLocal).toLocaleString()}
                      </span>
                    </div>
                    {totalDestRetailLocal > 0 && (
                      <>
                        <div className="h-7 w-px bg-slate-200 dark:bg-slate-800" />
                        <div>
                          <span className="text-[10px] font-sans font-semibold text-slate-500 block">
                            Dest Retail Value
                          </span>
                          <span className="text-sm sm:text-base font-black text-emerald-700 dark:text-emerald-400">
                            {sym} {Math.round(totalDestRetailLocal).toLocaleString()}
                          </span>
                        </div>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
                    {viewingTransfer.status === "Pending Approval" &&
                      canApproveOrDispatch(viewingTransfer) && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleApprove(viewingTransfer)}
                            className="px-3.5 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white font-bold cursor-pointer"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setViewingTransferId(null);
                              setDispatchingTransfer(viewingTransfer);
                            }}
                            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer"
                          >
                            <FiSend className="text-xs" /> Dispatch
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleReject(viewingTransfer)}
                            className="px-3 py-2 rounded-xl bg-rose-50 text-rose-700 font-bold cursor-pointer"
                          >
                            Reject
                          </button>
                        </>
                      )}

                    {viewingTransfer.status === "Approved" &&
                      canApproveOrDispatch(viewingTransfer) && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setViewingTransferId(null);
                            setDispatchingTransfer(viewingTransfer);
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold cursor-pointer"
                        >
                          <FiTruck className="text-xs" /> Dispatch Shipment
                        </button>
                      )}

                    {viewingTransfer.status === "In Transit" &&
                      canReceive(viewingTransfer) && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setViewingTransferId(null);
                            openReceiveModal(viewingTransfer);
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold cursor-pointer"
                        >
                          <FiDownload className="text-xs" /> Receive &amp; Push Live
                        </button>
                      )}

                    {isAdmin &&
                      ["Pending Approval", "Approved", "In Transit"].includes(
                        viewingTransfer.status
                      ) && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleCancel(viewingTransfer)}
                          className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 font-semibold cursor-pointer"
                        >
                          Cancel Transfer
                        </button>
                      )}

                    <button
                      type="button"
                      onClick={() => setViewingTransferId(null)}
                      className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white font-bold cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </div>
              </aside>
            </div>
          );
        })()}
    </div>
  );
};

export default StockTransfersManagement;

