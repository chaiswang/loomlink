import { useState } from "react";
import { ArrowRight, Check, Contact, Factory, Store } from "lucide-react";
import { useLanguage } from "../contexts/LanguageContext";
import { formatNumber, money, packages } from "@shared/shop";
import type { TranslationKey } from "@shared/i18n-en";

type Goal = "suppliers" | "market" | "factory";

const choices: {
  goal: Goal;
  icon: typeof Contact;
  title: TranslationKey;
  description: TranslationKey;
}[] = [
  {
    goal: "suppliers",
    icon: Contact,
    title: "packageFinderSupplierLabel",
    description: "packageFinderSupplierDesc",
  },
  {
    goal: "market",
    icon: Store,
    title: "packageFinderMarketLabel",
    description: "packageFinderMarketDesc",
  },
  {
    goal: "factory",
    icon: Factory,
    title: "packageFinderFactoryLabel",
    description: "packageFinderFactoryDesc",
  },
];

const recommendations: Record<Goal, { packageId: string; reason: TranslationKey }> = {
  suppliers: {
    packageId: "suppliers",
    reason: "packageFinderReasonSupplier",
  },
  market: {
    packageId: "market",
    reason: "packageFinderReasonMarket",
  },
  factory: {
    packageId: "oem",
    reason: "packageFinderReasonFactory",
  },
};

export default function PackageFinder() {
  const { t } = useLanguage();
  const [selectedGoal, setSelectedGoal] = useState<Goal | null>(null);
  const match = selectedGoal ? recommendations[selectedGoal] : null;
  const service = match
    ? packages.find(item => item.id === match.packageId)
    : undefined;

  return (
    <section className="package-finder" aria-labelledby="package-finder-title">
      <div className="package-finder-heading">
        <p className="eyebrow">{t("packageFinderEyebrow")}</p>
        <h3 id="package-finder-title">{t("packageFinderTitle")}</h3>
        <p>{t("packageFinderSubtitle")}</p>
      </div>

      <fieldset className="package-finder-fieldset">
        <legend>{t("packageFinderQuestion")}</legend>
        <div className="package-finder-options">
          {choices.map(({ goal, icon: Icon, title, description }) => {
            const selected = selectedGoal === goal;
            return (
              <button
                key={goal}
                type="button"
                className={`package-finder-option${selected ? " selected" : ""}`}
                aria-pressed={selected}
                onClick={() => setSelectedGoal(goal)}
              >
                <span className="package-finder-option-icon" aria-hidden="true">
                  <Icon size={20} />
                </span>
                <span className="package-finder-option-copy">
                  <strong>{t(title)}</strong>
                  <small>{t(description)}</small>
                </span>
                {selected && <Check className="package-finder-option-check" size={17} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </fieldset>

      {match && service && (
        <div
          className="package-finder-result"
          role="region"
          aria-label={t("packageFinderRecommendation")}
          aria-live="polite"
          aria-atomic="true"
        >
          <div className="package-finder-result-copy">
            <p className="package-finder-result-eyebrow">{t("packageFinderRecommendation")}</p>
            <h4>{t(service.name)}</h4>
            <p className="package-finder-reason">{t(match.reason)}</p>
            <p className="package-finder-result-description">{t(service.description)}</p>
          </div>
          <div className="package-finder-result-action">
            <strong>{formatNumber(service.price)} <span>THB</span></strong>
            <a className="button button-orange" href={`#package-${service.id}`}>
              {t("packageFinderViewDetails")}
              <ArrowRight size={17} />
            </a>
            <button
              type="button"
              className="package-finder-reset"
              onClick={() => setSelectedGoal(null)}
            >
              {t("packageFinderReset")}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
