import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  ArrowUpRight,
  Search,
  ShoppingBag,
  MessageCircle,
  Truck,
  Check,
  X,
  PackageCheck,
  Globe2,
  ChevronRight,
  ShoppingBasket,
  Copy,
  ExternalLink,
  Sparkles,
  Store,
  Contact,
  Factory,
  Info,
} from "lucide-react";
import { toast } from "sonner";
import { useLanguage } from "../contexts/LanguageContext";
import {
  Brand,
  BrandMark,
  LanguageSwitcher,
  Modal,
  QuantitySelector,
  SectionHeading,
} from "../components/ShopUI";
import ThemeToggle from "../components/ThemeToggle";
import Catalog from "../components/Catalog";
import PackageFinder from "../components/PackageFinder";
import { Shipping } from "../components/ShippingTracking";
import OrderCheckout from "../components/OrderCheckout";
import OrderTracking from "../components/OrderTracking";
import {
  MarketMateServices,
  MarketMateTravel,
} from "../components/MarketMateServices";
import "../components/orders.css";
import { adminText } from "../lib/adminText";
import {
  packages,
  HERO_IMAGE,
  cartTotal,
  money,
  unitPrice,
  normalizeQuantity,
  whatsAppUrl,
  formatNumber,
  productText,
  type Product,
  type CartItem,
  type ServicePackage,
} from "@shared/shop";
import { bookingMessage, orderMessage } from "@shared/messages";
import { orderText } from "@shared/orderText";
import type { CustomerOrderContext } from "../lib/orderApi";
import { appPath } from "../lib/appPath";

export type ContactIntent =
  | { kind: "general" }
  | { kind: "package"; service: ServicePackage }
  | { kind: "order" }
  | { kind: "shipping"; weight: number; rate: number | null }
  | { kind: "tracking"; id: string };

