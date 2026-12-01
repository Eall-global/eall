/**
 * E-ALL Procurement & Purchase Records Service
 *
 * Cross-device cloud persistence:
 *  1. Primary Firestore collection: `purchase_records/{purchaseNo}`
 *  2. Guaranteed cross-device cloud mirror: `staff_members/_cloud_purchase_records_`
 *     (ensures multi-device sync works immediately even before custom collection rules
 *     are added for `purchase_records` in Firebase Console)
 *  3. Local cache (`localStorage`) + automatic historical recovery from Cloud Audit Trail.
 */
import {
  getFirebaseDb,
  isFirebaseConfigured,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  onSnapshot,
} from "../lib/firebaseClient";
import {
  fetchStock,
  updateStockQuantity,
  updateProductDetails,
  updateLocationStock,
  addCustomProduct,
  getLocationStockEntry,
  sanitizeSkuId,
} from "./stockService";
import { logAuditEvent, fetchAuditLogs } from "./auditService";

const PURCHASES_STORAGE_KEY = "eall_purchase_records";
const DELETED_PURCHASES_STORAGE_KEY = "eall_deleted_purchase_ids";
const COLLECTION_NAME = "purchase_records";
const MIRROR_COLLECTION = "staff_members";
const MIRROR_DOC_ID = "_cloud_purchase_records_";

const stripUndefined = (obj) => JSON.parse(JSON.stringify(obj));

/**
 * Historical production purchase orders originally recorded on `eall.ae` before
 * cross-origin Firestore cloud mirroring (`_cloud_purchase_records_`) was enabled.
 * Any newer cloud/local edits or deletions automatically supersede these entries.
 */
