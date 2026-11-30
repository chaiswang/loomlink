import { useEffect, useRef, useState } from "react";
import { Image, LoaderCircle, X } from "lucide-react";
import type { Language } from "@shared/i18n";
import { fetchAdminPaymentSlip } from "../lib/adminApi";
import { orderAdminText as t } from "../lib/orderAdminText";
import "./AdminPaymentSlip.css";

type Props = { orderId: string; language: Language };

export default function AdminPaymentSlip({ orderId, language }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (!url) return;
    // No private CDN link enters the browser. Release the local image bytes
    // when hidden, replaced, or unmounted; never persist them in storage.
    return () => URL.revokeObjectURL(url);
  }, [url]);

  async function load() {
    if (loading) return;
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setLoading(true);
    setError(false);
    try {
      const result = await fetchAdminPaymentSlip(orderId, request.signal);
      if (!request.signal.aborted) setUrl(URL.createObjectURL(result.blob));
    } catch {
      if (!request.signal.aborted) {
        setUrl(null);
        setError(true);
      }
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }

  return (
    <section className="oa-slip" aria-label={t(language, "paymentSlip")}>
      <h4>{t(language, "paymentSlip")}</h4>
      <p className="oa-inline-note">{t(language, "slipPrivateHint")}</p>
      {error && (
        <p className="admin-error" role="alert">
          {t(language, "slipLoadError")}
        </p>
      )}
      {url ? (
        <>
          <button
            className="button button-outline"
            type="button"
            onClick={() => setUrl(null)}
          >
            <X size={16} />
            {t(language, "closeSlip")}
          </button>
          <img
            className="oa-slip-image"
            src={url}
            alt={t(language, "paymentSlip")}
            referrerPolicy="no-referrer"
            onError={() => {
              setUrl(null);
              setError(true);
            }}
          />
        </>
      ) : (
        <button
          className="button button-outline"
          type="button"
          disabled={loading}
          onClick={() => void load()}
        >
          {loading ? (
            <LoaderCircle size={16} className="admin-spinner" />
          ) : (
            <Image size={16} />
          )}
          {t(language, loading ? "loading" : "viewSlip")}
        </button>
      )}
    </section>
  );
}
