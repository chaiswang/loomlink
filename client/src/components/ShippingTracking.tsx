import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  ArrowUpRight,
  PackageCheck,
  Truck,
  Package,
  Scale,
  Check,
  Search,
  MapPin,
  MessageCircle,
  Info,
  Loader2,
} from "lucide-react";
import { useLanguage } from "../contexts/LanguageContext";
import { appPath } from "../lib/appPath";
import {
  formatNumber,
  money,
  shippingEstimate,
  trackingRecords,
  type TrackingRecord,
} from "@shared/shop";
import { SectionHeading } from "./ShopUI";
import type { ContactIntent } from "../pages/Home";

export function Shipping({
  contact,
}: {
  contact: (intent: ContactIntent) => void;
}) {
  const { t } = useLanguage();
  const [mode, setMode] = useState<"weight" | "count">("weight");
  const [value, setValue] = useState("12");
  const result = shippingEstimate(Number(value), mode);
  return (
    <section id="shipping" className="shipping-section section">
      <div className="wrap shipping-layout">
        <div className="shipping-copy">
          <p className="eyebrow">{t("shippingEyebrow")}</p>
          <h2>{t("shippingTitle")}</h2>
          <p className="section-subtitle">{t("shippingSubtitle")}</p>
          <div
            className="route-art"
            aria-label={`${t("vietnam")} → ${t("laos")}`}
          >
            <div>
              <span className="route-country">VN</span>
              <strong>{t("vietnam")}</strong>
            </div>
            <span className="route-dash" />
            <Truck size={28} />
            <span className="route-dash" />
            <div>
              <span className="route-country laos">LA</span>
              <strong>{t("laos")}</strong>
            </div>
          </div>
          <div className="base-rate">
            <div>
              <span className="eyebrow">{t("baseTier")}</span>
              <h3>{t("under50")}</h3>
            </div>
            <strong>
              500,000 <small>VND</small>
            </strong>
          </div>
          <span className="currency-badge">
            <Info size={14} />
            {t("payLAK")}
          </span>
          <p className="shipping-exchange">{t("exchangeNote")}</p>
        </div>
        <div className="estimator-card">
          <div className="estimator-title">
            <span className="icon-tile">
              <Scale size={22} />
            </span>
            <h3>{t("estimator")}</h3>
          </div>
          <div className="segmented">
            <button
              onClick={() => {
                setMode("weight");
                setValue("12");
              }}
              className={mode === "weight" ? "active" : ""}
            >
              {t("weightMode")}
            </button>
            <button
              onClick={() => {
                setMode("count");
                setValue("40");
              }}
              className={mode === "count" ? "active" : ""}
            >
              {t("countMode")}
            </button>
          </div>
          <label className="field-label" htmlFor="shipping-value">
            {t(mode === "weight" ? "weightLabel" : "countLabel")}
          </label>
          <div className="unit-input">
            <input
              id="shipping-value"
              inputMode="decimal"
              type="number"
              min={mode === "weight" ? "0.01" : "1"}
              step={mode === "weight" ? "0.1" : "1"}
              value={value}
              onChange={e => setValue(e.target.value)}
            />
            <span>{mode === "weight" ? "kg" : t("pieces")}</span>
          </div>
          {mode === "count" && (
            <p className="estimator-note">{t("countAssumption")}</p>
          )}
          <div className="estimate-result" aria-live="polite">
            <span>{t("estimate")}</span>
            <strong>
              {!result.valid
                ? "—"
                : result.rate
                  ? money(result.rate, "VND")
                  : t("quoteRequired")}
            </strong>
            <small>
              {!result.valid
                ? t("shippingInvalid")
                : result.rate
                  ? `${t("estimatedWeight")}: ${formatNumber(result.weight)} kg · ${t("under50")}`
                  : t("customQuote")}
            </small>
          </div>
          <p className="estimator-note">{t("shippingFootnote")}</p>
          <button
            className="button button-navy full"
            disabled={!result.valid}
            onClick={() =>
              contact({
                kind: "shipping",
                weight: result.weight,
                rate: result.rate,
              })
            }
          >
            {t("shippingChat")}
            <ArrowUpRight size={17} />
          </button>
          <p className="estimator-settlement">{t("payLAK")}</p>
        </div>
      </div>
    </section>
  );
}