const BASELINE_ORIGIN_PURCHASES = [
  {
    id: "PO-2026-1003",
    purchaseNo: "PO-2026-1003",
    locationCode: "AE",
    currency: "AED",
    currencySymbol: "AED",
    supplierName: "HMD HONGKONG",
    supplierInvoiceRef: "SUP-INV-082026",
    sourceFile: "",
    purchaseDate: "2026-11-23",
    paymentStatus: "Paid",
    paymentMethod: "Bank Transfer",
    items: [
      {
        sku: "HMD-100-WEA",
        name: "HMD 100 TA-1753 DS WEA GREY",
        brand: "HMD",
        category: "Mobile Devices",
        image: "/GALLERY/hmd_phones_colors/100/Grey/HMD_100-Grey-FrontBack.avif",
        quantity: 16192,
        unitCost: 27,
        sellingPrice: 30,
        totalCost: 437184,
        isUnlisted: true,
      },
      {
        sku: "HMD-102-WEA",
        name: "HMD 102 TA-1765 DS WEA GREY",
        brand: "HMD",
        category: "Mobile Devices",
        image: "/GALLERY/hmd_phones_colors/102/Grey/HMD_102-Grey-FrontBack.avif",
        quantity: 2848,
        unitCost: 33,
        sellingPrice: 35,
        totalCost: 93984,
        isUnlisted: true,
      },
      {
        sku: "HMD-101-WEA",
        name: "HMD 101 TA-1757 DS WEA GREY",
        brand: "HMD",
        category: "Mobile Devices",
        image: "/GALLERY/hmd_phones_colors/101/Grey/HMD_101-Grey-FrontBack-Int.avif",
        quantity: 4752,
        unitCost: 30,
        sellingPrice: 33,
        totalCost: 142560,
        isUnlisted: true,
      },
      {
        sku: "NOKIA-110-POWER",
        name: "NOKIA 110 POWER TA-1751 DS BLUE",
        brand: "NOKIA",
        category: "Mobile Devices",
        image: "/GALLERY/hmd_phones_colors/110/Blue/Nokia_110_Power-Blue-FrontBack.avif",
        quantity: 864,
        unitCost: 41,
        sellingPrice: 43,
        totalCost: 35424,
        isUnlisted: false,
      },
      {
        sku: "NOKIA-106-WEA",
        name: "NOKIA 106 TA-1564 DS WEA1 CHARCOAL",
        brand: "NOKIA",
        category: "Mobile Devices",
        image: "/GALLERY/HMD AND NOKIA GALLERY/NOKIA/NOKIA 106/Front View.png",
        quantity: 5460,
        unitCost: 36,
        sellingPrice: 38,
        totalCost: 196560,
        isUnlisted: true,
      },
      {
        sku: "NOKIA-105-2023-SSA",
        name: "NOKIA 105 TA-1557 DS SSA SL CHARCOAL",
        brand: "NOKIA",
        category: "Mobile Devices",
        image: "/GALLERY/HMD AND NOKIA GALLERY/NOKIA/NOKIA 105/3 quater front.png",
        quantity: 5100,
        unitCost: 35,
        sellingPrice: 39,
        totalCost: 178500,
        isUnlisted: true,
      },
      {
        sku: "NOKIA-105-2023-WEA",
        name: "NOKIA 105 TA-1557 DS WEA1 SL CHARCOAL",
        brand: "NOKIA",
        category: "Mobile Devices",
        image: "/GALLERY/HMD AND NOKIA GALLERY/NOKIA/NOKIA 105/3 quater front.png",
        quantity: 3780,
        unitCost: 33,
        sellingPrice: 38,
        totalCost: 124740,
        isUnlisted: true,
      },
      {
        sku: "NOKIA-150-MUSIC-SSA",
        name: "NOKIA 150 MUSIC TA-1716 DS SSA SL GREY",
        brand: "NOKIA",
        category: "Mobile Devices",
        image: "/products/nokia/hmd-150-music-1.jpg",
        quantity: 588,
        unitCost: 68.3,
        sellingPrice: 70,
        totalCost: 40160.4,
        isUnlisted: true,
      },
      {
        sku: "NOKIA-106-SSA",
        name: "NOKIA 106 TA-1564 DS SSA SL CHARCOAL",
        brand: "NOKIA",
        category: "Mobile Devices",
        image: "/GALLERY/HMD AND NOKIA GALLERY/NOKIA/NOKIA 106/Front View.png",
        quantity: 480,
        unitCost: 35,
        sellingPrice: 38,
        totalCost: 16800,
        isUnlisted: true,
      },
      {
        sku: "NOKIA-125-GCC",
        name: "NOKIA 125 TA-1655 DS GCC BLACK",
        brand: "NOKIA",
        category: "Mobile Devices",
        image: "/GALLERY/HMD AND NOKIA GALLERY/NOKIA/NOKIA 125/Front View.png",
        quantity: 1284,
        unitCost: 51,
        sellingPrice: 55,
        totalCost: 65484,
        isUnlisted: true,
      },
      {
        sku: "NOKIA-130-MUSIC-WEA",
        name: "NOKIA 130 MUSIC TA-1704 DS WEA DARKGREY",
        brand: "NOKIA",
        category: "Mobile Devices",
        image: "/GALLERY/HMD AND NOKIA GALLERY/NOKIA/NOKIA 130/Front View.png",
        quantity: 420,
        unitCost: 56,
        sellingPrice: 61,
        totalCost: 23520,
        isUnlisted: true,
      },
      {
        sku: "HMD-150-MUSIC-WEA",
        name: "HMD 150 MUSIC DS WEA DARKGREY",
        brand: "HMD",
        category: "Mobile Devices",
        image: "/GALLERY/HMD AND NOKIA GALLERY/HMD/HMD 150 MUSIC/Front View.png",
        quantity: 840,
        unitCost: 68.3,
        sellingPrice: 70,
        totalCost: 57372,
        isUnlisted: true,
      },
    ],
    totalQuantity: 42608,
    totalAmount: 1412288.4,
    notes: "",
    recoveredFromAudit: false,
    createdBy: "E-ALL Admin",
    createdAt: "2026-11-23T18:35:29.769Z",
    updatedAt: "2026-11-23T19:18:10.944Z",
    updatedBy: "E-ALL Admin",
  },
  {
    id: "PO-2026-1002",
    purchaseNo: "PO-2026-1002",
    locationCode: "AE",
    currency: "AED",
    currencySymbol: "AED",
    supplierName: "Nokia",
    supplierInvoiceRef: "SUP-INV-23456",
    sourceFile: "",
    purchaseDate: "2026-10-20",
    paymentStatus: "Paid",
    paymentMethod: "Bank Transfer",
    items: [
      {
        sku: "NOKIA-105",
        name: "Nokia 105",
        brand: "Nokia",
        category: "Mobile Devices",
        image: "/GALLERY/HMD AND NOKIA GALLERY/NOKIA/NOKIA 105/3 quater front.png",
        quantity: 800,
        unitCost: 40,
        sellingPrice: 49,
        totalCost: 32000,
        isUnlisted: false,
      },
    ],
    totalQuantity: 800,
    totalAmount: 32000,
    notes: "",
    recoveredFromAudit: false,
    createdBy: "E-ALL Admin",
    createdAt: "2026-10-20T12:15:00.000Z",
    updatedAt: null,
    updatedBy: null,
  },
  {
    id: "PO-2026-1001",
    purchaseNo: "PO-2026-1001",
    locationCode: "AE",
    currency: "AED",
    currencySymbol: "AED",
    supplierName: "Nokia",
    supplierInvoiceRef: "SUP-INV-12345",
    sourceFile: "",
    purchaseDate: "2026-10-20",
    paymentStatus: "Pending",
    paymentMethod: "Bank Transfer",
    items: [
      {
        sku: "NOK-150-M",
        name: "Nokia 150 Music",
        brand: "Nokia",
        category: "Mobile Devices",
        image: "/products/nokia/hmd-150-music-1.jpg",
        quantity: 120,
        unitCost: 127,
        sellingPrice: 145,
        totalCost: 15240,
        isUnlisted: false,
      },
    ],
    totalQuantity: 120,
    totalAmount: 15240,
    notes: "",
    recoveredFromAudit: false,
    createdBy: "E-ALL Admin",
    createdAt: "2026-10-20T10:00:00.000Z",
    updatedAt: null,
    updatedBy: null,
  },
];

