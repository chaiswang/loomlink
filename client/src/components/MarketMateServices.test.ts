import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dictionaries } from "../../../shared/i18n";
import { BRAND_NAME } from "../../../shared/brand";
import { LanguageProvider } from "../contexts/LanguageContext";
import { Brand } from "./ShopUI";
import { MarketMateServices, MarketMateTravel } from "./MarketMateServices";

afterEach(() => vi.unstubAllGlobals());

function render(component: React.ComponentType) {
  vi.stubGlobal("React", React);
  return renderToStaticMarkup(
    React.createElement(LanguageProvider, null, React.createElement(component))
  );
}

describe("MarketMate brand and service scope", () => {
  it("uses the MarketMate wordmark without claiming a registered trademark", () => {
    const html = render(Brand);
    expect(BRAND_NAME).toBe("MarketMate");
    expect(html).toContain("MarketMate");
    expect(html).toContain("market");
    expect(html).toContain("mate");
    expect(html).not.toContain("LoomLink");
    expect(html).not.toContain("®");
  });

  it("keeps Shop and Agency linked to the existing sections", () => {
    const html = render(MarketMateServices);
    expect(html).toContain('href="#catalog"');
    expect(html).toContain('href="#packages"');
    expect(html).toContain("MARKETMATE SHOP");
    expect(html).toContain("MARKETMATE AGENCY");
  });

  it("shows four planned travel services without a booking/payment control", () => {
    const html = render(MarketMateTravel);
    expect(html).toContain('id="travel"');
    expect(html.match(/class="future-service"/g)).toHaveLength(4);
    expect(html).toContain(dictionaries.lo.futureNotice);
    expect(html).not.toMatch(/<form|<button|href=/);
  });

  it("has translated travel status and service copy in all supported languages", () => {
    const expectedKeys = [
      "travelNav",
      "futureTitle",
      "futureStatus",
      "futureNotice",
      "futureBus",
      "futureTrain",
      "futureFlight",
      "futureHotel",
      "servicesTitle",
    ] as const;
    for (const dictionary of Object.values(dictionaries)) {
      for (const key of expectedKeys)
        expect(dictionary[key].trim().length).toBeGreaterThan(0);
      expect(dictionary.footerCopyright).toContain("MarketMate");
      expect(JSON.stringify(dictionary)).not.toMatch(/LoomLink|LOOMLINK/);
    }
  });
});
