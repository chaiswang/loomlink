import { lazy, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  LogOut,
  Pencil,
  Trash2,
  ImagePlus,
  Info,
  LoaderCircle,
  Eye,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../_core/hooks/useAuth";
import { startLogin } from "../const";
import { Brand, LanguageSwitcher, Modal } from "../components/ShopUI";
import ThemeToggle from "../components/ThemeToggle";
import { useLanguage } from "../contexts/LanguageContext";
import { adminApi, AdminApiError, type AdminProduct } from "../lib/adminApi";
import { adminText, type AdminKey } from "../lib/adminText";
import ProductEditor, { adminErrorKey } from "../components/ProductEditor";
import AdminOrders from "../components/AdminOrders";
import AdminStaff from "../components/AdminStaff";
import LocalAdminLogin from "../components/LocalAdminLogin";
import LocalAdminUsers from "../components/LocalAdminUsers";
import { orderAdminText } from "../lib/orderAdminText";
import type { AccountRole } from "@shared/orders";
import {
  hasAdminPermission,
  type AdminPermission,
  type LocalAdminIdentity,
  type PermissionUser,
} from "@shared/adminPermissions";
import { money } from "@shared/shop";
import { appPath } from "../lib/appPath";
import { isFirebasePasswordClientMode } from "../lib/authMode";
import { isLocalAdminClientMode } from "../lib/localAdmin";
import { localAdminText } from "@shared/localAdminText";
import { liteAdminText } from "../lib/liteAdminText";
import "./admin.css";

const FirebasePasswordLogin = lazy(
  () => import("../components/FirebasePasswordLogin")
);

export default function Admin() {
  const { language } = useLanguage();
  const t = (key: AdminKey) => adminText(language, key);
  const auth = useAuth();
  const firebasePasswordMode = isFirebasePasswordClientMode();
  const localAdminMode = isLocalAdminClientMode();
  const localAdmin = auth.user
    ? (auth.user as unknown as { localAdmin?: LocalAdminIdentity }).localAdmin
    : undefined;
  const localPermissionUser: PermissionUser | null = localAdmin
    ? { role: "user", localAdmin }
    : null;
  const can = (permission: AdminPermission) =>
    localAdminMode
      ? Boolean(
          localAdmin && hasAdminPermission(localPermissionUser, permission)
        )
      : hasAdminPermission(auth.user as PermissionUser | null, permission);
  const canOrders = can("orders.view");
  const canProducts = can("products.view");
  const canCreateProduct = can("products.create");
  const canEditProduct = can("products.edit");
  const canDeleteProduct = can("products.delete");
  const canUsers = can("users.view");
  const hasAdminAccess = localAdminMode
    ? Boolean(localAdmin && (canOrders || canProducts || canUsers))
    : auth.user?.role === "admin" || auth.user?.role === "staff";
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<AdminProduct | null>(null);
  const [editorKey, setEditorKey] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [remove, setRemove] = useState<AdminProduct | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<AdminKey | null>(null);
  const [tab, setTab] = useState<"orders" | "products" | "staff" | "users">(
    "orders"
  );
  const [passwordChangeOpen, setPasswordChangeOpen] = useState(false);
  const [showImages, setShowImages] = useState(!localAdminMode);
  const list = useQuery({
    queryKey: ["admin-products", auth.user?.id],
    enabled: canProducts && tab === "products",
    queryFn: () =>
      adminApi<{ products: AdminProduct[] }>("/api/admin/products"),
    retry: false,
    refetchOnWindowFocus: false,
  });
  useEffect(() => {
    const oldTitle = document.title;
    document.title = "Store Admin | MarketMate";
    const existing = document.querySelector('meta[name="robots"]');
    const oldRobots = existing?.getAttribute("content");
    const robots = existing || document.createElement("meta");
    robots.setAttribute("name", "robots");
    robots.setAttribute("content", "noindex,nofollow");
    if (!existing) document.head.appendChild(robots);
    return () => {
      document.title = oldTitle;
      if (!existing) robots.remove();
      else if (oldRobots !== null && oldRobots !== undefined)
        robots.setAttribute("content", oldRobots);
      else robots.removeAttribute("content");
    };
  }, []);
  useEffect(() => {
    if (auth.loading || !auth.user) return;
    if (
      (tab === "orders" && canOrders) ||
      (tab === "products" && canProducts) ||
      (tab === "users" && localAdminMode && canUsers) ||
      (tab === "staff" && !localAdminMode && auth.user.role === "admin")
    )
      return;
    const next = canOrders
      ? "orders"
      : canProducts
        ? "products"
        : localAdminMode
          ? canUsers
            ? "users"
            : null
          : auth.user.role === "admin"
            ? "staff"
            : null;
    if (next) setTab(next);
  }, [
    auth.loading,
    auth.user,
    canOrders,
    canProducts,
    canUsers,
    localAdminMode,
    tab,
  ]);
  const canDiscard = () => !dirty || window.confirm(t("discard"));
  function selectTab(next: "orders" | "products" | "staff" | "users") {
    if (busy || deleting || !canDiscard()) return;
    setDirty(false);
    setRemove(null);
    setTab(next);
  }
  function choose(product: AdminProduct | null) {
    if (busy || !canDiscard()) return;
    setDirty(false);
    setSelected(product);
    setEditorKey(key => key + 1);
  }
  async function refresh() {
    if (busy || !canDiscard()) return;
    setDirty(false);
    setSelected(null);
    setEditorKey(key => key + 1);
    await list.refetch();
  }
  function saved(product: AdminProduct) {
    setDirty(false);
    setSelected(product);
    setEditorKey(key => key + 1);
    void queryClient.invalidateQueries({ queryKey: ["admin-products"] });
    void queryClient.invalidateQueries({ queryKey: ["catalog"] });
  }
  async function deleteProduct() {
    if (!remove) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await adminApi<void>(
        `/api/admin/products/${encodeURIComponent(remove.id)}`,
        { method: "DELETE" }
      );
      if (selected?.id === remove.id) {
        setSelected(null);
        setDirty(false);
        setEditorKey(key => key + 1);
      }
      setRemove(null);
      toast.success(t("deleted"));
      await queryClient.invalidateQueries({ queryKey: ["admin-products"] });
      void queryClient.invalidateQueries({ queryKey: ["catalog"] });
    } catch (error) {
      setDeleteError(adminErrorKey(error));
    } finally {
      setDeleting(false);
    }
  }
  const filtered = (list.data?.products || []).filter(product =>
    Object.values(product.names).some(name =>
      name.toLocaleLowerCase().includes(search.toLocaleLowerCase())
    )
  );
  const sessionError =
    list.error instanceof AdminApiError && list.error.status === 401;
  return (
    <div className={`admin-app${localAdminMode ? " admin-app--lite" : ""}`}>
      <header className="admin-header">
        <div className="wrap">
          {localAdminMode ? (
            <a className="admin-lite-brand" href={appPath("/")}>
              MARKETMATE ADMIN
            </a>
          ) : (
            <Brand />
          )}
          <div>
            <LanguageSwitcher />
            <ThemeToggle />
            <a
              className="admin-back"
              href={appPath("/")}
              onClick={event => {
                if (busy || deleting || !canDiscard()) event.preventDefault();
              }}
            >
              <ArrowLeft size={16} />
              {t("back")}
            </a>
            {localAdmin && (
              <span className="admin-identity">
                {localAdmin.username}
                {localAdmin.isSuperAdmin && <small>Super Admin</small>}
              </span>
            )}
            {localAdmin && !localAdmin.mustChangePassword && (
              <button
                className="admin-text-action"
                type="button"
                disabled={busy || deleting}
                onClick={() => {
                  if (canDiscard()) setPasswordChangeOpen(true);
                }}
              >
                {localAdminText(language, "changePassword")}
              </button>
            )}
            {auth.user && (
              <button
                className="admin-icon-button"
                aria-label={t("logout")}
                disabled={busy || deleting}
                onClick={() => {
                  if (canDiscard())
                    void auth.logout().catch(() => toast.error(t("error")));
                }}
              >
                <LogOut size={18} />
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="wrap admin-main">
        <div className="admin-title">
          <p className="eyebrow">
            <ShieldCheck size={14} />
            MARKETMATE ADMIN
          </p>
          <h1>{t("title")}</h1>
          <p>
            {localAdminMode
              ? localAdminText(language, "localAdminSubtitle")
              : t("subtitle")}
          </p>
        </div>
        {auth.loading ? (
          <div className="admin-access admin-panel" role="status">
            <LoaderCircle className="admin-spinner" />
            {t("loading")}
          </div>
        ) : localAdminMode && localAdmin?.mustChangePassword ? (
          <LocalAdminLogin
            language={language}
            mode="password-change"
            passwordChangeRequired
            onSignedIn={() => auth.refresh()}
            onPasswordChanged={() => auth.refresh()}
          />
        ) : !auth.user ? (
          localAdminMode ? (
            <LocalAdminLogin
              language={language}
              onSignedIn={() => auth.refresh()}
            />
          ) : firebasePasswordMode ? (
            <FirebasePasswordLogin
              language={language}
              onSignedIn={() => auth.refresh()}
            />
          ) : (
            <section className="admin-access admin-panel">
              <ShieldCheck size={36} />
              <h2>{t("loginTitle")}</h2>
              <p>{auth.error ? t("unavailable") : t("loginHint")}</p>
              <button
                className="button button-orange"
                onClick={() => startLogin()}
              >
                {t("login")}
              </button>
              {auth.error && (
                <button
                  className="admin-text-action"
                  onClick={() => void auth.refresh()}
                >
                  {t("retry")}
                </button>
              )}
            </section>
          )
        ) : !hasAdminAccess ? (
          <section className="admin-access admin-panel">
            <ShieldCheck size={36} />
            <h2>
              {localAdminMode
                ? localAdminText(language, "localForbiddenTitle")
                : t("forbiddenTitle")}
            </h2>
            <p>
              {localAdminMode
                ? localAdminText(language, "localForbidden")
                : t("forbidden")}
            </p>
            <strong>
              {auth.user.email || auth.user.name || localAdmin?.username}
            </strong>
            <button
              className="button button-outline"
              onClick={() => void auth.refresh()}
            >
              {t("refresh")}
            </button>
          </section>
        ) : (
          <>
            {!localAdminMode && (
              <div className="admin-notice">
                <Info size={17} />
                <span>{t("notice")}</span>
              </div>
            )}
            <nav className="admin-tabs" aria-label={t("title")}>
              {canOrders && (
                <button
                  className={tab === "orders" ? "active" : ""}
                  aria-current={tab === "orders" ? "page" : undefined}
                  onClick={() => selectTab("orders")}
                >
                  {orderAdminText(language, "ordersTab")}
                </button>
              )}
              {canProducts && (
                <button
                  className={tab === "products" ? "active" : ""}
                  aria-current={tab === "products" ? "page" : undefined}
                  disabled={busy || deleting}
                  onClick={() => selectTab("products")}
                >
                  {orderAdminText(language, "productsTab")}
                </button>
              )}
              {localAdminMode && canUsers && (
                <button
                  className={tab === "users" ? "active" : ""}
                  aria-current={tab === "users" ? "page" : undefined}
                  disabled={busy || deleting}
                  onClick={() => selectTab("users")}
                >
                  {localAdminText(language, "localUsersTab")}
                </button>
              )}
              {!localAdminMode && auth.user.role === "admin" && (
                <>
                  <button
                    className={tab === "staff" ? "active" : ""}
                    aria-current={tab === "staff" ? "page" : undefined}
                    disabled={busy || deleting}
                    onClick={() => selectTab("staff")}
                  >
                    {orderAdminText(language, "staffTab")}
                  </button>
                </>
              )}
            </nav>
            {tab === "orders" && canOrders ? (
              <AdminOrders
                key={`orders-${auth.user.id}`}
                queryScope={auth.user.id}
                language={language}
                role={auth.user.role as AccountRole}
                canManage={localAdminMode ? can("orders.manage") : undefined}
              />
            ) : tab === "users" && localAdminMode && canUsers && localAdmin ? (
              <LocalAdminUsers
                key={localAdmin.username}
                language={language}
                viewer={localAdmin}
                onAccountUpdated={() => auth.refresh()}
              />
            ) : tab === "staff" &&
              !localAdminMode &&
              auth.user.role === "admin" ? (
              <AdminStaff
                language={language}
                onRoleUpdated={async () => {
                  await auth.refresh();
                }}
              />
            ) : tab === "products" && canProducts ? (
              <div className="admin-workspace">
                <aside className="admin-panel admin-product-list">
                  <div className="admin-list-heading">
                    <h2>
                      {t("list")}
                      <small>{list.data?.products.length ?? "—"}</small>
                    </h2>
                    <button
                      className="admin-icon-button"
                      aria-label={t("refresh")}
                      disabled={busy || deleting || list.isFetching}
                      onClick={() => void refresh()}
                    >
                      <RefreshCw
                        size={17}
                        className={list.isFetching ? "admin-spinner" : ""}
                      />
                    </button>
                  </div>
                  {localAdminMode && (
                    <div className="admin-data-saver">
                      <small>{liteAdminText(language, "dataHint")}</small>
                      <button
                        className="admin-text-action"
                        type="button"
                        aria-pressed={showImages}
                        onClick={() => setShowImages(value => !value)}
                      >
                        {liteAdminText(
                          language,
                          showImages ? "hideImages" : "showImages"
                        )}
                      </button>
                    </div>
                  )}
                  {canCreateProduct && (
                    <button
                      className="button button-orange full"
                      onClick={() => choose(null)}
                      disabled={busy || deleting}
                    >
                      <Plus size={17} />
                      {t("newProduct")}
                    </button>
                  )}
                  <label className="admin-search">
                    <Search size={17} />
                    <input
                      type="search"
                      aria-label={t("search")}
                      placeholder={t("search")}
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                    />
                  </label>
                  {list.isPending ? (
                    <p className="admin-list-message" role="status">
                      {t("loading")}
                    </p>
                  ) : list.isError ? (
                    <div className="admin-error" role="alert">
                      <p>{t(adminErrorKey(list.error))}</p>
                      <button
                        className="admin-text-action"
                        onClick={() =>
                          sessionError &&
                          !firebasePasswordMode &&
                          !localAdminMode
                            ? startLogin()
                            : void auth.refresh()
                        }
                      >
                        {localAdminMode
                          ? localAdminText(language, "tryAgain")
                          : t(sessionError ? "login" : "retry")}
                      </button>
                    </div>
                  ) : (
                    <>
                      {list.data.products.some(p => p.isSample) && (
                        <p className="admin-help admin-sample-hint">
                          {t("sampleHint")}
                        </p>
                      )}
                      <div className="admin-list-items">
                        {filtered.map(product => (
                          <article
                            className={`admin-list-item ${selected?.id === product.id ? "selected" : ""}`}
                            key={product.id}
                          >
                            <button
                              className="admin-product-select"
                              disabled={busy || deleting}
                              onClick={() => choose(product)}
                              aria-label={`${localAdminMode && !canEditProduct ? localAdminText(language, "viewProduct") : t("edit")}: ${product.names[language]}`}
                            >
                              {product.image && showImages ? (
                                <img
                                  src={appPath(product.image)}
                                  alt=""
                                  loading="lazy"
                                  decoding="async"
                                />
                              ) : showImages ? (
                                <span className="admin-list-photo">
                                  <ImagePlus size={21} />
                                </span>
                              ) : null}
                              <span>
                                <strong>{product.names[language]}</strong>
                                <small>{money(product.prices[0], "LAK")}</small>
                                <span
                                  className={`admin-status ${product.published ? "visible" : ""}`}
                                >
                                  {t(product.published ? "active" : "draft")}
                                </span>
                                {product.isSample && (
                                  <small>{t("sample")}</small>
                                )}
                              </span>
                              {localAdminMode && !canEditProduct ? (
                                <Eye size={14} />
                              ) : (
                                <Pencil size={14} />
                              )}
                            </button>
                            {canDeleteProduct && (
                              <button
                                className="admin-delete-button"
                                aria-label={`${t("delete")}: ${product.names[language]}`}
                                disabled={busy || deleting}
                                onClick={() => {
                                  if (!canDiscard()) return;
                                  setRemove(product);
                                  setDeleteError(null);
                                }}
                              >
                                <Trash2 size={16} />
                              </button>
                            )}
                          </article>
                        ))}
                      </div>
                      {!filtered.length && (
                        <p className="admin-list-message">
                          {search ? t("notFound") : t("empty")}
                        </p>
                      )}
                    </>
                  )}
                </aside>
                {selected || canCreateProduct ? (
                  <ProductEditor
                    key={editorKey}
                    product={selected}
                    editable={selected ? canEditProduct : canCreateProduct}
                    canUpload={selected ? canEditProduct : canCreateProduct}
                    compactUploads={localAdminMode}
                    showStoredImage={showImages}
                    onSaved={saved}
                    onDirty={setDirty}
                    onBusy={setBusy}
                  />
                ) : (
                  <section className="admin-panel local-product-empty">
                    {localAdminText(language, "selectProduct")}
                  </section>
                )}
              </div>
            ) : null}
          </>
        )}
      </main>
      <Modal
        open={passwordChangeOpen}
        onClose={() => setPasswordChangeOpen(false)}
        title={localAdminText(language, "changePassword")}
      >
        <LocalAdminLogin
          language={language}
          mode="password-change"
          onSignedIn={() => auth.refresh()}
          onPasswordChanged={() => auth.refresh()}
          onCancel={() => setPasswordChangeOpen(false)}
        />
      </Modal>
      <Modal
        open={!!remove}
        onClose={() => {
          if (!deleting) setRemove(null);
        }}
        title={t("deleteTitle")}
      >
        <div className="admin-delete-confirm">
          <strong>{remove?.names[language]}</strong>
          <p>{t("deleteHint")}</p>
          {deleteError && (
            <div className="admin-error" role="alert">
              {t(deleteError)}
            </div>
          )}
          <div>
            <button
              className="button button-outline"
              disabled={deleting}
              onClick={() => setRemove(null)}
            >
              {t("cancel")}
            </button>
            <button
              className="button admin-danger"
              disabled={deleting}
              onClick={() => void deleteProduct()}
            >
              {t(deleting ? "deleting" : "confirmDelete")}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