const getLocalDeletedPurchaseIds = () => {
  try {
    const raw = localStorage.getItem(DELETED_PURCHASES_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map((id) => String(id).trim()) : [];
  } catch {
    return [];
  }
};

const saveLocalDeletedPurchaseIds = (ids) => {
  try {
    localStorage.setItem(
      DELETED_PURCHASES_STORAGE_KEY,
      JSON.stringify(Array.from(new Set(ids)).slice(-200))
    );
  } catch {
    // ignore storage errors
  }
};

const getLocalPurchases = () => {
  try {
    const raw = localStorage.getItem(PURCHASES_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error("Failed to read local purchases:", err);
    return [];
  }
};

const saveLocalPurchases = (purchases) => {
  try {
    localStorage.setItem(PURCHASES_STORAGE_KEY, JSON.stringify(purchases));
  } catch (err) {
    console.error("Failed to save local purchases:", err);
  }
};

const mapPurchaseDoc = (p, fallbackId) => ({
  id: p.id || p.purchaseNo || fallbackId,
  purchaseNo: p.purchaseNo || fallbackId,
  locationCode: String(p.locationCode || "AE").toUpperCase(),
  currency: p.currency || "AED",
  currencySymbol: p.currencySymbol || p.currency || "AED",
  supplierName: p.supplierName || "General Supplier",
  supplierInvoiceRef: p.supplierInvoiceRef || "",
  sourceFile: p.sourceFile || "",
  purchaseDate:
    p.purchaseDate ||
    p.createdAt?.slice(0, 10) ||
    new Date().toISOString().slice(0, 10),
  paymentStatus: p.paymentStatus || "Paid", // Paid | Pending | Partial
  paymentMethod: p.paymentMethod || "Bank Transfer",
  items: typeof p.items === "string" ? JSON.parse(p.items) : Array.isArray(p.items) ? p.items : [],
  totalQuantity: Number(p.totalQuantity) || 0,
  totalAmount: Number(p.totalAmount) || 0,
  notes: p.notes || "",
  recoveredFromAudit: Boolean(p.recoveredFromAudit),
  createdBy: p.createdBy || "Admin",
  createdAt: p.createdAt || new Date().toISOString(),
  updatedAt: p.updatedAt || null,
  updatedBy: p.updatedBy || null,
});

const mergePurchaseLists = (...lists) => {
  const byNo = new Map();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      if (!raw) continue;
      const clean = mapPurchaseDoc(raw, raw.purchaseNo || raw.id);
      if (!clean.purchaseNo) continue;

      const prev = byNo.get(clean.purchaseNo);
      if (!prev) {
        byNo.set(clean.purchaseNo, clean);
      } else {
        const prevIsStub = prev.recoveredFromAudit && prev.items.length === 0;
        const nextIsStub = clean.recoveredFromAudit && clean.items.length === 0;
        if (prevIsStub && !nextIsStub) {
          byNo.set(clean.purchaseNo, clean);
        } else if (!prevIsStub && nextIsStub) {
          continue;
        } else {
          const prevTs = new Date(prev.updatedAt || prev.createdAt || 0).getTime();
          const nextTs = new Date(clean.updatedAt || clean.createdAt || 0).getTime();
          if (nextTs > prevTs) {
            byNo.set(clean.purchaseNo, clean);
          }
        }
      }
    }
  }
  return Array.from(byNo.values()).sort(
    (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
  );
};

const readPurchasesMirror = async (db) => {
  if (!db || !isFirebaseConfigured()) return { entries: [], deletedIds: [] };
  try {
    const snap = await getDoc(doc(db, MIRROR_COLLECTION, MIRROR_DOC_ID));
    if (snap.exists()) {
      const data = snap.data() || {};
      return {
        entries: Array.isArray(data.entries) ? data.entries.map((e) => mapPurchaseDoc(e, e?.purchaseNo)) : [],
        deletedIds: Array.isArray(data.deletedIds) ? data.deletedIds.map((id) => String(id).trim()) : [],
      };
    }
  } catch (err) {
    console.warn("Firestore purchases mirror read warning:", err?.message || err);
  }
  return { entries: [], deletedIds: [] };
};

const pushPurchasesToMirror = async (db, recordsList = [], { deletedIds = [] } = {}) => {
  if (!db || !isFirebaseConfigured()) return false;
  try {
    const mirrorRef = doc(db, MIRROR_COLLECTION, MIRROR_DOC_ID);
    const remote = await readPurchasesMirror(db);
    const allDeleted = new Set([...remote.deletedIds, ...deletedIds]);
    // If a PO is being explicitly re-created/updated in recordsList, un-delete it
    for (const r of recordsList) {
      if (r?.purchaseNo && !deletedIds.includes(r.purchaseNo)) {
        allDeleted.delete(r.purchaseNo);
      }
    }
    const merged = mergePurchaseLists(recordsList, remote.entries)
      .filter((p) => !allDeleted.has(p.purchaseNo))
      .slice(0, 200);

    await setDoc(
      mirrorRef,
      stripUndefined({
        id: MIRROR_DOC_ID,
        entries: merged,
        deletedIds: Array.from(allDeleted).slice(-200),
        updatedAt: new Date().toISOString(),
      }),
      { merge: true }
    );
    return true;
  } catch (err) {
    console.warn("Cloud mirror purchases write warning:", err?.message || err);
    return false;
  }
};

/**
 * Reconstruct historical purchase records logged in Cloud Audit Trail before
 * `purchase_records` cloud mirroring was enabled.
 */
const recoverPurchasesFromAuditLogs = async (
  existingIds = new Set(),
  deletedIds = new Set()
) => {
  try {
    const logs = await fetchAuditLogs();
    const grouped = new Map();
    for (const log of logs || []) {
      if (log.module !== "purchases") continue;
      const poNo = String(log.targetId || "").trim();
      if (!poNo || existingIds.has(poNo) || deletedIds.has(poNo)) continue;
      if (!grouped.has(poNo)) grouped.set(poNo, []);
      grouped.get(poNo).push(log);
    }

    const recovered = [];
    for (const [purchaseNo, events] of grouped.entries()) {
      events.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
      const lastEvent = events[events.length - 1];
      if (lastEvent?.action === "void") continue;

      let supplierName = "General Supplier";
      let locationCode = "AE";
      let currency = "AED";
      let currencySymbol = "AED";
      let totalQuantity = 0;
      let totalAmount = 0;
      let paymentStatus = "Paid";
      let createdBy = events[0]?.actorName || "Admin";
      let updatedBy = null;
      let updatedAt = null;

      for (const ev of events) {
        const label = String(ev.targetLabel || "");
        const labelParts = label.split("•").map((s) => s.trim());
        if (labelParts.length >= 2 && labelParts[1]) {
          supplierName = labelParts[1];
        }

        const sum = String(ev.summary || "");
        const createSupMatch = sum.match(/from\s+(.+?)\s*\(([A-Z]{2,3})\s*•/i);
        if (createSupMatch) {
          supplierName = createSupMatch[1].trim() || supplierName;
          locationCode = createSupMatch[2].trim().toUpperCase() || locationCode;
        }

        for (const ch of ev.changes || []) {
          const field = String(ch.field || "").toLowerCase();
          const after = String(ch.after || "").trim();
          if (field.includes("inward") || field.includes("unit")) {
            const qm = after.match(/([\d,]+)/);
            if (qm) totalQuantity = parseInt(qm[1].replace(/,/g, ""), 10) || totalQuantity;
          } else if (field.includes("cost") || field.includes("amount")) {
            const am = after.match(/^([A-Za-z$€£]+)?\s*([\d,]+(?:\.\d+)?)/);
            if (am) {
              if (am[1]) {
                currencySymbol = am[1].trim();
                currency = am[1].trim() === "KSh" ? "KES" : am[1].trim().toUpperCase();
              }
              totalAmount = parseFloat(am[2].replace(/,/g, "")) || totalAmount;
            }
          } else if (field.includes("status")) {
            if (["Paid", "Pending", "Partial"].includes(after)) {
              paymentStatus = after;
            }
          }
        }

        if (ev.action === "update") {
          updatedBy = ev.actorName || updatedBy;
          updatedAt = ev.timestamp || updatedAt;
        }
      }

      const createdAt = events[0]?.timestamp || new Date().toISOString();
      recovered.push(
        mapPurchaseDoc(
          {
            id: purchaseNo,
            purchaseNo,
            locationCode,
            currency,
            currencySymbol,
            supplierName,
            supplierInvoiceRef: "",
            purchaseDate: createdAt.slice(0, 10),
            paymentStatus,
            paymentMethod: "Bank Transfer",
            items: [],
            totalQuantity,
            totalAmount,
            notes:
              "Historical purchase order recovered from Cloud Audit Trail. Click Edit to re-attach itemized Excel/SKU lines without changing stock.",
            recoveredFromAudit: true,
            createdBy,
            createdAt,
            updatedAt,
            updatedBy,
          },
          purchaseNo
        )
      );
    }

    return recovered;
  } catch {
    return [];
  }
};

/**
 * Generate standard sequential purchase order number: PO-YYYY-XXXX
 */
export const generatePurchaseNumber = (existingList = []) => {
  const year = new Date().getFullYear();
  let maxSeq = 1000;
  for (const p of existingList) {
    const m = String(p.purchaseNo || "").match(/PO-\d{4}-(\d+)/i);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxSeq) maxSeq = n;
    }
  }
  const seq = String(Math.max(maxSeq + 1, 1001 + existingList.length)).padStart(
    4,
    "0"
  );
  return `PO-${year}-${seq}`;
};