export default function Home({
  onUnavailableAction,
}: { onUnavailableAction?: () => void } = {}) {
  const { t, language } = useLanguage();
  const [search, setSearch] = useState("");
  const [cartOpen, setCartOpen] = useState(false);
  const [intent, setIntent] = useState<ContactIntent | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [trackingLaunch, setTrackingLaunch] = useState<{
    reference: string;
    openPaymentReport: boolean;
    nonce: number;
    context?: CustomerOrderContext;
  } | null>(null);
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("loomlink-cart") || "[]");
      return Array.isArray(saved)
        ? saved
            .filter(
              item =>
                typeof item?.productId === "string" &&
                item.productId.length > 0 &&
                item.productId.length <= 80 &&
                Number.isFinite(item.quantity)
            )
            .map(item => ({
              productId: item.productId,
              quantity: normalizeQuantity(item.quantity),
            }))
        : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("loomlink-cart", JSON.stringify(cart));
    } catch {
      /* private browser */
    }
  }, [cart]);
  useEffect(() => {
    if (!trackingLaunch) return;
    const frame = window.requestAnimationFrame(() =>
      document
        .getElementById("tracking")
        ?.scrollIntoView({ behavior: "smooth" })
    );
    return () => window.cancelAnimationFrame(frame);
  }, [trackingLaunch]);
  const catalog = useQuery({
    queryKey: ["catalog"],
    retry: 1,
    queryFn: async () => {
      const response = await fetch(appPath("/api/catalog"));
      if (!response.ok) throw new Error("catalog unavailable");
      return (await response.json()) as { products: Product[]; demo: boolean };
    },
  });
  const productData = catalog.data?.products ?? [];
  useEffect(() => {
    if (!catalog.isSuccess) return;
    const ids = new Set(catalog.data.products.map(product => product.id));
    setCart(prev =>
      prev.some(item => !ids.has(item.productId))
        ? prev.filter(item => ids.has(item.productId))
        : prev
    );
  }, [catalog.isSuccess, catalog.data]);
  const activeCart = cart.filter(item =>
    productData.some(product => product.id === item.productId)
  );
  const itemCount = activeCart.reduce((sum, item) => sum + item.quantity, 0);
  const total = cartTotal(cart, productData);
  function add(product: Product, quantity: number) {
    setCart(prev => {
      const exists = prev.find(item => item.productId === product.id);
      return exists
        ? prev.map(item =>
            item.productId === product.id
              ? {
                  ...item,
                  quantity: normalizeQuantity(item.quantity + quantity),
                }
              : item
          )
        : [...prev, { productId: product.id, quantity }];
    });
    toast.success(t("added"));
  }
  function setCartQuantity(id: string, q: number) {
    setCart(prev =>
      prev.map(item =>
        item.productId === id
          ? { ...item, quantity: normalizeQuantity(q) }
          : item
      )
    );
  }
  const contact = (value: ContactIntent) => {
    setCartOpen(false);
    setIntent(value);
  };
  const message = !intent
    ? ""
    : intent.kind === "order"
      ? orderMessage(language, activeCart, productData)
      : intent.kind === "package"
        ? bookingMessage(language, intent.service)
        : intent.kind === "tracking"
          ? t("trackingMessage", { id: intent.id })
          : intent.kind === "shipping"
            ? t("shippingMessage", {
                weight: formatNumber(intent.weight),
                rate: intent.rate
                  ? money(intent.rate, "VND")
                  : t("quoteRequired"),
              })
            : t("contactMessage");
  const waUrl = whatsAppUrl(message);
  const checkout = () => {
    setCartOpen(false);
    if (onUnavailableAction) {
      onUnavailableAction();
      return;
    }
    setCheckoutOpen(true);
  };
  const startContact = (value: ContactIntent) => {
    let msg = t("contactMessage");
    if (value.kind === "package") msg = bookingMessage(language, value.service);
    if (value.kind === "tracking") msg = t("trackingMessage", { id: value.id });
    if (value.kind === "shipping")
      msg = t("shippingMessage", {
        weight: formatNumber(value.weight),
        rate: value.rate ? money(value.rate, "VND") : t("quoteRequired"),
      });
    const url = whatsAppUrl(msg);
    if (url && value.kind !== "order")
      window.open(url, "_blank", "noopener,noreferrer");
    else contact(value);
  };
  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message);
      toast.success(t("copied"));
    } catch {
      const el = document.getElementById(
        "order-message"
      ) as HTMLTextAreaElement | null;
      el?.focus();
      el?.select();
      if (document.execCommand("copy")) toast.success(t("copied"));
    }
  }
  return (
    <>
      <div className="announcement">
        <div className="wrap">
          <span>{t("announcement")}</span>
          <span className="announcement-route">
            VN <ArrowRight size={12} /> LA <span>·</span> {t("retailWholesale")}
          </span>
        </div>
      </div>
      <header className="site-header">
        <div className="header-main wrap">
          <Brand />
          <form
            className="header-search"
            onSubmit={e => {
              e.preventDefault();
              document
                .getElementById("catalog")
                ?.scrollIntoView({ behavior: "smooth" });
            }}
          >
            <Search size={19} />
            <input
              type="search"
              aria-label={t("searchLabel")}
              placeholder={t("search")}
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            <button type="submit" aria-label={t("searchLabel")}>
              <ArrowRight size={17} />
            </button>
          </form>
          <div className="header-actions">
            <LanguageSwitcher />
            <ThemeToggle />
            <button
              className="header-track"
              onClick={() =>
                document
                  .getElementById("tracking")
                  ?.scrollIntoView({ behavior: "smooth" })
              }
            >
              <PackageCheck size={18} />
              <span>{t("tracking")}</span>
            </button>
            <button
              className="cart-trigger icon-button"
              aria-label={`${t("cart")}: ${itemCount}`}
              onClick={() => setCartOpen(true)}
            >
              <ShoppingBag size={22} />
              <span className="cart-counter">{itemCount}</span>
            </button>
            <button
              className="header-chat"
              onClick={() => startContact({ kind: "general" })}
              aria-label={`WhatsApp · ${t("chat")}`}
            >
              <MessageCircle size={18} />
              <span>{t("chat")}</span>
            </button>
          </div>
        </div>
        <nav className="header-nav wrap" aria-label={t("menu")}>
          <div>
            <a className="nav-active" href="#catalog">
              {t("products")}
            </a>
            <a href="#packages">{t("packages")}</a>
            <a href="#shipping">{t("shipping")}</a>
            <a href="#tracking">{t("tracking")}</a>
            <a href="#travel">{t("travelNav")}</a>
          </div>
          <span>
            <span className="orange-dot" />
            {t("tagline")}
          </span>
        </nav>
      </header>
      <main>
        <section className="hero wrap">
          <div className="hero-frame">
            <div className="hero-copy">
              <p className="eyebrow">
                <span className="orange-dot" />
                {t("heroEyebrow")}
              </p>
              <h1>{t("heroTitle")}</h1>
              <p className="hero-description">{t("heroSubtitle")}</p>
              <div className="hero-actions">
                <a className="button button-orange" href="#catalog">
                  {t("shopNow")}
                  <ArrowRight size={18} />
                </a>
                <a className="hero-services-link" href="#packages">
                  {t("exploreServices")}
                  <ArrowUpRight size={17} />
                </a>
              </div>
              <p className="hero-note">
                <span className="hero-note-line" />
                {t("heroNote")}
              </p>
            </div>
            <div className="hero-visual">
              <img
                src={appPath(HERO_IMAGE)}
                alt={t("heroSubtitle")}
                fetchPriority="high"
                width="960"
                height="540"
              />
              <div className="hero-image-card">
                <span className="mini-brand-mark">
                  <ShoppingBag size={22} />
                </span>
                <div>
                  <small>{t("directSourcing")}</small>
                  <strong>
                    {t("vietnam")}
                    <ArrowRight size={14} />
                    {t("laos")}
                  </strong>
                </div>
                <span className="card-live-dot" />
              </div>
              <div className="hero-image-label">
                MARKETMATE · SHOP & AGENCY <span>VN → LA</span>
              </div>
            </div>
          </div>
        </section>
        <div className="trust-band wrap">
          {[
            { icon: Store, title: "trust1", desc: "trust1Desc" },
            { icon: ShoppingBasket, title: "trust2", desc: "trust2Desc" },
            { icon: Globe2, title: "trust3", desc: "trust3Desc" },
            { icon: Truck, title: "trust4", desc: "trust4Desc" },
          ].map((item, i) => {
            const Icon = item.icon;
            return (
              <div className="trust-item" key={i}>
                <span>
                  <Icon size={23} />
                </span>
                <div>
                  <strong>{t(item.title as "trust1")}</strong>
                  <p>{t(item.desc as "trust1Desc")}</p>
                </div>
              </div>
            );
          })}
        </div>
        <MarketMateServices />
        {catalog.isError && (
          <div className="api-notice wrap" role="alert">
            <Info size={15} />
            {t("loadError")}
            <button onClick={() => void catalog.refetch()}>{t("retry")}</button>
          </div>
        )}
        {catalog.isPending && (
          <div className="api-notice wrap" role="status">
            {adminText(language, "loading")}
          </div>
        )}
        <Catalog
          products={productData}
          demo={catalog.data?.demo}
          search={search}
          clearSearch={() => setSearch("")}
          add={add}
        />
        <section id="packages" className="sourcing-section section">
          <div className="wrap">
            <SectionHeading
              eyebrow={t("sourcingEyebrow")}
              title={t("sourcingTitle")}
              subtitle={t("sourcingSubtitle")}
              side={
                <span className="sourcing-side">
                  <BrandMark />
                  {t("directSourcing")}
                </span>
              }
            />
            <PackageFinder />
            <div className="package-grid">
              {packages.map((service, i) => {
                const Icon = [Store, Contact, Factory][i];
                return (
                  <article
                    id={`package-${service.id}`}
                    className={`package-card ${i === 1 ? "featured" : ""}`}
                    key={service.id}
                  >
                    <div className="package-top">
                      <span className="package-icon">
                        <Icon size={25} />
                      </span>
                      <span className="package-index">0{i + 1}</span>
                    </div>
                    <p className="eyebrow">{t(service.tag)}</p>
                    <h3>{t(service.name)}</h3>
                    <p className="package-description">
                      {t(service.description)}
                    </p>
                    <div className="package-price">
                      {formatNumber(service.price)}
                      <span>THB</span>
                    </div>
                    <p className="package-price-note">
                      {t("packagePriceNote")}
                    </p>
                    <div className="package-inclusions">
                      <span>{t("included")}</span>
                      {service.includes.map(key => (
                        <p key={key}>
                          <Check size={16} />
                          {t(key)}
                        </p>
                      ))}
                      {service.excludes && (
                        <p className="excluded">
                          <X size={15} />
                          {t(service.excludes)}
                        </p>
                      )}
                    </div>
                    <button
                      className={`button full ${i === 1 ? "button-orange" : "button-package"}`}
                      onClick={() => startContact({ kind: "package", service })}
                    >
                      <MessageCircle size={16} />
                      {t("bookWhatsApp")}
                      <ArrowUpRight size={16} />
                    </button>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
        <Shipping contact={startContact} />
        <OrderTracking navigationRequest={trackingLaunch} />
        <MarketMateTravel />
        <section className="closing-banner wrap">
          <div>
            <p className="eyebrow">
              {t("vietnam")} <ArrowRight size={13} /> {t("laos")}
            </p>
            <h2>{t("footerTitle")}</h2>
          </div>
          <button
            className="button button-white"
            onClick={() => startContact({ kind: "general" })}
          >
            {t("chat")}
            <ArrowUpRight size={19} />
          </button>
          <span className="closing-motif" aria-hidden="true" />
        </section>
      </main>
      <footer className="site-footer">
        <div className="wrap footer-main">
          <div className="footer-brand">
            <Brand />
            <p>{t("footerDescription")}</p>
            <LanguageSwitcher />
          </div>
          <div className="footer-links">
            <h4>{t("footerLinks")}</h4>
            <a href="#packages">{t("packages")}</a>
            <a href="#catalog">{t("products")}</a>
            <a href="#shipping">{t("shipping")}</a>
            <a href="#tracking">{t("tracking")}</a>
            <a href="#travel">{t("travelNav")}</a>
            <a href={appPath("/admin")}>{adminText(language, "manage")}</a>
          </div>
          <div className="footer-contact">
            <h4>{t("footerContact")}</h4>
            <p>{t("footerContactDesc")}</p>
            <button
              className="text-button"
              onClick={() => startContact({ kind: "general" })}
            >
              <MessageCircle size={17} />
              WhatsApp
              <ArrowUpRight size={16} />
            </button>
          </div>
        </div>
        <div className="wrap footer-bottom">
          <p>
            © {new Date().getFullYear()} {t("footerCopyright")}
          </p>
          <p>{t("currencyNotice")}</p>
        </div>
      </footer>
      <button
        className="floating-whatsapp"
        onClick={() => startContact({ kind: "general" })}
        aria-label={`WhatsApp · ${t("chat")}`}
      >
        <MessageCircle size={25} />
        <span>{t("chat")}</span>
      </button>
      <nav className="mobile-bottom-nav" aria-label={t("menu")}>
        <a href="#catalog">
          <ShoppingBag size={20} />
          <span>{t("mobileShop")}</span>
        </a>
        <a href="#packages">
          <Store size={20} />
          <span>{t("packages")}</span>
        </a>
        <a href="#tracking">
          <Truck size={20} />
          <span>{t("tracking")}</span>
        </a>
        <button onClick={() => setCartOpen(true)}>
          <span className="mobile-cart-icon">
            <ShoppingBasket size={20} />
            {itemCount > 0 && <i>{itemCount}</i>}
          </span>
          <span>{t("cart")}</span>
        </button>
      </nav>
      <Modal
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        title={`${t("cart")} (${itemCount})`}
        kind="drawer"
      >
        {activeCart.length ? (
          <>
            <div className="cart-items">
              {activeCart.map(item => {
                const product = productData.find(p => p.id === item.productId);
                if (!product) return null;
                return (
                  <div className="cart-item" key={item.productId}>
                    <img
                      src={appPath(product.image)}
                      alt={productText(product, "name", language)}
                    />
                    <div className="cart-item-info">
                      <h4>{productText(product, "name", language)}</h4>
                      <p>
                        {money(unitPrice(product, item.quantity), "LAK")}{" "}
                        {t("perPiece")}
                        <span>
                          {t(item.quantity >= 3 ? "wholesale" : "retail")}
                        </span>
                      </p>
                      <div className="cart-item-actions">
                        <QuantitySelector
                          value={item.quantity}
                          onChange={q => setCartQuantity(item.productId, q)}
                        />
                        <button
                          className="remove-button"
                          aria-label={`${t("remove")}: ${productText(product, "name", language)}`}
                          onClick={() =>
                            setCart(prev =>
                              prev.filter(
                                line => line.productId !== item.productId
                              )
                            )
                          }
                        >
                          <X size={15} />
                        </button>
                      </div>
                      <strong>
                        {money(
                          unitPrice(product, item.quantity) * item.quantity,
                          "LAK"
                        )}
                      </strong>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="cart-summary">
              <div>
                <span>{t("subtotal")}</span>
                <strong>{money(total, "LAK")}</strong>
              </div>
              <p>
                <Truck size={17} />
                {t("shippingSeparate")}
              </p>
              <button className="button button-orange full" onClick={checkout}>
                <ShoppingBag size={18} />
                {orderText(language, "beginCheckout")}
                <ArrowRight size={17} />
              </button>
              <button
                className="cart-continue"
                onClick={() => setCartOpen(false)}
              >
                {t("continueShopping")}
                <ArrowRight size={15} />
              </button>
            </div>
          </>
        ) : (
          <div className="empty-cart">
            <span>
              <ShoppingBag size={43} />
            </span>
            <h3>{t("emptyCart")}</h3>
            <p>{t("emptyCartDesc")}</p>
            <button
              className="button button-orange"
              onClick={() => {
                setCartOpen(false);
                document
                  .getElementById("catalog")
                  ?.scrollIntoView({ behavior: "smooth" });
              }}
            >
              {t("shopNow")}
              <ArrowRight size={17} />
            </button>
          </div>
        )}
      </Modal>
      <OrderCheckout
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        items={activeCart}
        products={productData}
        onCreated={() => setCart([])}
        onTrack={(reference, context) => {
          setCheckoutOpen(false);
          setTrackingLaunch({
            reference,
            openPaymentReport: true,
            nonce: Date.now(),
            context,
          });
        }}
      />
      <Modal
        open={!!intent}
        onClose={() => setIntent(null)}
        title={t(intent?.kind === "order" ? "checkoutTitle" : "contactTitle")}
        description={t(
          intent?.kind === "order" ? "checkoutDescription" : "contactDesc"
        )}
      >
        <div className="contact-modal-body">
          {!waUrl && (
            <p className="demo-whatsapp">
              <Info size={19} />
              {t("demoWhatsApp")}
            </p>
          )}
          <textarea
            id="order-message"
            className="order-message"
            readOnly
            value={message}
            aria-label={t("copySummary")}
          />
          <div className="message-actions">
            <button
              className="button button-outline"
              onClick={() => void copyMessage()}
            >
              <Copy size={16} />
              {t("copySummary")}
            </button>
            {waUrl ? (
              <a
                className="button button-whatsapp"
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle size={17} />
                {t("sendWhatsApp")}
                <ExternalLink size={15} />
              </a>
            ) : (
              <button className="button button-whatsapp" disabled>
                <MessageCircle size={17} />
                {t("sendWhatsApp")}
              </button>
            )}
          </div>
        </div>
      </Modal>
    </>
  );
}
