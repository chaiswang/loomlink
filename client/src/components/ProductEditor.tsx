import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ImagePlus, LoaderCircle, Save, Upload, Copy } from "lucide-react";
import { toast } from "sonner";
import type { Language } from "@shared/i18n";
import { useLanguage } from "../contexts/LanguageContext";
import {
  adminApi,
  AdminApiError,
  type AdminProduct,
  type ProductInput,
} from "../lib/adminApi";
import { adminText, type AdminKey } from "../lib/adminText";
import { appPath } from "../lib/appPath";
import { localAdminText } from "@shared/localAdminText";
import { liteAdminText } from "../lib/liteAdminText";
import {
  prepareProductImageUpload,
  ProductImageUploadError,
} from "../lib/productImageUpload";

export const productLanguages: { id: Language; label: string }[] = [
  { id: "lo", label: "ລາວ" },
  { id: "th", label: "ไทย" },
  { id: "en", label: "English" },
  { id: "vi", label: "Tiếng Việt" },
];
export function adminErrorKey(error: unknown): AdminKey {
  if (!(error instanceof AdminApiError)) return "error";
  if (error.status === 401) return "unauthorized";
  if (error.status === 403) return "notAllowed";
  if (error.status === 404) return "notFound";
  if (error.code.startsWith("IMAGE_") && error.status === 409)
    return "imageError";
  if (error.status === 409) return "conflict";
  if (error.status === 413 || error.status === 415) return "fileInvalid";
  if (error.status === 400 || error.status === 422) return "validation";
  if (error.status === 503 || error.status === 502) return "unavailable";
  return "error";
}
const blankText = () => ({ lo: "", th: "", en: "", vi: "" });
function initialProduct(product: AdminProduct | null): ProductInput {
  return product
    ? {
        names: { ...product.names },
        descriptions: { ...product.descriptions },
        category: product.category,
        prices: [...product.prices],
        imageKey: product.imageKey,
        color: product.color,
        bestSeller: product.bestSeller,
        newArrival: product.newArrival,
        published: product.published,
      }
    : {
        names: blankText(),
        descriptions: blankText(),
        category: "women",
        prices: [0, 0, 0, 0],
        imageKey: null,
        color: "#ded6c6",
        bestSeller: false,
        newArrival: false,
        published: false,
      };
}

