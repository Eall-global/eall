import { useState, useMemo, useRef } from "react";
import {
  FiSearch,
  FiPlus,
  FiAlertTriangle,
  FiCheckCircle,
  FiXCircle,
  FiDownload,
  FiRefreshCw,
  FiEdit2,
  FiPackage,
  FiGlobe,
  FiChevronLeft,
  FiChevronRight,
  FiChevronsLeft,
  FiChevronsRight,
  FiDollarSign,
  FiX,
  FiUpload,
  FiImage,
  FiRepeat,
} from "react-icons/fi";
import {
  updateProductDetails,
  updateLocationStock,
  syncCatalogToStock,
  addCustomProduct,
} from "../../services/stockService";
import { AedSymbol, AedPrice } from "../common/AedSymbol";
import ProductLedgerDrawer from "./ProductLedgerDrawer";
import PortalKpiGrid from "./PortalKpiGrid";
import { PortalFilterMenu, ActiveFilterChips } from "./PortalFilterMenu";
import { is2GExportOnlyItem } from "../../utils/exportRestriction";

const StockTable = ({
  stock = [],
  onStockChanged,
  onStockUpdated,
  isAdmin,
  invoices = [],
  purchases = [],
  activeLocationCode = "AE",
  activeLocationConfig = null,
  onRequestTransfer,
}) => {
  const locSymbol =
    activeLocationCode === "ALL"
      ? "AED"
      : activeLocationConfig?.currencySymbol || "AED";
  const locDecimals =
    activeLocationCode === "ALL"
      ? 2
      : activeLocationConfig?.decimals ?? 2;
  const isCountryBranch =
    activeLocationCode !== "ALL" &&
    !["AE", "CN", "HK"].includes(activeLocationCode);
  const [search, setSearch] = useState("");
  const [brandFilter, setBrandFilter] = useState("All");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All"); // All | in-stock | low-stock | out-of-stock
  const [sortBy, setSortBy] = useState("in-stock-first");
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState("");

  // Drawer State
  const [selectedProductForDrawer, setSelectedProductForDrawer] = useState(null);

  // Edit Modal State
  const [editingItem, setEditingItem] = useState(null);
  const [editName, setEditName] = useState("");
  const [editBrand, setEditBrand] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editCostPrice, setEditCostPrice] = useState("");
  const [editMargin, setEditMargin] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editOriginalPrice, setEditOriginalPrice] = useState("");
  const [editQty, setEditQty] = useState("");
  const [editAlert, setEditAlert] = useState("");
  const [editUaeExportOnly, setEditUaeExportOnly] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Pagination State & Ref (keyed to filters to avoid useEffect setState)
  const itemsPerPage = 10;
  const filterKey = `${search}|${brandFilter}|${categoryFilter}|${statusFilter}|${sortBy}`;
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 });
  const currentPage = pageState.key === filterKey ? pageState.page : 1;
  const setCurrentPage = (p) => setPageState({ key: filterKey, page: p });
  const tableRef = useRef(null);

  // New Product Modal State
  const [showAddProductModal, setShowAddProductModal] = useState(false);
  const [newSku, setNewSku] = useState("");
  const [newName, setNewName] = useState("");
  const [newBrand, setNewBrand] = useState("");
  const [newCategory] = useState("Electronics");
  const [newImage, setNewImage] = useState("");
  const [newCostPrice, setNewCostPrice] = useState(0);
  const [newMargin, setNewMargin] = useState(0);
  const [newPrice, setNewPrice] = useState(0);
  const [newOriginalPrice] = useState(0);
  const [newAlert, setNewAlert] = useState(3);
  const [newUaeExportOnly, setNewUaeExportOnly] = useState(false);

  const handleImageFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        alert("Image file size should be less than 2MB.");
        return;
      }
      const reader = new FileReader();
      reader.onload = (event) => {
        setNewImage(event.target.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const brands = useMemo(() => {
    const byLower = new Map();
    for (const s of stock) {
      const clean = s.brand ? String(s.brand).trim() : "";
      if (!clean) continue;
      const key = clean.toLowerCase();
      // Prefer mixed-case canonical brand (e.g. "Nokia" over "NOKIA") when both exist
      if (
        !byLower.has(key) ||
        (byLower.get(key) === byLower.get(key).toUpperCase() &&
          clean !== clean.toUpperCase())
      ) {
        byLower.set(key, clean);
      }
    }
    return Array.from(byLower.values()).sort((a, b) => a.localeCompare(b));
  }, [stock]);

  const categories = useMemo(() => {
    const list = Array.from(
      new Set(
        stock
          .map((s) => (s.category ? String(s.category).trim() : ""))
          .filter(Boolean)
      )
    );
    return list.sort((a, b) => a.localeCompare(b));
  }, [stock]);

  const filteredStock = useMemo(() => {
    const filtered = stock.filter((item) => {
      const itemBrand = (item.brand || "").trim();
      const itemCategory = (item.category || "").trim();
      const targetBrand = brandFilter.trim();
      const targetCategory = categoryFilter.trim();

      // Search
      if (search.trim()) {
        const q = search.toLowerCase().trim();
        const matches =
          (item.name || "").toLowerCase().includes(q) ||
          (item.sku || "").toLowerCase().includes(q) ||
          itemBrand.toLowerCase().includes(q) ||
          itemCategory.toLowerCase().includes(q);
        if (!matches) return false;
      }

      // Brand
      if (
        brandFilter !== "All" &&
        itemBrand.toLowerCase() !== targetBrand.toLowerCase()
      ) {
        return false;
      }

      // Category
      if (
        categoryFilter !== "All" &&
        itemCategory.toLowerCase() !== targetCategory.toLowerCase()
      ) {
        return false;
      }

      // Status
      if (statusFilter === "out-of-stock" && item.quantity > 0) return false;
      if (
        statusFilter === "low-stock" &&
        (item.quantity === 0 || item.quantity > item.minAlert)
      )
        return false;
      if (statusFilter === "in-stock" && item.quantity === 0) return false;
      if (statusFilter === "export-only" && !is2GExportOnlyItem(item)) return false;

      return true;
    });

    const alphaCompare = (a, b) =>
      String(a.brand || "").localeCompare(String(b.brand || "")) ||
      String(a.name || "").localeCompare(String(b.name || ""));

    return [...filtered].sort((a, b) => {
      const qtyA = Number(a.quantity) || 0;
      const qtyB = Number(b.quantity) || 0;

      if (sortBy === "name-asc") {
        return alphaCompare(a, b);
      }
      if (sortBy === "stock-desc") {
        return qtyB - qtyA || alphaCompare(a, b);
      }
      if (sortBy === "stock-asc") {
        return qtyA - qtyB || alphaCompare(a, b);
      }
      if (sortBy === "price-desc") {
        return (Number(b.price) || 0) - (Number(a.price) || 0) || alphaCompare(a, b);
      }
      if (sortBy === "updated-desc") {
        const tA = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
        const tB = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
        return tB - tA || alphaCompare(a, b);
      }

      // Default: "in-stock-first"
      // 1) In-stock items at active warehouse first (highest stock qty on top)
      const inStockDiff = (qtyB > 0 ? 1 : 0) - (qtyA > 0 ? 1 : 0);
      if (inStockDiff !== 0) return inStockDiff;
      if (qtyA > 0 && qtyB > 0) {
        return qtyB - qtyA || alphaCompare(a, b);
      }

      // 2) For country branches where local qty === 0, show items with Tier-1 Hub Supply available next
      const hubA = Number(a.supplyHubStock?.total) || 0;
      const hubB = Number(b.supplyHubStock?.total) || 0;
      const hubDiff = (hubB > 0 ? 1 : 0) - (hubA > 0 ? 1 : 0);
      if (hubDiff !== 0) return hubDiff;
      if (hubA > 0 && hubB > 0) {
        return hubB - hubA || alphaCompare(a, b);
      }

      // 3) Out-of-stock everywhere -> alphabetical by brand & name
      return alphaCompare(a, b);
    });
  }, [stock, search, brandFilter, categoryFilter, statusFilter, sortBy]);

  // Two-column unified Filter menu definition (Filter | Options)
  const filterSections = useMemo(() => {
    const inStockCount = stock.filter((s) => s.quantity > 0).length;
    const lowStockCount = stock.filter(
      (s) => s.quantity > 0 && s.quantity <= s.minAlert
    ).length;
    const outOfStockCount = stock.filter((s) => s.quantity === 0).length;

    return [
      {
        id: "sort",
        label: "Sort By",
        value: sortBy,
        defaultValue: "in-stock-first",
        onChange: setSortBy,
        options: [
          { value: "in-stock-first", label: "In Stock First (Default)" },
          { value: "stock-desc", label: "Stock: High → Low" },
          { value: "stock-asc", label: "Stock: Low → High" },
          { value: "name-asc", label: "Alphabetical (A → Z)" },
          { value: "price-desc", label: "Selling Price: High → Low" },
          { value: "updated-desc", label: "Recently Updated" },
        ],
      },
      {
        id: "status",
        label: "Status",
        value: statusFilter,
        defaultValue: "All",
        onChange: setStatusFilter,
        options: [
          { value: "All", label: "All Statuses", count: stock.length },
          { value: "in-stock", label: "In Stock", count: inStockCount },
          { value: "low-stock", label: "Low Stock", count: lowStockCount },
          { value: "out-of-stock", label: "Out of Stock", count: outOfStockCount },
          ...(activeLocationCode === "AE" || activeLocationCode === "ALL"
            ? [
                {
                  value: "export-only",
                  label: "2G Export Only (UAE)",
                  count: stock.filter((s) => is2GExportOnlyItem(s)).length,
                },
              ]
            : []),
        ],
      },
      {
        id: "brand",
        label: "Brand",
        value: brandFilter,
        defaultValue: "All",
        onChange: setBrandFilter,
        options: [
          { value: "All", label: "All Brands", count: stock.length },
          ...brands.map((b) => ({
            value: b,
            label: b,
            count: stock.filter(
              (s) => (s.brand || "").trim().toLowerCase() === b.toLowerCase()
            ).length,
          })),
        ],
      },
      {
        id: "category",
        label: "Category",
        value: categoryFilter,
        defaultValue: "All",
        onChange: setCategoryFilter,
        options: [
          { value: "All", label: "All Categories", count: stock.length },
          ...categories.map((c) => ({
            value: c,
            label: c,
            count: stock.filter(
              (s) => (s.category || "").trim().toLowerCase() === c.toLowerCase()
            ).length,
          })),
        ],
      },
    ];
  }, [stock, brands, categories, brandFilter, categoryFilter, statusFilter, sortBy, activeLocationCode]);

  const handleResetFilters = () => {
    setBrandFilter("All");
    setCategoryFilter("All");
    setStatusFilter("All");
    setSortBy("in-stock-first");
  };

  // Pagination Calculations
  const totalItems = filteredStock.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
  const validPage = Math.min(Math.max(1, currentPage), totalPages);

  const startIndex = (validPage - 1) * itemsPerPage;
  const endIndex = Math.min(totalItems, startIndex + itemsPerPage);

  const paginatedStock = useMemo(() => {
    return filteredStock.slice(startIndex, endIndex);
  }, [filteredStock, startIndex, endIndex]);

  const handlePageChange = (newPage) => {
    const pageNum = Math.max(1, Math.min(newPage, totalPages));
    setCurrentPage(pageNum);
    if (tableRef.current) {
      tableRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const getPageNumbers = () => {
    const pages = [];
    const maxVisible = 5;
    if (totalPages <= maxVisible) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      let start = Math.max(1, validPage - 2);
      let end = Math.min(totalPages, start + maxVisible - 1);
      if (end - start < maxVisible - 1) {
        start = Math.max(1, end - maxVisible + 1);
      }
      for (let i = start; i <= end; i++) pages.push(i);
    }
    return pages;
  };

  // Summary Metrics
  const metrics = useMemo(() => {
    const totalSkus = stock.length;
    const totalUnits = stock.reduce((sum, s) => sum + s.quantity, 0);
    const lowStockCount = stock.filter(
      (s) => s.quantity > 0 && s.quantity <= s.minAlert
    ).length;
    const outOfStockCount = stock.filter((s) => s.quantity === 0).length;
    const totalValuation = stock.reduce(
      (sum, s) => sum + (Number(s.price || (s.costPrice + s.margin) || 0) * Number(s.quantity || 0)),
      0
    );
    return { totalSkus, totalUnits, lowStockCount, outOfStockCount, totalValuation };
  }, [stock]);

  const handleSync = async () => {
    setSyncing(true);
    setSyncMessage("");
    try {
      const res = await syncCatalogToStock();
      setSyncMessage(`Successfully synced ${res.total} products to Cloud Firestore!`);
      setTimeout(() => setSyncMessage(""), 4000);
      if (onStockChanged) onStockChanged();
      if (onStockUpdated) onStockUpdated();
    } catch (err) {
      setSyncMessage(`Sync warning: ${err.message || "Check connection"}`);
      setTimeout(() => setSyncMessage(""), 4000);
    } finally {
      setSyncing(false);
    }
  };

  const handleOpenEdit = (item) => {
    setEditingItem(item);
    setEditName(item.name || "");
    setEditBrand(item.brand || "");
    setEditCategory(item.category || "");

    const cost = item.costPrice !== undefined ? Number(item.costPrice) : 0;
    const currentPrice = Number(item.price) || 0;
    const margin = item.margin !== undefined ? Number(item.margin) : Math.max(0, currentPrice - cost);

    setEditCostPrice(cost);
    setEditMargin(margin);
    setEditPrice(currentPrice > 0 ? currentPrice : cost + margin);
    setEditOriginalPrice(item.originalPrice ?? "");
    setEditQty(item.quantity ?? 0);
    setEditAlert(item.minAlert ?? 3);
    setEditUaeExportOnly(is2GExportOnlyItem(item));
  };

  // Live Auto-reconcile Selling Price when Cost or Margin changes
  const handleCostChange = (val) => {
    setEditCostPrice(val);
    const c = parseFloat(val) || 0;
    const m = parseFloat(editMargin) || 0;
    setEditPrice((c + m).toFixed(2));
  };

  const handleMarginChange = (val) => {
    setEditMargin(val);
    const c = parseFloat(editCostPrice) || 0;
    const m = parseFloat(val) || 0;
    setEditPrice((c + m).toFixed(2));
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingItem) return;
    setIsSaving(true);
    try {
      const cost = parseFloat(editCostPrice) || 0;
      const margin = parseFloat(editMargin) || 0;
      const selling = parseFloat(editPrice) || (cost + margin);
      const original = editOriginalPrice ? parseFloat(editOriginalPrice) : 0;

      if (activeLocationCode !== "AE" && activeLocationCode !== "ALL") {
        // Multi-warehouse update: modifies ONLY the active country/hub's local quantity & price
        await updateLocationStock(editingItem.sku, activeLocationCode, {
          quantity: editQty,
          costLocal: cost,
          priceLocal: selling,
          minAlert: editAlert,
        });
      } else {
        await updateProductDetails(editingItem.sku, {
          name: editName,
          brand: editBrand,
          category: editCategory,
          costPrice: cost,
          margin: margin,
          price: selling,
          originalPrice: original,
          quantity: editQty,
          minAlert: editAlert,
          uaeExportOnly: editUaeExportOnly,
        });
      }
      setEditingItem(null);
      if (onStockChanged) onStockChanged();
      if (onStockUpdated) onStockUpdated();
    } catch (err) {
      console.error("Save edit error:", err);
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddProduct = async (e) => {
    e.preventDefault();
    if (!newSku.trim() || !newName.trim()) return;

    const cost = parseFloat(newCostPrice) || 0;
    const margin = parseFloat(newMargin) || 0;
    const price = parseFloat(newPrice) || (cost + margin);

    await addCustomProduct({
      sku: newSku,
      name: newName,
      brand: newBrand,
      category: newCategory,
      image: newImage || "/logo.png",
      quantity: 0, // Stock enters strictly through Purchase Records procurement
      costPrice: cost,
      margin: margin,
      price: price,
      originalPrice: newOriginalPrice,
      minAlert: newAlert,
      uaeExportOnly: newUaeExportOnly,
    });

    setShowAddProductModal(false);
    setNewSku("");
    setNewName("");
    setNewBrand("");
    setNewImage("");
    setNewCostPrice(0);
    setNewMargin(0);
    setNewPrice(0);
    setNewUaeExportOnly(false);
    if (onStockChanged) onStockChanged();
    if (onStockUpdated) onStockUpdated();
  };

  // CSV Export with Cost, Margin & Selling Price
  const handleExportCSV = () => {
    const headers = [
      "SKU",
      "Product Name",
      "Brand",
      "Category",
      "Quantity",
      `Cost Price (${locSymbol})`,
      `Margin (${locSymbol})`,
      `Selling Price (${locSymbol})`,
      `Original Price (${locSymbol})`,
      "Min Alert",
    ];
    const rows = filteredStock.map((i) => [
      `"${i.sku}"`,
      `"${i.name.replace(/"/g, '""')}"`,
      `"${i.brand}"`,
      `"${i.category}"`,
      i.quantity,
      i.costPrice || 0,
      i.margin || 0,
      i.price || ((i.costPrice || 0) + (i.margin || 0)),
      i.originalPrice || 0,
      i.minAlert,
    ]);

    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute(
      "download",
      `EALL_Inventory_Stock_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-4 sm:space-y-5 text-left">
      {/* 📊 SUMMARY METRICS CARDS */}
      <PortalKpiGrid
        items={[
          {
            id: "skus",
            label: "Total SKUs",
            value: metrics.totalSkus,
            icon: FiPackage,
            tone: "sky",
          },
          {
            id: "units",
            label: "Total Units",
            value: metrics.totalUnits,
            icon: FiCheckCircle,
            tone: "emerald",
            valueClassName: "text-slate-900 dark:text-white",
          },
          {
            id: "low",
            label: "Low Stock",
            value: metrics.lowStockCount,
            icon: FiAlertTriangle,
            tone: "amber",
          },
          {
            id: "valuation",
            label: "Stock Valuation",
            value: (
              <AedPrice
                amount={metrics.totalValuation}
                symbol={locSymbol}
                decimals={0}
                className="font-mono font-black text-sky-900 dark:text-sky-300"
              />
            ),
            icon: FiDollarSign,
            tone: "indigo",
          },
        ]}
      />

      {/* 🛠️ CONTROLS & ACTIONS BAR */}
      <div className="p-3 sm:p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3 transition-colors">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-3">
          {/* Search Input + Unified Filter Icon */}
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-0">
              <FiSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 text-base" />
              <input
                type="text"
                placeholder="Search by product name, SKU, brand, or category..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-10 pl-10 pr-4 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-sky-600 dark:focus:border-sky-500 transition"
              />
            </div>

            {/* Unified Two-Column Filter Menu Trigger (Desktop inline next to search) */}
            <div className="hidden md:block">
              <PortalFilterMenu
                sections={filterSections}
                onResetAll={handleResetFilters}
                resultCount={filteredStock.length}
                resultLabel="products"
              />
            </div>
          </div>

          {/* Action Buttons (Mobile: icon-only Filter/Export/Sync + Add Product on one single row) */}
          <div className="flex items-center gap-2">
            {/* Unified Two-Column Filter Trigger on Mobile */}
            <div className="md:hidden">
              <PortalFilterMenu
                sections={filterSections}
                onResetAll={handleResetFilters}
                resultCount={filteredStock.length}
                resultLabel="products"
              />
            </div>

            {/* Export CSV (Icon-only on mobile, icon + text on desktop) */}
            <button
              type="button"
              onClick={handleExportCSV}
              aria-label="Export CSV"
              title="Export filtered stock as CSV"
              className="inline-flex items-center justify-center gap-1.5 w-10 h-10 md:w-auto md:px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition cursor-pointer shrink-0"
            >
              <FiDownload className="text-[16px] md:text-sm" />
              <span className="hidden md:inline">Export CSV</span>
            </button>

            {/* Sync from Catalog (Icon-only on mobile, icon + text on desktop) */}
            <button
              type="button"
              onClick={handleSync}
              disabled={syncing}
              aria-label={syncing ? "Syncing catalog" : "Sync Catalog"}
              title="Sync catalog to Firestore"
              className="inline-flex items-center justify-center gap-1.5 w-10 h-10 md:w-auto md:px-3.5 rounded-xl bg-sky-50 dark:bg-sky-500/15 hover:bg-sky-100 dark:hover:bg-sky-500/25 text-sky-800 dark:text-sky-300 border border-sky-200/60 dark:border-sky-500/25 text-xs font-semibold transition cursor-pointer disabled:opacity-50 shrink-0"
            >
              <FiRefreshCw className={`text-[16px] md:text-sm ${syncing ? "animate-spin" : ""}`} />
              <span className="hidden md:inline">{syncing ? "Syncing..." : "Sync Catalog"}</span>
            </button>

            {/* Add Custom Product (Admin Only) */}
            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowAddProductModal(true)}
                className="ml-auto md:ml-0 inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-xl bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs font-bold transition shadow-xs cursor-pointer whitespace-nowrap"
              >
                <FiPlus className="text-sm" />
                <span>Add Product</span>
              </button>
            )}
          </div>
        </div>

        {/* Sync message banner */}
        {syncMessage && (
          <div className="p-3 bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/25 rounded-xl text-xs font-semibold text-sky-900 dark:text-sky-200 flex items-center gap-2">
            <FiCheckCircle className="text-emerald-600 dark:text-emerald-400 text-sm shrink-0" />
            <span>{syncMessage}</span>
          </div>
        )}

        {/* Active Filter Chips (Only visible when a filter is applied) */}
        <ActiveFilterChips
          sections={filterSections}
          onResetAll={handleResetFilters}
        />
      </div>

      {/* 📦 INVENTORY TABLE */}
      <div
        ref={tableRef}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden transition-colors"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50/90 dark:bg-slate-800/70 border-b border-slate-200/80 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-[11px] font-bold uppercase tracking-wider">
                <th className="py-3.5 px-4">Product &amp; SKU</th>
                <th className="py-3.5 px-4">Brand &amp; Category</th>
                {isAdmin && (
                  <th className="py-3.5 px-3 text-right whitespace-nowrap">
                    Cost (<AedSymbol symbol={locSymbol} />)
                  </th>
                )}
                {isAdmin && (
                  <th className="py-3.5 px-3 text-center whitespace-nowrap">
                    Margin (<AedSymbol symbol={locSymbol} />)
                  </th>
                )}
                <th className="py-3.5 px-4 text-right whitespace-nowrap">
                  Selling Price (<AedSymbol symbol={locSymbol} />)
                </th>
                <th className="py-3.5 px-4 text-center whitespace-nowrap">
                  {activeLocationCode === "ALL"
                    ? "Global Units"
                    : `${activeLocationCode} Stock`}
                </th>
                <th className="py-3.5 px-4 text-center">Status</th>
                {(isAdmin || onRequestTransfer) && (
                  <th className="py-3.5 px-4 text-right">Actions</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-medium text-slate-700 dark:text-slate-300">
              {paginatedStock.length === 0 ? (
                <tr>
                  <td
                    colSpan={isAdmin ? 8 : 5}
                    className="py-12 text-center text-slate-400 dark:text-slate-500"
                  >
                    <FiPackage className="text-3xl mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                    <p className="text-sm font-semibold">No stock items found matching your filters.</p>
                  </td>
                </tr>
              ) : (
                paginatedStock.map((item) => {
                  const isOutOfStock = item.quantity === 0;
                  const isLowStock = !isOutOfStock && item.quantity <= item.minAlert;
                  const cost = Number(item.costPrice || 0);
                  const margin = Number(item.margin || 0);
                  const sellingPrice = Number(item.price || (cost + margin) || 0);
                  const originalPrice = Number(item.originalPrice || 0);
                  const hasDiscount = originalPrice > sellingPrice && sellingPrice > 0;

                  return (
                    <tr
                      key={item.sku}
                      onClick={() => setSelectedProductForDrawer(item)}
                      className="hover:bg-sky-50/60 dark:hover:bg-slate-800/60 cursor-pointer transition-colors group"
                      title="Click product to view sales and stock movements ledger"
                    >
                      {/* Product & SKU */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          {item.image && (
                            <img
                              src={item.image}
                              alt={item.name}
                              className="w-10 h-10 object-contain rounded-lg bg-slate-50 dark:bg-white p-1 border border-slate-100 dark:border-slate-700 shrink-0"
                              onError={(e) => {
                                e.target.style.display = "none";
                              }}
                            />
                          )}
                          <div className="min-w-0">
                            {(() => {
                              const inferredStorage =
                                item.storage ||
                                (() => {
                                  const m = (item.sku || "").match(/-(128|256|512|1024|1TB|2TB)(?:GB)?/i);
                                  if (m) {
                                    const raw = m[1].toUpperCase();
                                    return raw.endsWith("TB") || raw.endsWith("GB") ? raw : `${raw}GB`;
                                  }
                                  return null;
                                })();
                              const hasStorageInName = inferredStorage && item.name.toLowerCase().includes(inferredStorage.toLowerCase());

                              return (
                                <>
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <p className="font-bold text-slate-900 dark:text-slate-100 truncate max-w-xs sm:max-w-md">
                                      {item.name}
                                    </p>
                                    {inferredStorage && !hasStorageInName && (
                                      <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-500/25 shrink-0">
                                        {inferredStorage}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs font-mono text-slate-400 dark:text-slate-500 font-medium">
                                    {item.sku}
                                  </p>
                                  {/* Read-Only Hub Stock Available Badge for Country Staff (Dubai AE / China CN / HK) */}
                                  {isCountryBranch && item.supplyHubStock && (
                                    <div className="mt-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-indigo-50/90 dark:bg-indigo-500/15 border border-indigo-200/80 dark:border-indigo-500/30 text-[10px] font-mono font-bold text-indigo-800 dark:text-indigo-300">
                                      <span>Hub Avail:</span>
                                      <span>AE {item.supplyHubStock.AE}</span>
                                      <span>·</span>
                                      <span>CN {item.supplyHubStock.CN}</span>
                                      <span>·</span>
                                      <span>HK {item.supplyHubStock.HK}</span>
                                    </div>
                                  )}
                                </>
                              );
                            })()}
                          </div>
                        </div>
                      </td>

                      {/* Brand & Category */}
                      <td className="py-3.5 px-4">
                        <span className="inline-block px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-500/15 text-sky-800 dark:text-sky-300 text-xs font-bold mb-0.5">
                          {item.brand}
                        </span>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate max-w-[140px]">
                          {item.category}
                        </p>
                      </td>

                      {/* Cost Price (Admin Only) */}
                      {isAdmin && (
                        <td className="py-3.5 px-3 text-right font-mono text-slate-600 dark:text-slate-400 text-xs whitespace-nowrap">
                          <AedPrice amount={cost} symbol={locSymbol} decimals={locDecimals} />
                        </td>
                      )}

                      {/* Margin (Admin Only - Centered) */}
                      {isAdmin && (
                        <td className="py-3.5 px-3 text-center font-mono whitespace-nowrap">
                          <span className="inline-flex items-center justify-center gap-1 font-bold text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50/90 dark:bg-emerald-500/15 px-2.5 py-0.5 rounded-lg border border-emerald-200/80 dark:border-emerald-500/25">
                            <span>+</span>
                            <AedPrice amount={margin} symbol={locSymbol} decimals={locDecimals} symbolClassName="text-emerald-600 dark:text-emerald-400" />
                          </span>
                        </td>
                      )}

                      {/* Selling Price */}
                      <td className="py-3.5 px-4 text-right font-mono whitespace-nowrap">
                        <div className="flex flex-col items-end">
                          <AedPrice amount={sellingPrice} symbol={locSymbol} decimals={locDecimals} className="font-bold text-slate-950 dark:text-white text-sm" />
                          {hasDiscount && (
                            <span className="text-[10px] text-slate-400 dark:text-slate-500 line-through">
                              <AedPrice amount={originalPrice} symbol={locSymbol} decimals={locDecimals} />
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Available Stock */}
                      <td className="py-3.5 px-4 text-center font-mono font-bold whitespace-nowrap">
                        <div className="flex flex-col items-center gap-1">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-xl text-xs font-extrabold ${isOutOfStock
                              ? "bg-rose-100/80 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/25"
                              : isLowStock
                                ? "bg-amber-100/80 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/25"
                                : "bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200/60 dark:border-slate-700"
                              }`}
                          >
                            {item.quantity} <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold ml-1">units</span>
                          </span>
                          {Number(item.inTransitIn) > 0 && (
                            <span className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/15 px-2 py-0.5 rounded-full">
                              +{item.inTransitIn} in transit
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Status Badge + UAE 2G Export-Only Indicator */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <div className="inline-flex flex-col items-center gap-1">
                          {isOutOfStock ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-xs font-bold">
                              <FiXCircle /> Out
                            </span>
                          ) : isLowStock ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-bold">
                              <FiAlertTriangle /> Low ({item.quantity})
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                              <FiCheckCircle /> In Stock
                            </span>
                          )}

                          {(activeLocationCode === "AE" || activeLocationCode === "ALL") &&
                            is2GExportOnlyItem(item) && (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300 border border-amber-300/80 dark:border-amber-500/30 text-[10px] font-extrabold"
                                title="2G GSM Device — For Re-Export Outside UAE Only (TDRA)"
                              >
                                <FiGlobe className="text-[9.5px]" />
                                <span>2G · Export Only</span>
                              </span>
                            )}
                        </div>
                      </td>

                      {/* Actions: Request Transfer + Admin Edit */}
                      {(isAdmin || onRequestTransfer) && (
                        <td className="py-3.5 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center justify-end gap-1">
                            {onRequestTransfer && (isCountryBranch || isAdmin) && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onRequestTransfer(item);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/15 hover:bg-indigo-100 dark:hover:bg-indigo-500/25 rounded-lg transition cursor-pointer"
                                title="Request Stock Transfer from Dubai / China / HK Hub"
                              >
                                <FiRepeat className="text-xs" />
                                <span className="hidden xl:inline">Transfer</span>
                              </button>
                            )}
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenEdit(item);
                                }}
                                className="p-2 text-slate-400 dark:text-slate-500 hover:text-sky-700 dark:hover:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-500/15 rounded-xl transition cursor-pointer"
                                title={`Edit [${activeLocationCode}] Stock & Pricing`}
                              >
                                <FiEdit2 className="text-base" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* 📄 PAGINATION CONTROLS */}
        {totalPages > 1 && (
          <div className="p-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <p className="text-slate-500 dark:text-slate-400 font-medium">
              Showing{" "}
              <strong className="text-slate-900 dark:text-white font-mono">{startIndex + 1}</strong> to{" "}
              <strong className="text-slate-900 dark:text-white font-mono">{endIndex}</strong> of{" "}
              <strong className="text-slate-900 dark:text-white font-mono">{totalItems}</strong> items
            </p>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handlePageChange(1)}
                disabled={validPage === 1}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                title="First Page"
              >
                <FiChevronsLeft />
              </button>
              <button
                type="button"
                onClick={() => handlePageChange(validPage - 1)}
                disabled={validPage === 1}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                title="Previous Page"
              >
                <FiChevronLeft />
              </button>

              {getPageNumbers().map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => handlePageChange(p)}
                  className={`w-8 h-8 rounded-lg font-bold font-mono transition cursor-pointer ${validPage === p
                    ? "bg-slate-900 dark:bg-sky-600 text-white shadow-2xs"
                    : "border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                >
                  {p}
                </button>
              ))}

              <button
                type="button"
                onClick={() => handlePageChange(validPage + 1)}
                disabled={validPage === totalPages}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                title="Next Page"
              >
                <FiChevronRight />
              </button>
              <button
                type="button"
                onClick={() => handlePageChange(totalPages)}
                disabled={validPage === totalPages}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                title="Last Page"
              >
                <FiChevronsRight />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 🛠️ ADMIN EDIT MODAL (Optimized for iPhone 14 Pro Max & all screens) */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-7 w-full max-w-lg shadow-2xl space-y-4 my-6 text-left border border-slate-200/80 dark:border-slate-800">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                    Edit Product &amp; Pricing
                  </h3>
                  <span className="px-2 py-0.5 rounded-lg bg-sky-50 dark:bg-sky-500/15 text-sky-800 dark:text-sky-300 text-xs font-mono font-bold border border-sky-200 dark:border-sky-500/25">
                    {editingItem.sku}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Controller adjustments sync live to Cloud Firestore globally.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition cursor-pointer"
              >
                <FiX className="text-lg" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              {/* Product Name */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                  Product Full Name
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl text-xs sm:text-sm font-semibold outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-sky-600 dark:focus:border-sky-500 transition"
                  required
                />
              </div>

              {/* Brand & Category (Clean 2-column grid) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                    Brand
                  </label>
                  <input
                    type="text"
                    value={editBrand}
                    onChange={(e) => setEditBrand(e.target.value)}
                    className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl text-xs sm:text-sm outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-sky-600 dark:focus:border-sky-500 transition"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                    Category
                  </label>
                  <input
                    type="text"
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl text-xs sm:text-sm outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-sky-600 dark:focus:border-sky-500 transition"
                    required
                  />
                </div>
              </div>

              {/* 💰 CONTROLLER PRICING ENGINE BOX */}
              <div className="p-3.5 sm:p-4 rounded-2xl bg-sky-50/70 dark:bg-sky-500/10 border border-sky-100/80 dark:border-sky-500/20 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-sky-900 dark:text-sky-300 font-bold text-xs">
                    <FiDollarSign className="text-sky-700 dark:text-sky-400" />
                    <span>Controller Pricing Engine</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300">
                    Selling = Cost + Margin
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {/* Cost Price */}
                  <div>
                    <label className="text-[10.5px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1 h-5 flex items-center gap-1">
                      <span>Cost Price</span> (<AedSymbol className="text-xs" />)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      value={editCostPrice}
                      onChange={(e) => handleCostChange(e.target.value)}
                      className="w-full py-2 px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-xs sm:text-sm font-bold text-slate-900 dark:text-white outline-none focus:border-sky-600 dark:focus:border-sky-500 transition"
                      required
                    />
                  </div>

                  {/* Profit Margin */}
                  <div>
                    <label className="text-[10.5px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1 h-5 flex items-center gap-1">
                      <span>Margin</span> (<AedSymbol className="text-xs" />)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      value={editMargin}
                      onChange={(e) => handleMarginChange(e.target.value)}
                      className="w-full py-2 px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-xs sm:text-sm font-bold text-emerald-700 dark:text-emerald-400 outline-none focus:border-sky-600 dark:focus:border-sky-500 transition"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1 border-t border-sky-100 dark:border-sky-500/20">
                  {/* Selling Price */}
                  <div>
                    <label className="text-[10.5px] font-bold text-sky-900 dark:text-sky-300 uppercase tracking-wider mb-1 h-5 flex items-center gap-1">
                      <span>Selling Price</span> (<AedSymbol className="text-xs" />)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={editPrice}
                      onChange={(e) => setEditPrice(e.target.value)}
                      className="w-full py-2 px-3 bg-white dark:bg-slate-900 border-2 border-sky-500 rounded-xl font-mono text-xs sm:text-sm font-black text-sky-950 dark:text-sky-300 outline-none transition"
                      required
                    />
                  </div>

                  {/* MSRP / Original Price */}
                  <div>
                    <label className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1 h-5 flex items-center gap-1">
                      <span>Original / List</span> (<AedSymbol className="text-xs" />)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Optional"
                      value={editOriginalPrice}
                      onChange={(e) => setEditOriginalPrice(e.target.value)}
                      className="w-full py-2 px-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-xs sm:text-sm text-slate-700 dark:text-slate-300 outline-none focus:border-sky-600 dark:focus:border-sky-500 transition"
                    />
                  </div>
                </div>
              </div>

              {/* 📦 INVENTORY & ALERTS */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1 h-5 flex items-center">
                    Stock Quantity
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={editQty}
                    onChange={(e) => setEditQty(e.target.value)}
                    className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-mono text-xs sm:text-sm font-bold outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-sky-600 dark:focus:border-sky-500 transition"
                    required
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1 h-5 flex items-center">
                    Min Stock Alert
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={editAlert}
                    onChange={(e) => setEditAlert(e.target.value)}
                    className="w-full py-2.5 px-3.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-mono text-xs sm:text-sm font-bold outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-sky-600 dark:focus:border-sky-500 transition"
                    required
                  />
                </div>
              </div>

              {/* UAE 2G Re-Export Restriction Toggle (Shown on AE / ALL HQ) */}
              {(activeLocationCode === "AE" || activeLocationCode === "ALL") && (
                <label className="p-3 bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/25 rounded-xl flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editUaeExportOnly}
                    onChange={(e) => setEditUaeExportOnly(e.target.checked)}
                    className="mt-0.5 rounded text-amber-600 cursor-pointer"
                  />
                  <div className="text-xs">
                    <span className="font-bold text-amber-950 dark:text-amber-200 block">
                      UAE Market: For Export Only (2G / Non-TDRA Local Network)
                    </span>
                    <span className="text-[10.5px] text-amber-800/85 dark:text-amber-300/80 block mt-0.5">
                      Marks this item as &ldquo;2G · Export Only&rdquo; on the UAE (/ae) storefront while keeping normal retail checkout active in Africa &amp; export branches.
                    </span>
                  </div>
                </label>
              )}

              {/* Live sync note */}
              <div className="p-2.5 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 font-medium">
                <FiGlobe className="text-sky-600 dark:text-sky-400 text-xs shrink-0" />
                <span>Saves directly to Cloud Firestore &amp; updates live globally.</span>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="px-4 py-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-xs font-semibold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2.5 bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-50 shadow-md"
                >
                  {isSaving ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADMIN ADD PRODUCT MODAL */}
      {showAddProductModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-7 w-full max-w-lg shadow-2xl my-6 text-left border border-slate-200/80 dark:border-slate-800">
            <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white mb-1">
              Add New Product to Inventory
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Enter product details, pricing, and stock to save to Cloud Firestore.
            </p>

            <form onSubmit={handleAddProduct} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                    SKU Code *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. SONY-WH1000XM5"
                    value={newSku}
                    onChange={(e) => setNewSku(e.target.value)}
                    className="w-full py-2 px-3 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl font-mono text-xs outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-sky-600 dark:focus:border-sky-500 uppercase font-bold"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                    Brand *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Sony, Apple, Samsung"
                    value={newBrand}
                    onChange={(e) => setNewBrand(e.target.value)}
                    className="w-full py-2 px-3 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl text-xs outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-sky-600 dark:focus:border-sky-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1">
                  Product Full Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Sony WH-1000XM5 Wireless Noise Canceling Headphones"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full py-2 px-3 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl text-xs outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-sky-600 dark:focus:border-sky-500 font-semibold"
                />
              </div>

              <div className="p-3 bg-sky-50 dark:bg-sky-500/10 rounded-2xl border border-sky-100 dark:border-sky-500/20 grid grid-cols-3 gap-2 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 text-[10px] mb-1">
                    Cost ({locSymbol})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newCostPrice}
                    onChange={(e) => {
                      setNewCostPrice(e.target.value);
                      const c = parseFloat(e.target.value) || 0;
                      const m = parseFloat(newMargin) || 0;
                      setNewPrice((c + m).toFixed(2));
                    }}
                    className="w-full py-1.5 px-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono text-xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 text-[10px] mb-1">
                    Margin ({locSymbol})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={newMargin}
                    onChange={(e) => {
                      setNewMargin(e.target.value);
                      const c = parseFloat(newCostPrice) || 0;
                      const m = parseFloat(e.target.value) || 0;
                      setNewPrice((c + m).toFixed(2));
                    }}
                    className="w-full py-1.5 px-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg font-mono text-xs text-emerald-700 dark:text-emerald-400 font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-sky-900 dark:text-sky-300 text-[10px] mb-1">
                    Selling ({locSymbol})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={newPrice}
                    onChange={(e) => setNewPrice(e.target.value)}
                    className="w-full py-1.5 px-2 bg-white dark:bg-slate-900 border-2 border-sky-500 rounded-lg font-mono text-xs font-black text-sky-900 dark:text-sky-300"
                  />
                </div>
              </div>

              {/* Product Image Field (Optional) */}
              <div className="p-3 bg-slate-50 dark:bg-slate-800/70 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2">
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                  Product Image <span className="text-slate-400 dark:text-slate-500 font-normal lowercase">(optional)</span>
                </label>

                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-xl border border-slate-200 dark:border-slate-700 bg-white p-1 flex items-center justify-center shrink-0 overflow-hidden">
                    {newImage ? (
                      <img
                        src={newImage}
                        alt="Preview"
                        className="w-full h-full object-contain"
                        onError={(e) => {
                          e.target.src = "/logo.png";
                        }}
                      />
                    ) : (
                      <FiImage className="text-2xl text-slate-300" />
                    )}
                  </div>

                  <div className="flex-1 space-y-1.5">
                    <input
                      type="url"
                      placeholder="Paste Image URL (https://...)"
                      value={newImage}
                      onChange={(e) => setNewImage(e.target.value)}
                      className="w-full py-1.5 px-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg text-xs outline-none focus:border-sky-600 dark:focus:border-sky-500"
                    />

                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-lg text-[11px] font-semibold cursor-pointer transition">
                        <FiUpload className="text-xs" />
                        <span>Upload File</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleImageFileChange}
                          className="hidden"
                        />
                      </label>

                      {newImage && (
                        <button
                          type="button"
                          onClick={() => setNewImage("")}
                          className="text-[11px] text-rose-600 dark:text-rose-400 hover:underline font-medium cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Min Stock Alert (Stock starts at 0, procured via Purchase Records) */}
              <div className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-800/70 rounded-2xl border border-slate-200 dark:border-slate-700">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    Min Stock Alert
                  </label>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    Initial stock starts at 0. Procurement is recorded via Purchase Records.
                  </p>
                </div>
                <input
                  type="number"
                  min="1"
                  required
                  value={newAlert}
                  onChange={(e) => setNewAlert(e.target.value)}
                  className="w-20 py-1.5 px-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-lg font-mono text-xs text-center font-bold outline-none focus:border-sky-600 dark:focus:border-sky-500"
                />
              </div>

              <label className="p-3 bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/25 rounded-2xl flex items-start gap-2.5 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={newUaeExportOnly}
                  onChange={(e) => setNewUaeExportOnly(e.target.checked)}
                  className="mt-0.5 rounded text-amber-600 cursor-pointer"
                />
                <div>
                  <span className="font-bold text-amber-950 dark:text-amber-200 block">
                    UAE Export Only (2G GSM Feature Phone)
                  </span>
                  <span className="text-[10.5px] text-amber-800/85 dark:text-amber-300/80 block mt-0.5">
                    Restricts UAE domestic SIM usage and routes UAE storefront buyers to B2B Export Inquiry.
                  </span>
                </div>
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddProductModal(false)}
                  className="px-4 py-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-xs font-semibold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white rounded-xl text-xs font-bold transition cursor-pointer shadow-md"
                >
                  Add Product
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 🧭 RIGHT-SIDE PRODUCT SALES & STOCK LEDGER DRAWER */}
      {selectedProductForDrawer && (
        <ProductLedgerDrawer
          product={
            stock.find((s) => s.sku === selectedProductForDrawer.sku) ||
            selectedProductForDrawer
          }
          invoices={invoices}
          purchases={purchases}
          onClose={() => setSelectedProductForDrawer(null)}
          onOpenEdit={(item) => handleOpenEdit(item)}
        />
      )}
    </div>
  );
};

export default StockTable;