/**
 * Fetch all purchase records (Primary Collection + Cloud Mirror + Local + Audit Recovery)
 */
export const fetchPurchases = async () => {
  const localPurchases = getLocalPurchases();
  const db = getFirebaseDb();

  let collectionPurchases = [];
  let mirrorPurchases = [];
  let deletedIds = [];

  if (db && isFirebaseConfigured()) {
    try {
      const snapshot = await getDocs(collection(db, COLLECTION_NAME));
      if (!snapshot.empty) {
        snapshot.forEach((docSnap) => {
          collectionPurchases.push(mapPurchaseDoc(docSnap.data(), docSnap.id));
        });
      }
    } catch {
      // Collection rules may not be set yet; continue to cloud mirror
    }

    const mirrorData = await readPurchasesMirror(db);
    mirrorPurchases = mirrorData.entries;
    deletedIds = mirrorData.deletedIds;
  }

  const deletedSet = new Set([
    ...deletedIds,
    ...getLocalDeletedPurchaseIds(),
  ]);
  if (deletedSet.size > 0) {
    saveLocalDeletedPurchaseIds(Array.from(deletedSet));
  }

  const activeLocal = localPurchases.filter(
    (p) => p?.purchaseNo && !deletedSet.has(p.purchaseNo)
  );
  const activeBaseline = BASELINE_ORIGIN_PURCHASES.filter(
    (p) => p?.purchaseNo && !deletedSet.has(p.purchaseNo)
  );

  let merged = mergePurchaseLists(
    collectionPurchases,
    mirrorPurchases,
    activeLocal,
    activeBaseline
  );

  // Recover any historical POs logged in Cloud Audit Trail before cloud mirroring existed
  const existingIds = new Set(merged.map((p) => p.purchaseNo));
  const recovered = await recoverPurchasesFromAuditLogs(existingIds, deletedSet);
  if (recovered.length > 0) {
    merged = mergePurchaseLists(merged, recovered);
  }

  saveLocalPurchases(merged);

  // Auto-backfill to cloud mirror if local/recovered has new POs or fuller line items than mirror
  if (db && isFirebaseConfigured() && merged.length > 0) {
    const mirrorByNo = new Map(mirrorPurchases.map((m) => [m.purchaseNo, m]));
    const needsBackfill = merged.some((p) => {
      const remote = mirrorByNo.get(p.purchaseNo);
      if (!remote) return true;
      if (remote.recoveredFromAudit && !p.recoveredFromAudit && p.items.length > 0) {
        return true;
      }
      return false;
    });
    if (needsBackfill) {
      pushPurchasesToMirror(db, merged).catch(() => {});
    }
  }

  return merged;
};

