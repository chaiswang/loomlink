const MINIMUM_SPLASH_MS = 1450;
const APP_READY_FALLBACK_MS = 7000;

const splash = document.getElementById("marketmate-launch-splash");
const root = document.getElementById("root");
const isStandaloneDisplayMode =
  typeof window.matchMedia === "function" &&
  window.matchMedia("(display-mode: standalone)").matches;
const isIosStandalone =
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

if (!splash || (!isStandaloneDisplayMode && !isIosStandalone)) {
  splash?.remove();
} else {
  document.documentElement.classList.add("marketmate-standalone");
  root?.setAttribute("inert", "");

  const startedAt = performance.now();
  let appReady = false;
  let exitScheduled = false;

  const dismissSplash = () => {
    if (!appReady || exitScheduled) return;
    exitScheduled = true;
    window.clearTimeout(fallbackTimer);

    const remainingTime = Math.max(
      0,
      MINIMUM_SPLASH_MS - (performance.now() - startedAt)
    );
    window.setTimeout(() => {
      splash.classList.add("is-exiting");
      window.setTimeout(() => {
        splash.remove();
        root?.removeAttribute("inert");
        document.documentElement.classList.remove("marketmate-standalone");
      }, 340);
    }, remainingTime);
  };

  const fallbackTimer = window.setTimeout(() => {
    appReady = true;
    dismissSplash();
  }, APP_READY_FALLBACK_MS);

  window.addEventListener(
    "marketmate:app-ready",
    () => {
      appReady = true;
      dismissSplash();
    },
    { once: true }
  );
}
