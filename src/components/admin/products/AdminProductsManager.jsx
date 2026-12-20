/**
 * @file AdminProductsManager.jsx
 * @description Coordinator for Shopify-style Admin Product Manager:
 * manages Master Catalog (List / Create / Edit / CSV / Seller Submissions).
 */
import { useState, useEffect, useCallback } from 'react';
import { X } from '../../icons.jsx';
import { adminProductsFetch } from './apiClient.js';
import ProductsListView from './ProductsListView.jsx';
import ProductEditorView from './ProductEditorView.jsx';
import ProductCsvModal from './ProductCsvModal.jsx';
import SellerSubmissionsDrawer from './SellerSubmissionsDrawer.jsx';
import './adminProducts.css';

const DEFAULT_FILTERS = {
  search: '',
  status: 'all',
  category: '',
  supplier_id: '',
  vendor_code: '',
  fabric: '',
  weave: '',
  sort: 'updated_desc',
};

function readProductRouteFromUrl() {
  if (typeof window === 'undefined') return { view: 'list', productId: null };
  const params = new URLSearchParams(window.location.search);
  const productParam = params.get('product');
  if (productParam) {
    return { view: 'edit', productId: productParam };
  }
  if (params.get('mode') === 'new') {
    return { view: 'create', productId: null };
  }
  return { view: 'list', productId: null };
}