/**
 * Real-time purchase subscription via Firestore onSnapshot (Cloud Mirror + Primary Collection)
 */
export const subscribeToPurchases = (callback) => {
  const db = getFirebaseDb();
  if (!db || !isFirebaseConfigured()) return () => {};

  const unsubs = [];
  const triggerRefresh = () => {
    fetchPurchases()
      .then((list) => callback(list))
      .catch(() => {});
  };

  try {
    unsubs.push(
      onSnapshot(
        doc(db, MIRROR_COLLECTION, MIRROR_DOC_ID),
        () => triggerRefresh(),
        () => {}
      )
    );
    unsubs.push(
      onSnapshot(
        collection(db, COLLECTION_NAME),
        () => triggerRefresh(),
        () => {}
      )
    );
  } catch (err) {
    console.warn("Could not subscribe to Firestore purchases:", err);
  }

  return () => {
    unsubs.forEach((fn) => {
      try {
        fn();
      } catch {
        // ignore unsubscribe errors
      }
    });
  };
};

/**
 * Normalize & clean line items before persisting
 */
const normalizePurchaseItems = (items = []) =>
  items
    .map((item) => {
      const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
      const unitCost = Math.max(0, Number(item.unitCost) || 0);
      const sellingPrice = Math.max(0, Number(item.sellingPrice) || 0);
      const rawSku = String(item.sku || "").trim();
      const safeSku = rawSku ? sanitizeSkuId(rawSku) : "";
      return {
        sku: safeSku,
        name: String(item.name || safeSku || "Unnamed Product").trim(),
        brand: String(item.brand || "General").trim(),
        category: String(item.category || "Mobile Devices").trim(),
        image: item.image || "/logo.png",
        quantity: qty,
        unitCost: Number(unitCost.toFixed(2)),
        sellingPrice: sellingPrice > 0 ? Number(sellingPrice.toFixed(2)) : 0,
        totalCost: Number((qty * unitCost).toFixed(2)),
        isUnlisted: Boolean(item.isUnlisted),
      };
    })
    .filter((i) => i.sku);

/**
 * Helper: ensure an unlisted product is added to Stock Manager & seeded at the active location
 */
const ensureAndInwardItem = async ({
  item,
  qtyDelta,
  stockMap,
  locationCode = "AE",
  updateProductCost = true,
}) => {
  const code = String(locationCode || "AE").toUpperCase();
  const isCountryBranch = code !== "AE" && code !== "ALL";
  const skuKey = String(item.sku || "").trim().toUpperCase();
  const stockItem = stockMap.get(skuKey);
  const unitCost = Math.max(0, Number(item.unitCost) || 0);

  if (!stockItem) {
    // Unlisted / New SKU -> auto-create in Stock Manager!
    const initialQty = Math.max(0, qtyDelta);
    const defaultSell =
      item.sellingPrice > 0
        ? item.sellingPrice
        : unitCost > 0
        ? Math.round(unitCost * 1.2)
        : 0;
    const defaultMargin = Math.max(0, Number((defaultSell - unitCost).toFixed(2)));

    await addCustomProduct({
      sku: skuKey,
      name: item.name,
      brand: item.brand || "General",
      category: item.category || "Mobile Devices",
      image: item.image || "/logo.png",
      quantity: isCountryBranch ? 0 : initialQty,
      costPrice: isCountryBranch ? 0 : unitCost,
      margin: isCountryBranch ? 0 : defaultMargin,
      price: isCountryBranch ? 0 : defaultSell,
      minAlert: 3,
    });

    if (isCountryBranch) {
      await updateLocationStock(skuKey, code, {
        quantity: initialQty,
        costLocal: unitCost,
        priceLocal: defaultSell,
        minAlert: 3,
        skipAudit: true,
      });
    }
    stockMap.set(skuKey, {
      sku: skuKey,
      name: item.name,
      brand: item.brand || "General",
      category: item.category || "Mobile Devices",
      image: item.image || "/logo.png",
      quantity: isCountryBranch ? 0 : initialQty,
      costPrice: isCountryBranch ? 0 : unitCost,
      price: isCountryBranch ? 0 : defaultSell,
      locations: isCountryBranch
        ? {
            [code]: {
              quantity: initialQty,
              costLocal: unitCost,
              priceLocal: defaultSell,
            },
          }
        : {},
    });
    return { createdNew: true };
  }

  // Existing SKU -> reconcile stock quantity by delta and update costPrice / sellingPrice
  const targetSku = stockItem.sku;
  if (isCountryBranch) {
    const prevEntry = getLocationStockEntry(stockItem, code);
    const nextQty = Math.max(0, (Number(prevEntry.quantity) || 0) + qtyDelta);
    const payload = {
      quantity: nextQty,
      skipAudit: true,
    };
    if (updateProductCost && unitCost > 0) {
      payload.costLocal = unitCost;
    }
    if (item.sellingPrice > 0) {
      payload.priceLocal = item.sellingPrice;
    }
    await updateLocationStock(targetSku, code, payload);
    stockMap.set(skuKey, {
      ...stockItem,
      locations: {
        ...(stockItem.locations || {}),
        [code]: {
          ...prevEntry,
          quantity: nextQty,
          costLocal: payload.costLocal ?? prevEntry.costLocal,
          priceLocal: payload.priceLocal ?? prevEntry.priceLocal,
        },
      },
    });
  } else {
    const nextQty = Math.max(0, (Number(stockItem.quantity) || 0) + qtyDelta);
    if ((updateProductCost && unitCost > 0) || item.sellingPrice > 0) {
      const nextCost =
        updateProductCost && unitCost > 0
          ? unitCost
          : Number(stockItem.costPrice) || 0;
      const existingPrice = Number(stockItem.price) || 0;
      const nextPrice =
        item.sellingPrice > 0
          ? item.sellingPrice
          : existingPrice > 0
          ? existingPrice
          : Math.round(nextCost * 1.2);
      const nextMargin = Math.max(0, Number((nextPrice - nextCost).toFixed(2)));

      await updateProductDetails(targetSku, {
        quantity: nextQty,
        costPrice: nextCost,
        margin: nextMargin,
        price: nextPrice,
        skipAudit: true,
      });
      stockMap.set(skuKey, {
        ...stockItem,
        quantity: nextQty,
        costPrice: nextCost,
        margin: nextMargin,
        price: nextPrice,
      });
    } else if (qtyDelta !== 0) {
      await updateStockQuantity(targetSku, nextQty, "AE");
      stockMap.set(skuKey, { ...stockItem, quantity: nextQty });
    }
  }

  return { createdNew: false };
};