export function Tracking({
  contact,
}: {
  contact: (intent: ContactIntent) => void;
}) {
  const { t } = useLanguage();
  const [input, setInput] = useState("");
  const [lookup, setLookup] = useState("");
  const query = useQuery({
    queryKey: ["tracking", lookup],
    enabled: !!lookup,
    retry: false,
    queryFn: async () => {
      const response = await fetch(
        appPath(`/api/tracking/${encodeURIComponent(lookup)}`)
      );
      if (response.status === 400 || response.status === 404) return null;
      if (!response.ok) throw new Error("tracking service unavailable");
      return (await response.json()).record as TrackingRecord;
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const code = input.trim().toUpperCase();
    if (code) {
      if (code === lookup) void query.refetch();
      else setLookup(code);
    }
  };
  const record = query.data;
  const steps = ["step1", "step2", "step3", "step4"] as const;
  const stepIcons = [PackageCheck, Scale, Truck, MapPin];
  return (
    <section id="tracking" className="tracking-section section wrap">
      <SectionHeading
        eyebrow={t("trackingEyebrow")}
        title={t("trackingTitle")}
        subtitle={t("trackingSubtitle")}
        side={
          <span className="tracking-route">
            <MapPin size={16} />
            {t("vietnam")}
            <ArrowRight size={15} />
            {t("laos")}
          </span>
        }
      />
      <div className="tracking-panel">
        <div className="tracking-search-area">
          <form className="tracking-form" onSubmit={submit}>
            <div className="tracking-input">
              <Search size={19} />
              <input
                aria-label={t("trackingID")}
                value={input}
                onChange={e => setInput(e.target.value)}
                placeholder={t("trackingPlaceholder")}
                required
                maxLength={40}
              />
            </div>
            <button
              className="button button-orange"
              type="submit"
              disabled={query.isFetching}
            >
              {query.isFetching ? (
                <Loader2 size={16} className="spin" />
              ) : (
                <Search size={16} />
              )}{" "}
              {t("track")}
            </button>
          </form>
          <div className="sample-codes">
            <span>{t("trySample")}</span>
            {trackingRecords.map(r => (
              <button
                key={r.id}
                className={r.id === lookup ? "active" : ""}
                onClick={() => {
                  setInput(r.id);
                  setLookup(r.id);
                }}
              >
                {r.id}
              </button>
            ))}
          </div>
          <p className="tracking-demo">
            <Info size={13} />
            {t("trackingDemo")}
          </p>
        </div>
        {query.isFetching && (
          <div className="tracking-state" role="status">
            <Loader2 size={24} className="spin" />
            {t("trackingLoading")}
          </div>
        )}
        {!query.isFetching && query.isError && (
          <div className="tracking-state" role="alert">
            <p>{t("trackingError")}</p>
            <button
              className="button button-navy"
              onClick={() => void query.refetch()}
            >
              {t("retry")}
            </button>
          </div>
        )}
        {!query.isFetching && lookup && query.data === null && (
          <div className="tracking-state" role="status">
            <Package size={28} />
            <p>{t("trackingNotFound")}</p>
            <button
              className="text-button"
              onClick={() => contact({ kind: "tracking", id: lookup })}
            >
              {t("trackWhatsApp")}
              <ArrowUpRight size={17} />
            </button>
          </div>
        )}
        {!lookup && (
          <div className="tracking-placeholder">
            <span className="icon-tile">
              <Package size={28} />
            </span>
            <p>{t("trackingHelper")}</p>
            <div className="mini-timeline">
              {stepIcons.map((Icon, i) => (
                <span key={i}>
                  <Icon size={19} />
                </span>
              ))}
            </div>
          </div>
        )}
        {!query.isFetching && record && (
          <div className="tracking-result">
            <div className="shipment-details">
              <div>
                <small>{t("trackingID")}</small>
                <strong>{record.id}</strong>
              </div>
              <div>
                <small>{t("route")}</small>
                <strong>
                  {t("vietnam")} → {t("laos")}
                </strong>
              </div>
              <div>
                <small>{t("parcel")}</small>
                <strong>
                  {record.parcels} {t("parcels")} · {record.garments}{" "}
                  {t("pieces")}
                </strong>
              </div>
              <div>
                <small>{t("weight")}</small>
                <strong>{formatNumber(record.weight)} kg</strong>
              </div>
            </div>
            <div className="shipment-timeline">
              {steps.map((step, i) => {
                const Icon = stepIcons[i];
                const state =
                  i + 1 < record.stage
                    ? "done"
                    : i + 1 === record.stage
                      ? "current"
                      : "next";
                return (
                  <div key={step} className={`shipment-step ${state}`}>
                    <span className="step-node">
                      {state === "done" ? (
                        <Check size={21} />
                      ) : (
                        <Icon size={21} />
                      )}
                    </span>
                    <small>
                      {t(
                        state === "done"
                          ? "complete"
                          : state === "current"
                            ? "current"
                            : "pending"
                      )}
                    </small>
                    <h4>{t(step)}</h4>
                  </div>
                );
              })}
            </div>
            <div className="tracking-bottom">
              <p>
                <span>
                  {t("rateReference")}:{" "}
                  <strong>{money(record.rate, "VND")}</strong>
                </span>
                <small>{t("payLAK")}</small>
              </p>
              <button
                className="text-button"
                onClick={() => contact({ kind: "tracking", id: record.id })}
              >
                <MessageCircle size={17} />
                {t("trackWhatsApp")}
                <ArrowUpRight size={16} />
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