export default function AdminProductsManager() {
  const [initialRoute] = useState(readProductRouteFromUrl);
  const [view, setView] = useState(initialRoute.view); // 'list' | 'create' | 'edit'
  const [editingProductId, setEditingProductId] = useState(initialRoute.productId);

  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [page, setPage] = useState(1);
  const [limit] = useState(25);

  const [catalogData, setCatalogData] = useState({
    products: [],
    total: 0,
    facets: { categories: [], fabrics: [], weaves: [], suppliers: [] },
    counts: { all: 0, active: 0, draft: 0, archived: 0, out_of_stock: 0 },
  });
  const [loading, setLoading] = useState(true);
  const [pendingSubmissionsCount, setPendingSubmissionsCount] = useState(0);

  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [submissionsOpen, setSubmissionsOpen] = useState(false);
  const [notice, setNotice] = useState(null); // { type: 'success'|'error', message }

  const notify = useCallback((type, message) => {
    setNotice({ type, message });
  }, []);

  const fetchCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
        search: filters.search,
        status: filters.status,
        category: filters.category,
        supplier_id: filters.supplier_id,
        vendor_code: filters.vendor_code || '',
        fabric: filters.fabric,
        weave: filters.weave,
        sort: filters.sort,
      });

      const data = await adminProductsFetch(`/api/admin/products?${params.toString()}`);
      setCatalogData({
        products: Array.isArray(data?.products) ? data.products : [],
        total: Number(data?.total ?? 0),
        facets: data?.facets || { categories: [], fabrics: [], weaves: [], suppliers: [] },
        counts: data?.counts || { all: 0, active: 0, draft: 0, archived: 0, out_of_stock: 0 },
      });
    } catch (err) {
      notify('error', err.message || 'Failed to load products');
    } finally {
      setLoading(false);
    }
  }, [page, limit, filters, notify]);

  const fetchPendingCount = useCallback(async () => {
    try {
      const data = await adminProductsFetch('/api/admin/products/seller-submissions?status=submitted');
      const list = Array.isArray(data?.submissions)
        ? data.submissions
        : Array.isArray(data?.products)
          ? data.products
          : [];
      setPendingSubmissionsCount(list.length);
    } catch {
      // Non-blocking badge fetch
    }
  }, []);

  useEffect(() => {
    void fetchCatalog();
  }, [fetchCatalog]);

  useEffect(() => {
    void fetchPendingCount();
  }, [fetchPendingCount]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const syncFromUrl = () => {
      const next = readProductRouteFromUrl();
      setView((prev) => {
        if (prev !== 'list' && next.view === 'list') {
          void fetchCatalog();
        }
        return next.view;
      });
      setEditingProductId(next.productId);
    };
    window.addEventListener('popstate', syncFromUrl);
    return () => window.removeEventListener('popstate', syncFromUrl);
  }, [fetchCatalog]);

  const handleFilterChange = (patch) => {
    setFilters((prev) => ({ ...prev, ...patch }));
    setPage(1);
  };

  const handleOpenEdit = (id) => {
    setEditingProductId(id);
    setView('edit');
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('product', String(id));
      url.searchParams.delete('mode');
      window.history.pushState({ apEditor: true }, '', url.toString());
    }
  };

  const handleOpenCreate = () => {
    setEditingProductId(null);
    setView('create');
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('mode', 'new');
      url.searchParams.delete('product');
      window.history.pushState({ apEditor: true }, '', url.toString());
    }
  };

  const handleBackToList = () => {
    if (typeof window !== 'undefined' && window.history.state?.apEditor) {
      window.history.back();
      return;
    }
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('product');
      url.searchParams.delete('mode');
      window.history.replaceState({}, '', url.toString());
    }
    setView('list');
    setEditingProductId(null);
    void fetchCatalog();
  };

  return (
    <div className="ap-root">
      {notice && (
        <div className={notice.type === 'error' ? 'ap-banner-error' : 'ap-banner-success'}>
          <span>{notice.message}</span>
          <button type="button" className="ap-tag-remove" onClick={() => setNotice(null)} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      )}

      {view === 'list' ? (
        <ProductsListView
          products={catalogData.products}
          total={catalogData.total}
          page={page}
          limit={limit}
          facets={catalogData.facets}
          counts={catalogData.counts}
          filters={filters}
          loading={loading}
          pendingSubmissionsCount={pendingSubmissionsCount}
          onFilterChange={handleFilterChange}
          onPageChange={setPage}
          onRefresh={fetchCatalog}
          onAddProduct={handleOpenCreate}
          onEditProduct={handleOpenEdit}
          onOpenCsvModal={() => setCsvModalOpen(true)}
          onOpenSubmissions={() => setSubmissionsOpen(true)}
          onNotify={notify}
        />
      ) : (
        <ProductEditorView
          productId={view === 'edit' ? editingProductId : null}
          suppliers={catalogData.facets?.suppliers || []}
          pendingSubmissionsCount={pendingSubmissionsCount}
          onBack={handleBackToList}
          onSaved={(saved) => {
            void fetchPendingCount();
            if (saved?.id && view === 'create') {
              setEditingProductId(saved.id);
              setView('edit');
              if (typeof window !== 'undefined') {
                const url = new URL(window.location.href);
                url.searchParams.set('product', String(saved.id));
                url.searchParams.delete('mode');
                window.history.replaceState(window.history.state || { apEditor: true }, '', url.toString());
              }
            }
          }}
          onDeleted={() => {
            void fetchPendingCount();
            handleBackToList();
          }}
          onOpenSubmissions={() => setSubmissionsOpen(true)}
          onNotify={notify}
        />
      )}

      <ProductCsvModal
        open={csvModalOpen}
        onClose={() => setCsvModalOpen(false)}
        onImported={(res) => {
          void fetchCatalog();
          const count = res?.imported ?? 0;
          const vars = res?.variantsUpserted ?? 0;
          notify(
            'success',
            vars > 0
              ? `Imported ${count} product(s) and ${vars} variant(s).`
              : `Imported ${count} product(s).`
          );
        }}
      />

      <SellerSubmissionsDrawer
        open={submissionsOpen}
        onClose={() => setSubmissionsOpen(false)}
        onCountChange={setPendingSubmissionsCount}
        onImportedProduct={(imported) => {
          setSubmissionsOpen(false);
          void fetchPendingCount();
          if (imported?.id) {
            handleOpenEdit(imported.id);
            notify('success', `Opened "${imported.title || imported.sku}" as Draft for review. Edit details and publish when ready.`);
          } else {
            void fetchCatalog();
          }
        }}
        onRejectedProduct={(rejected) => {
          void fetchPendingCount();
          notify('success', `Rejected submission ${rejected?.sku || ''}.`);
        }}
      />
    </div>
  );
}
