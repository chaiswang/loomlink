import { useMemo, useState } from "react";
import {
  ArrowRight,
  ShoppingBag,
  SlidersHorizontal,
  Check,
  X,
} from "lucide-react";
import { useLanguage } from "../contexts/LanguageContext";
import { Modal, PriceTiers, QuantitySelector, SectionHeading } from "./ShopUI";
import {
  money,
  unitPrice,
  type Category,
  type Product,
  normalizeQuantity,
} from "@shared/shop";

type Props = {
  products: Product[];
  search: string;
  clearSearch: () => void;
  add: (product: Product, quantity: number) => void;
};
export default function Catalog({ products, search, clearSearch, add }: Props) {
  const { t, language } = useLanguage();
  const [category, setCategory] = useState<"all" | Category | "bestsellers">(
    "all"
  );
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [detail, setDetail] = useState<Product | null>(null);
  const setQuantity = (id: string, q: number) =>
    setQuantities(prev => ({ ...prev, [id]: normalizeQuantity(q) }));
  const filtered = useMemo(
    () =>
      products.filter(
        product =>
          (category === "all" ||
            (category === "bestsellers"
              ? product.bestSeller
              : product.category === category)) &&
          (t(product.title)
            .toLocaleLowerCase()
            .includes(search.toLocaleLowerCase()) ||
            t(product.category)
              .toLocaleLowerCase()
              .includes(search.toLocaleLowerCase()) ||
            t(product.description)
              .toLocaleLowerCase()
              .includes(search.toLocaleLowerCase()))
      ),
    [products, category, search, language]
  );
  return (
    <section id="catalog" className="catalog section wrap">
      <SectionHeading
        eyebrow={t("catalogEyebrow")}
        title={t("catalogTitle")}
        subtitle={t("catalogSubtitle")}
        side={
          <div className="collection-label">
            <span className="orange-dot" />
            {t("readyToShip")}
            <ArrowRight size={17} />
          </div>
        }
      />
      <div className="catalog-toolbar">
        <div className="category-tabs" role="group" aria-label={t("products")}>
          {(["all", "women", "men", "streetwear", "bestsellers"] as const).map(
            cat => (
              <button
                key={cat}
                onClick={() => setCategory(cat)}
                className={cat === category ? "active" : ""}
                aria-pressed={cat === category}
              >
                {t(cat)}
              </button>
            )
          )}
        </div>
        <span className="catalog-count">
          <SlidersHorizontal size={15} />
          {filtered.length} {t("catalogCount")}
        </span>
      </div>
      {search && (
        <div className="search-summary">
          <span>“{search}”</span>
          <button onClick={clearSearch} aria-label={t("clearFilters")}>
            <X size={15} />
            {t("clearFilters")}
          </button>
        </div>
      )}
      {filtered.length ? (
        <div className="product-grid">
          {filtered.map(product => {
            const quantity = quantities[product.id] || 1;
            return (
              <article className="product-card" key={product.id}>
                <button
                  className="product-image"
                  aria-label={`${t("viewDetails")}: ${t(product.title)}`}
                  onClick={() => setDetail(product)}
                >
                  <img
                    src={product.image}
                    alt={t(product.title)}
                    loading="lazy"
                    width="480"
                    height="600"
                  />
                  {(product.bestSeller || product.newArrival) && (
                    <span
                      className={`product-badge ${product.newArrival ? "new" : ""}`}
                    >
                      {t(product.newArrival ? "newArrival" : "bestseller")}
                    </span>
                  )}
                  <span className="view-detail-icon">
                    <ArrowRight size={18} />
                  </span>
                </button>
                <div className="product-body">
                  <div className="product-category">
                    <span>{t(product.category)}</span>
                    <i style={{ background: product.color }} />
                  </div>
                  <button
                    className="product-name"
                    onClick={() => setDetail(product)}
                  >
                    {t(product.title)}
                  </button>
                  <p className="product-price">
                    {money(unitPrice(product, quantity), "LAK")}
                    <small>{t("perPiece")}</small>
                  </p>
                  <PriceTiers product={product} quantity={quantity} />
                  <div className="card-quantity">
                    <QuantitySelector
                      value={quantity}
                      onChange={q => setQuantity(product.id, q)}
                    />
                    <span>
                      {t("total")}
                      <strong>
                        {money(unitPrice(product, quantity) * quantity, "LAK")}
                      </strong>
                    </span>
                  </div>
                  <button
                    className="button button-product"
                    onClick={() => add(product, quantity)}
                  >
                    <ShoppingBag size={15} />
                    {t("addToCart")}
                    <ArrowRight size={16} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="empty-state">
          <ShoppingBag size={35} />
          <p>{t("noProducts")}</p>
          <button
            className="button button-navy"
            onClick={() => {
              setCategory("all");
              clearSearch();
            }}
          >
            {t("clearFilters")}
          </button>
        </div>
      )}
      <p className="catalog-disclaimer">
        <Check size={14} />
        {t("demoCatalog")}
      </p>
      <Modal
        open={!!detail}
        onClose={() => setDetail(null)}
        title={t("productDetails")}
        kind="product-modal"
      >
        {detail && (
          <div className="product-detail-layout">
            <img
              className="detail-image"
              src={detail.image}
              alt={t(detail.title)}
            />
            <div>
              <p className="eyebrow">{t(detail.category)}</p>
              <h3>{t(detail.title)}</h3>
              <p className="detail-description">{t(detail.description)}</p>
              <span className="availability-badge">
                <Check size={13} />
                {t("readyToShip")}
              </span>
              <PriceTiers
                product={detail}
                quantity={quantities[detail.id] || 1}
              />
              <p className="muted small">{t("sizes")}</p>
              <p className="muted small">{t("availability")}</p>
              <div className="detail-quantity">
                <label>{t("quantity")}</label>
                <QuantitySelector
                  value={quantities[detail.id] || 1}
                  onChange={q => setQuantity(detail.id, q)}
                />
              </div>
              <div className="detail-total">
                <span>{t("total")}</span>
                <strong>
                  {money(
                    unitPrice(detail, quantities[detail.id] || 1) *
                      (quantities[detail.id] || 1),
                    "LAK"
                  )}
                </strong>
              </div>
              <button
                className="button button-orange full"
                onClick={() => {
                  add(detail, quantities[detail.id] || 1);
                  setDetail(null);
                }}
              >
                <ShoppingBag size={17} />
                {t("addToCart")}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
}