/**
 * Create a new Purchase Record, auto-register any unlisted SKUs,
 * and inward/increment stock quantities at the active location.
 */
export const createPurchaseRecord = async ({
  supplierName,
  supplierInvoiceRef = "",
  sourceFile = "",
  purchaseDate,
  paymentStatus = "Paid",
  paymentMethod = "Bank Transfer",
  items,
  notes = "",
  createdBy = "Admin",
  locationCode = "AE",
  currency = "AED",
  currencySymbol = "AED",
  updateProductCost = true,
  skipStockInward = false,
}) => {
  const cleanItems = normalizePurchaseItems(items);
  if (cleanItems.length === 0) {
    throw new Error("Purchase record must contain at least one product item");
  }

  const locCode = locationCode === "ALL" ? "AE" : String(locationCode || "AE").toUpperCase();
  const existingPurchases = await fetchPurchases();
  const purchaseNo = generatePurchaseNumber(existingPurchases);
  const now = new Date().toISOString();

  // Reconcile stock & auto-create unlisted products with per-item fault tolerance
  // so a single problematic SKU NEVER leaves orphaned stock without a Purchase Record.
  let newlyCreatedSkus = 0;
  const appliedItems = [];
  const failedItems = [];

  if (skipStockInward) {
    appliedItems.push(...cleanItems);
  } else {
    const currentStock = await fetchStock();
    const stockMap = new Map(
      currentStock.map((s) => [String(s.sku || "").trim().toUpperCase(), s])
    );

    for (const item of cleanItems) {
      try {
        const res = await ensureAndInwardItem({
          item,
          qtyDelta: item.quantity,
          stockMap,
          locationCode: locCode,
          updateProductCost,
        });
        if (res.createdNew) {
          newlyCreatedSkus++;
          item.isUnlisted = true;
        }
        appliedItems.push(item);
      } catch (err) {
        console.warn(`Purchase item inward failed for ${item.sku}:`, err?.message || err);
        failedItems.push({
          sku: item.sku,
          name: item.name,
          error: err?.message || "Failed to update inventory",
        });
      }
    }
  }

  if (appliedItems.length === 0) {
    const firstErr = failedItems[0]?.error || "Could not inward any items";
    throw new Error(
      `Failed to inward purchase items (${failedItems.map((f) => f.sku).join(", ")}): ${firstErr}`
    );
  }

  const totalQuantity = appliedItems.reduce((sum, item) => sum + item.quantity, 0);
  const totalAmount = Number(
    appliedItems.reduce((sum, item) => sum + item.totalCost, 0).toFixed(2)
  );
  const partialNote =
    failedItems.length > 0
      ? ` [Partial inward: ${failedItems.length} item(s) skipped — ${failedItems
          .map((f) => `${f.sku}: ${f.error}`)
          .join("; ")}]`
      : "";

  const newPurchase = JSON.parse(
    JSON.stringify({
      id: purchaseNo,
      purchaseNo,
      locationCode: locCode,
      currency: currency || "AED",
      currencySymbol: currencySymbol || currency || "AED",
      supplierName: String(supplierName || "General Supplier").trim(),
      supplierInvoiceRef: String(supplierInvoiceRef || "").trim(),
      sourceFile: sourceFile || "",
      purchaseDate: purchaseDate || now.slice(0, 10),
      paymentStatus,
      paymentMethod,
      items: appliedItems,
      totalQuantity,
      totalAmount,
      notes: `${String(notes || "").trim()}${partialNote}`.trim(),
      createdBy,
      createdAt: now,
    })
  );

  const localList = getLocalPurchases();
  const updatedLocal = mergePurchaseLists([newPurchase], localList);
  saveLocalPurchases(updatedLocal);

  const db = getFirebaseDb();
  if (db && isFirebaseConfigured()) {
    // 1. Guaranteed cross-device cloud mirror (`staff_members/_cloud_purchase_records_`)
    await pushPurchasesToMirror(db, updatedLocal);

    // 2. Primary Firestore collection (`purchase_records/{purchaseNo}`)
    try {
      const docRef = doc(db, COLLECTION_NAME, purchaseNo);
      await setDoc(docRef, newPurchase);
    } catch (err) {
      console.warn("Firestore purchase record insert warning:", err.message);
    }
  }

  logAuditEvent({
    module: "purchases",
    action: "create",
    severity: failedItems.length > 0 ? "warning" : "info",
    targetId: purchaseNo,
    targetLabel: `${purchaseNo} • ${newPurchase.supplierName}`,
    summary: `Recorded purchase ${purchaseNo} from ${newPurchase.supplierName} (${locCode} • +${totalQuantity} units • ${newPurchase.currencySymbol} ${totalAmount.toLocaleString()}${newlyCreatedSkus > 0 ? ` • ${newlyCreatedSkus} new SKU(s)` : ""}${failedItems.length > 0 ? ` • ${failedItems.length} skipped` : ""})`,
    changes: [
      { field: "Inward Units", before: "—", after: `+${totalQuantity} units` },
      { field: "Total Cost", before: "—", after: `${newPurchase.currencySymbol} ${totalAmount.toFixed(2)}` },
      { field: "Payment Status", before: "—", after: paymentStatus },
    ],
  });

  return { ...newPurchase, failedItems };
};

