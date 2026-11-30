import {
  ArrowUpRight,
  BusFront,
  TrainFront,
  Plane,
  Hotel,
  ShoppingBag,
  Store,
  Route,
} from "lucide-react";
import { useLanguage } from "../contexts/LanguageContext";
import type { TranslationKey } from "@shared/i18n";
import "./marketmate.css";

/** Existing commerce is live application functionality; travel is a roadmap, not a checkout. */
export function MarketMateServices() {
  const { t } = useLanguage();
  return (
    <section
      className="marketmate-services wrap"
      aria-labelledby="services-title"
    >
      <div className="services-intro">
        <p className="eyebrow">{t("servicesEyebrow")}</p>
        <h2 id="services-title">{t("servicesTitle")}</h2>
        <p>{t("servicesSubtitle")}</p>
      </div>
      <div className="service-entry-points">
        <a className="service-entry" href="#catalog">
          <span className="service-entry-icon">
            <ShoppingBag size={26} />
          </span>
          <div>
            <small>MARKETMATE SHOP</small>
            <h3>{t("serviceShopTitle")}</h3>
            <p>{t("serviceShopDesc")}</p>
          </div>
          <ArrowUpRight
            className="service-entry-arrow"
            size={21}
            aria-hidden="true"
          />
        </a>
        <a className="service-entry" href="#packages">
          <span className="service-entry-icon">
            <Store size={26} />
          </span>
          <div>
            <small>MARKETMATE AGENCY</small>
            <h3>{t("serviceAgencyTitle")}</h3>
            <p>{t("serviceAgencyDesc")}</p>
          </div>
          <ArrowUpRight
            className="service-entry-arrow"
            size={21}
            aria-hidden="true"
          />
        </a>
      </div>
    </section>
  );
}

const futureServices: {
  key: string;
  icon: typeof BusFront;
  title: TranslationKey;
  description: TranslationKey;
}[] = [
  {
    key: "bus",
    icon: BusFront,
    title: "futureBus",
    description: "futureBusDesc",
  },
  {
    key: "train",
    icon: TrainFront,
    title: "futureTrain",
    description: "futureTrainDesc",
  },
  {
    key: "flight",
    icon: Plane,
    title: "futureFlight",
    description: "futureFlightDesc",
  },
  {
    key: "hotel",
    icon: Hotel,
    title: "futureHotel",
    description: "futureHotelDesc",
  },
];

export function MarketMateTravel() {
  const { t } = useLanguage();
  return (
    <section
      id="travel"
      className="marketmate-travel section"
      aria-labelledby="travel-title"
    >
      <div className="wrap">
        <div className="travel-heading">
          <div>
            <p className="eyebrow">
              <Route size={16} />
              {t("futureEyebrow")}
            </p>
            <h2 id="travel-title">{t("futureTitle")}</h2>
            <p className="section-subtitle">{t("futureSubtitle")}</p>
          </div>
          <span className="future-status">
            <span />
            {t("futureStatus")}
          </span>
        </div>
        <div className="future-services">
          {futureServices.map(
            ({ key, icon: Icon, title, description }, index) => (
              <article className="future-service" key={key}>
                <div className="future-service-top">
                  <Icon size={29} aria-hidden="true" />
                  <span>0{index + 1}</span>
                </div>
                <h3>{t(title)}</h3>
                <p>{t(description)}</p>
              </article>
            )
          )}
        </div>
        <p className="future-notice">
          <Route size={17} aria-hidden="true" />
          {t("futureNotice")}
        </p>
      </div>
    </section>
  );
}
