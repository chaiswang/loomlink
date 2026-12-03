import * as Dialog from "@radix-ui/react-dialog";
import { Globe2, X, Plus, Minus, ArrowUpRight } from "lucide-react";
import { type ReactNode } from "react";
import { useLanguage } from "../contexts/LanguageContext";
import { languageOptions } from "@shared/i18n";
import { BRAND_MARK, BRAND_NAME } from "@shared/brand";
import { appPath } from "../lib/appPath";
import {
  normalizeQuantity,
  type Product,
  tierLabels,
  tierIndex,
  money,
} from "@shared/shop";

export function LanguageSwitcher() {
  const { language, setLanguage, t } = useLanguage();
  return (
    <div className="language-switcher" role="group" aria-label={t("language")}>
      <Globe2 size={15} aria-hidden="true" />
      {languageOptions.map(option => (
        <button
          key={option.code}
          lang={option.code}
          className={language === option.code ? "active" : ""}
          aria-pressed={language === option.code}
          title={option.label}
          onClick={() => setLanguage(option.code)}
        >
          {option.short}
        </button>
      ))}
    </div>
  );
}
export function BrandMark() {
  return (
    <img
      className="brand-mark marketmate-mark"
      src={appPath(BRAND_MARK)}
      alt=""
      width={40}
      height={40}
      aria-hidden="true"
    />
  );
}
export function Brand({ inverse = false }: { inverse?: boolean }) {
  const { t } = useLanguage();
  return (
    <a
      href={appPath("/")}
      className={`brand ${inverse ? "brand-inverse" : ""}`}
      aria-label={`${BRAND_NAME} ${t("home")}`}
    >
      <BrandMark />
      <span className="marketmate-wordmark">
        market<span className="brand-mate">mate</span>
        <span className="brand-wordmark-dot">.</span>
      </span>
    </a>
  );
}
export function QuantitySelector({
  value,
  onChange,
}: {
  value: number;
  onChange: (value: number) => void;
}) {
  const { t } = useLanguage();
  return (
    <div className="quantity-selector">
      <button
        aria-label={t("decrease")}
        disabled={value <= 1}
        onClick={() => onChange(Math.max(1, value - 1))}
      >
        <Minus size={13} />
      </button>
      <input
        aria-label={t("quantity")}
        type="number"
        min="1"
        max="9999"
        value={value}
        onChange={event =>
          onChange(normalizeQuantity(Number(event.target.value)))
        }
      />
      <button aria-label={t("increase")} onClick={() => onChange(value + 1)}>
        <Plus size={13} />
      </button>
    </div>
  );
}
export function PriceTiers({
  product,
  quantity,
}: {
  product: Product;
  quantity: number;
}) {
  const { t } = useLanguage();
  const active = tierIndex(quantity);
  return (
    <div className="price-tiers">
      {product.prices.map((price, index) => (
        <div className={active === index ? "tier active" : "tier"} key={index}>
          <span>
            {t(tierLabels[index])}
            <small>{t(index ? "wholesale" : "retail")}</small>
          </span>
          <strong>{money(price, "LAK")}</strong>
        </div>
      ))}
    </div>
  );
}
export function Modal({
  open,
  onClose,
  title,
  children,
  kind = "modal",
  description,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  kind?: "modal" | "drawer" | "product-modal";
  description?: string;
}) {
  const { t } = useLanguage();
  return (
    <Dialog.Root
      open={open}
      onOpenChange={value => {
        if (!value) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className={`dialog-content ${kind}`}>
          <div className="dialog-heading">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close className="icon-button" aria-label={t("close")}>
              <X size={22} />
            </Dialog.Close>
          </div>
          <Dialog.Description
            className={description ? "dialog-description" : "sr-only"}
          >
            {description || title}
          </Dialog.Description>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function SectionHeading({
  eyebrow,
  title,
  subtitle,
  side,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  side?: ReactNode;
}) {
  return (
    <div className="section-heading">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h2>{title}</h2>
        <p className="section-subtitle">{subtitle}</p>
      </div>
      {side}
    </div>
  );
}
export function ArrowLabel({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <ArrowUpRight size={17} />
    </>
  );
}