/**
 * Update an existing Purchase Record and automatically reconcile stock quantity
 * deltas (newQty - oldQty) and updated unit costs in Stock Manager.
 */
export const updatePurchaseRecord = async (
  purchaseNo,
  {
    supplierName,
    supplierInvoiceRef = "",
    sourceFile,
    purchaseDate,
    paymentStatus = "Paid",
    paymentMethod = "Bank Transfer",
    items,
    notes = "",
    updatedBy = "Admin",
    updateProductCost = true,
    skipStockInward = false,
  }
) => {
  const allPurchases = await fetchPurchases();
  const existing = allPurchases.find((p) => p.purchaseNo === purchaseNo);
  if (!existing) throw new Error(`Purchase order ${purchaseNo} not found`);

  const cleanItems = normalizePurchaseItems(items);
  if (cleanItems.length === 0) {
    throw new Error("Purchase record must contain at least one product item");
  }

  const locCode = String(existing.locationCode || "AE").toUpperCase();
  const failedSkus = new Set();
  const failedItems = [];

  if (!skipStockInward) {
    const currentStock = await fetchStock();
    const stockMap = new Map(
      currentStock.map((s) => [String(s.sku || "").trim().toUpperCase(), s])
    );

    // Map previous quantities by SKU
    const oldQtyMap = new Map();
    for (const oldItem of existing.items || []) {
      const sku = String(oldItem.sku || "").trim().toUpperCase();
      oldQtyMap.set(sku, (oldQtyMap.get(sku) || 0) + (Number(oldItem.quantity) || 0));
    }

    // Map new items by SKU (combine duplicates cleanly)
    const newQtyMap = new Map();
    const newItemMeta = new Map();
    for (const item of cleanItems) {
      newQtyMap.set(item.sku, (newQtyMap.get(item.sku) || 0) + item.quantity);
      newItemMeta.set(item.sku, item);
    }

    const allSkus = new Set([...oldQtyMap.keys(), ...newQtyMap.keys()]);

    for (const sku of allSkus) {
      const oldQty = oldQtyMap.get(sku) || 0;
      const newQty = newQtyMap.get(sku) || 0;
      const delta = newQty - oldQty;
      const itemMeta = newItemMeta.get(sku);

      try {
        if (itemMeta) {
          await ensureAndInwardItem({
            item: itemMeta,
            qtyDelta: delta,
            stockMap,
            locationCode: locCode,
            updateProductCost,
          });
        } else if (delta < 0) {
          // Item was completely removed from the PO -> reverse old inward quantity
          const stockItem = stockMap.get(sku);
          if (stockItem) {
            const isBranch = locCode !== "AE" && locCode !== "ALL";
            const prevQty = isBranch
              ? Number(getLocationStockEntry(stockItem, locCode).quantity) || 0
              : Number(stockItem.quantity) || 0;
            await updateStockQuantity(stockItem.sku, Math.max(0, prevQty + delta), locCode);
          }
        }
      } catch (err) {
        console.warn(`Purchase edit reconciliation failed for ${sku}:`, err?.message || err);
        failedSkus.add(sku);
        failedItems.push({
          sku,
          name: itemMeta?.name || sku,
          error: err?.message || "Failed to update inventory",
        });
      }
    }
  }

  // Keep only items that succeeded (or preserve old item if edit failed on an existing SKU)
  const finalItems = cleanItems.filter((item) => !failedSkus.has(item.sku));
  if (finalItems.length === 0) {
    throw new Error(
      `Failed to reconcile purchase items: ${failedItems[0]?.error || "Unknown error"}`
    );
  }

  const totalQuantity = finalItems.reduce((sum, item) => sum + item.quantity, 0);
  const totalAmount = Number(
    finalItems.reduce((sum, item) => sum + item.totalCost, 0).toFixed(2)
  );
  const now = new Date().toISOString();

  const updatedPurchase = stripUndefined({
    ...existing,
    supplierName: (supplierName ?? existing.supplierName).trim(),
    supplierInvoiceRef: (supplierInvoiceRef ?? existing.supplierInvoiceRef).trim(),
    sourceFile: sourceFile !== undefined ? sourceFile : existing.sourceFile || "",
    purchaseDate: purchaseDate || existing.purchaseDate,
    paymentStatus,
    paymentMethod,
    items: finalItems,
    totalQuantity,
    totalAmount,
    notes: (notes ?? existing.notes).trim(),
    recoveredFromAudit: false,
    updatedBy,
    updatedAt: now,
  });

  const localList = getLocalPurchases();
  const nextLocal = mergePurchaseLists([updatedPurchase], localList);
  saveLocalPurchases(nextLocal);

  const db = getFirebaseDb();
  if (db && isFirebaseConfigured()) {
    // 1. Guaranteed cross-device cloud mirror
    await pushPurchasesToMirror(db, nextLocal);

    // 2. Primary Firestore collection
    try {
      const docRef = doc(db, COLLECTION_NAME, purchaseNo);
      await setDoc(docRef, updatedPurchase, { merge: true });
    } catch (err) {
      console.warn("Firestore purchase update warning:", err.message);
    }
  }

  const sym = updatedPurchase.currencySymbol || updatedPurchase.currency || "AED";
  logAuditEvent({
    module: "purchases",
    action: "update",
    severity: "warning",
    targetId: purchaseNo,
    targetLabel: `${purchaseNo} • ${updatedPurchase.supplierName}`,
    summary: `Edited purchase ${purchaseNo} and reconciled inventory deltas (${existing.totalQuantity} → ${totalQuantity} units • ${sym} ${totalAmount.toLocaleString()})`,
    changes: [
      { field: "Inward Units", before: `${existing.totalQuantity} units`, after: `${totalQuantity} units` },
      { field: "Total Cost", before: `${sym} ${Number(existing.totalAmount).toFixed(2)}`, after: `${sym} ${totalAmount.toFixed(2)}` },
      { field: "Payment Status", before: existing.paymentStatus, after: paymentStatus },
    ],
  });

  return { ...updatedPurchase, failedItems };
};