type Props = {
  product: AdminProduct | null;
  onSaved: (product: AdminProduct) => void;
  onDirty: (dirty: boolean) => void;
  onBusy: (busy: boolean) => void;
  editable?: boolean;
  canUpload?: boolean;
  compactUploads?: boolean;
  showStoredImage?: boolean;
};
export default function ProductEditor({
  product,
  onSaved,
  onDirty,
  onBusy,
  editable = true,
  canUpload = true,
  compactUploads = false,
  showStoredImage = true,
}: Props) {
  const { language } = useLanguage();
  const t = (key: AdminKey) => adminText(language, key);
  const initial = useMemo(() => initialProduct(product), [product]);
  const [form, setForm] = useState<ProductInput>(initial);
  const [textLanguage, setTextLanguage] = useState<Language>(language);
  const [image, setImage] = useState(product?.image || "");
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [localPreview, setLocalPreview] = useState("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorKey, setErrorKey] = useState<AdminKey | null>(null);
  const [uploaded, setUploaded] = useState(false);
  const [uploadedBytes, setUploadedBytes] = useState<number | null>(null);
  const [revealImage, setRevealImage] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const busy = uploading || saving;
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  useEffect(() => {
    onDirty(dirty);
  }, [dirty, onDirty]);
  useEffect(() => {
    onBusy(busy);
    return () => onBusy(false);
  }, [busy, onBusy]);
  useEffect(() => {
    if (!showStoredImage) setRevealImage(false);
  }, [showStoredImage]);
  useEffect(() => {
    if (!previewFile) {
      setLocalPreview("");
      return;
    }
    const url = URL.createObjectURL(previewFile);
    setLocalPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [previewFile]);
  useEffect(() => {
    if (!dirty && !uploading) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [dirty, uploading]);

  function update<K extends keyof ProductInput>(
    key: K,
    value: ProductInput[K]
  ) {
    setForm(prev => ({ ...prev, [key]: value }));
    setErrorKey(null);
  }
  async function upload(file: File | undefined) {
    if (!file || !canUpload) return;
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 5 * 1024 * 1024 ||
      file.size === 0
    ) {
      setErrorKey("fileInvalid");
      return;
    }
    setUploading(true);
    setPreviewFile(file);
    setErrorKey(null);
    setUploaded(false);
    setUploadedBytes(null);
    try {
      const payload = compactUploads
        ? await prepareProductImageUpload(file)
        : file;
      const result = await adminApi<{ key: string; url: string }>(
        "/api/admin/product-images",
        {
          method: "POST",
          headers: {
            "Content-Type": payload.type,
            "X-File-Name": encodeURIComponent(payload.name),
          },
          body: payload,
        }
      );
      setImage(result.url);
      update("imageKey", result.key);
      setUploaded(true);
      setUploadedBytes(payload.size);
      setRevealImage(true);
    } catch (error) {
      setErrorKey(
        error instanceof ProductImageUploadError
          ? error.code
          : error instanceof AdminApiError && ![400, 422].includes(error.status)
            ? adminErrorKey(error)
            : "imageError"
      );
    } finally {
      setUploading(false);
      setPreviewFile(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!editable) return;
    const textComplete = productLanguages.every(
      ({ id }) => form.names[id].trim() && form.descriptions[id].trim()
    );
    const pricesValid = form.prices.every(
      (price, i) =>
        Number.isSafeInteger(price) &&
        price > 0 &&
        price <= 1_000_000_000 &&
        (!i || price < form.prices[i - 1])
    );
    if (!textComplete || !pricesValid || (form.published && !form.imageKey)) {
      setErrorKey("validation");
      return;
    }
    setSaving(true);
    setErrorKey(null);
    try {
      const payload = {
        ...form,
        names: Object.fromEntries(
          productLanguages.map(({ id }) => [id, form.names[id].trim()])
        ),
        descriptions: Object.fromEntries(
          productLanguages.map(({ id }) => [id, form.descriptions[id].trim()])
        ),
        ...(product?.revision !== undefined
          ? { revision: product.revision }
          : {}),
      };
      const result = await adminApi<{ product: AdminProduct }>(
        product
          ? `/api/admin/products/${encodeURIComponent(product.id)}`
          : "/api/admin/products",
        {
          method: product ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      toast.success(t("saved"));
      onSaved(result.product);
    } catch (error) {
      setErrorKey(adminErrorKey(error));
    } finally {
      setSaving(false);
    }
  }
  function copyToEmpty() {
    setForm(prev => {
      const names = { ...prev.names },
        descriptions = { ...prev.descriptions };
      for (const { id } of productLanguages) {
        if (!names[id].trim()) names[id] = prev.names[textLanguage];
        if (!descriptions[id].trim())
          descriptions[id] = prev.descriptions[textLanguage];
      }
      return { ...prev, names, descriptions };
    });
  }
  return (
    <form
      className="admin-editor admin-panel"
      onSubmit={save}
      noValidate
      aria-readonly={!editable}
    >
      <div className="admin-panel-heading">
        <div>
          <p className="eyebrow">
            MARKETMATE /{" "}
            {editable ? t("edit") : localAdminText(language, "viewProduct")}
          </p>
          <h2>{product ? product.names[language] : t("newTitle")}</h2>
        </div>
        <span className={`admin-status ${form.published ? "visible" : ""}`}>
          {t(form.published ? "active" : "draft")}
        </span>
      </div>
      <fieldset disabled={busy}>
        <section className="admin-form-section">
          <h3>
            <ImagePlus size={18} />
            {t("photo")}
          </h3>
          <div className="admin-photo-row">
            <div className="admin-photo-preview">
              {localPreview || (image && (showStoredImage || revealImage)) ? (
                <img
                  src={localPreview || appPath(image)}
                  alt={t("photo")}
                  decoding="async"
                />
              ) : (
                <div>
                  <ImagePlus size={32} />
                  {image ? (
                    <button
                      className="admin-text-action"
                      type="button"
                      onClick={() => setRevealImage(true)}
                    >
                      {liteAdminText(language, "showImages")}
                    </button>
                  ) : (
                    <span>{t("noPhoto")}</span>
                  )}
                </div>
              )}
            </div>
            <div>
              <p className="admin-help">{t("photoHint")}</p>
              <input
                ref={fileInput}
                hidden
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-label={t("selectPhoto")}
                disabled={!canUpload}
                onChange={e => void upload(e.target.files?.[0])}
              />
              <button
                className="button button-outline"
                type="button"
                disabled={!canUpload || busy}
                onClick={() => fileInput.current?.click()}
              >
                <Upload size={16} />
                {t("selectPhoto")}
              </button>
              <p className="admin-upload-state" role="status">
                {uploading ? t("uploading") : uploaded ? t("uploadReady") : ""}
              </p>
              {compactUploads && uploadedBytes !== null && (
                <small className="admin-help">
                  {liteAdminText(language, "uploadSize")}:{" "}
                  {Math.ceil(uploadedBytes / 1024)} KB
                </small>
              )}
            </div>
          </div>
        </section>
        <section className="admin-form-section">
          <h3>
            {t("name")} &amp; {t("description")}
          </h3>
          <p className="admin-help">{t("languageHint")}</p>
          <div
            className="admin-language-tabs"
            role="group"
            aria-label={t("name")}
          >
            {productLanguages.map(({ id, label }) => (
              <button
                type="button"
                key={id}
                disabled={busy}
                onClick={() => setTextLanguage(id)}
                aria-pressed={textLanguage === id}
                className={textLanguage === id ? "active" : ""}
              >
                {label}
                <i
                  className={
                    form.names[id].trim() && form.descriptions[id].trim()
                      ? "complete"
                      : ""
                  }
                />
              </button>
            ))}
          </div>
          <label className="admin-field">
            {t("name")} ·{" "}
            {productLanguages.find(l => l.id === textLanguage)?.label}
            <input
              lang={textLanguage}
              required
              maxLength={160}
              value={form.names[textLanguage]}
              disabled={!editable}
              onChange={e =>
                update("names", {
                  ...form.names,
                  [textLanguage]: e.target.value,
                })
              }
            />
          </label>
          <label className="admin-field">
            {t("description")}
            <textarea
              lang={textLanguage}
              rows={4}
              required
              maxLength={4000}
              value={form.descriptions[textLanguage]}
              disabled={!editable}
              onChange={e =>
                update("descriptions", {
                  ...form.descriptions,
                  [textLanguage]: e.target.value,
                })
              }
            />
          </label>
          <button
            type="button"
            className="admin-text-action"
            disabled={!editable || busy}
            onClick={copyToEmpty}
          >
            <Copy size={14} />
            {t("copy")}
          </button>
        </section>
        <section className="admin-form-section">
          <div className="admin-field-grid">
            <label className="admin-field">
              {t("category")}
              <select
                value={form.category}
                disabled={!editable}
                onChange={e =>
                  update("category", e.target.value as ProductInput["category"])
                }
              >
                {(["men", "women", "streetwear"] as const).map(cat => (
                  <option value={cat} key={cat}>
                    {t(cat)}
                  </option>
                ))}
              </select>
            </label>
            <label className="admin-field">
              {t("color")}
              <input
                className="admin-color"
                type="color"
                value={form.color}
                disabled={!editable}
                onChange={e => update("color", e.target.value)}
              />
            </label>
          </div>
          <h3>{t("prices")}</h3>
          <p className="admin-help">{t("priceHint")}</p>
          <div className="admin-price-grid">
            {(["retail", "tier3", "tier5", "tier10"] as const).map((key, i) => (
              <label className="admin-field" key={key}>
                {t(key)}
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={1_000_000_000}
                  step={1}
                  required
                  value={form.prices[i] || ""}
                  disabled={!editable}
                  onChange={e => {
                    const prices = [...form.prices] as ProductInput["prices"];
                    prices[i] = Number(e.target.value);
                    update("prices", prices);
                  }}
                />
              </label>
            ))}
          </div>
        </section>
        <section className="admin-form-section admin-options">
          <label>
            <input
              type="checkbox"
              checked={form.bestSeller}
              disabled={!editable}
              onChange={e => update("bestSeller", e.target.checked)}
            />
            {t("bestSeller")}
          </label>
          <label>
            <input
              type="checkbox"
              checked={form.newArrival}
              disabled={!editable}
              onChange={e => update("newArrival", e.target.checked)}
            />
            {t("newArrival")}
          </label>
          <label className="admin-visibility">
            <input
              type="checkbox"
              checked={form.published}
              disabled={!editable}
              onChange={e => update("published", e.target.checked)}
            />
            <span>
              <strong>{t("visible")}</strong>
              <small>{t("visibilityHint")}</small>
            </span>
          </label>
        </section>
      </fieldset>
      {errorKey && (
        <div className="admin-error" role="alert">
          {t(errorKey)}
        </div>
      )}
      {editable && (
        <div className="admin-save-bar">
          <small>{t("notice")}</small>
          <button
            className="button button-orange"
            disabled={busy}
            type="submit"
          >
            {busy ? (
              <LoaderCircle size={17} className="admin-spinner" />
            ) : (
              <Save size={17} />
            )}
            {t(uploading ? "uploading" : saving ? "saving" : "save")}
          </button>
        </div>
      )}
    </form>
  );
}