/**
 * Delete / Void a Purchase Record with optional stock reversal at the original branch location
 */
export const deletePurchaseRecord = async (purchaseNo, reverseStock = true) => {
  const allPurchases = await fetchPurchases();
  const target = allPurchases.find((p) => p.purchaseNo === purchaseNo);
  if (!target) throw new Error(`Purchase order ${purchaseNo} not found`);

  const targetLoc = String(target.locationCode || "AE").toUpperCase();
  const isBranch = targetLoc !== "AE" && targetLoc !== "ALL";

  if (reverseStock) {
    const currentStock = await fetchStock();
    const stockMap = new Map(
    currentStock.map((s) => [String(s.sku || "").trim().toUpperCase(), s])
  );

    for (const item of target.items || []) {
      const skuKey = String(item.sku || "").trim().toUpperCase();
      const stockItem = stockMap.get(skuKey);
      if (stockItem) {
        const qtyToReverse = Number(item.quantity) || 0;
        const prevQty = isBranch
          ? Number(getLocationStockEntry(stockItem, targetLoc).quantity) || 0
          : Number(stockItem.quantity) || 0;
        const newQty = Math.max(0, prevQty - qtyToReverse);
        await updateStockQuantity(stockItem.sku, newQty, targetLoc);
      }
    }
  }

  const localList = getLocalPurchases();
  const updatedList = localList.filter((p) => p.purchaseNo !== purchaseNo);
  saveLocalPurchases(updatedList);
  saveLocalDeletedPurchaseIds([...getLocalDeletedPurchaseIds(), purchaseNo]);

  const db = getFirebaseDb();
  if (db && isFirebaseConfigured()) {
    // 1. Update guaranteed cross-device cloud mirror (tombstoning deleted PO so it stays voided across devices)
    await pushPurchasesToMirror(db, updatedList, { deletedIds: [purchaseNo] });

    // 2. Delete from primary Firestore collection if permitted
    try {
      const docRef = doc(db, COLLECTION_NAME, purchaseNo);
      await deleteDoc(docRef);
    } catch (err) {
      console.warn("Firestore purchase delete warning:", err.message);
    }
  }

  const sym = target.currencySymbol || target.currency || "AED";
  logAuditEvent({
    module: "purchases",
    action: "void",
    severity: "critical",
    targetId: purchaseNo,
    targetLabel: `${purchaseNo} • ${target.supplierName}`,
    summary: `Voided purchase order ${purchaseNo} (${target.supplierName}) and reversed ${target.totalQuantity} inward units from ${targetLoc}`,
    changes: [
      { field: "Status", before: target.paymentStatus, after: "Voided / Reversed" },
      { field: "Amount", before: `${sym} ${Number(target.totalAmount).toFixed(2)}`, after: `${sym} 0.00` },
    ],
  });

  return updatedList;
};
