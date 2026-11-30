import { getDb, closeDb } from "./db";
import { products as productTable } from "../drizzle/schema";
import { products as seedProducts } from "../shared/shop";
import { dictionaries, type Language } from "../shared/i18n";

const languages: readonly Language[] = ["lo", "th", "en", "vi"];

async function seed() {
  const db = await getDb();
  if (!db) throw new Error("DATABASE_UNAVAILABLE");

  // Count every row, including soft-deleted ones, so reruns cannot restore an
  // admin-deleted sample or overwrite any real catalog data.
  const existing = await db
    .select({ id: productTable.id })
    .from(productTable)
    .limit(1);
  if (existing.length > 0) {
    console.log("Seed skipped; product table already contains rows.");
    return;
  }

  const rows = seedProducts.map((product, index) => ({
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    names: Object.fromEntries(
      languages.map(language => [
        language,
        dictionaries[language][product.title],
      ])
    ) as Record<Language, string>,
    descriptions: Object.fromEntries(
      languages.map(language => [
        language,
        dictionaries[language][product.description],
      ])
    ) as Record<Language, string>,
    category: product.category,
    prices: product.prices,
    imageKey: product.image.replace(/^\/manus-storage\//, ""),
    color: product.color,
    bestSeller: product.bestSeller,
    newArrival: Boolean(product.newArrival),
    published: true,
    isSample: true,
  }));

  await db.insert(productTable).values(rows);
  console.log(`Seeded ${rows.length} sample products.`);
}

seed()
  .catch(error => {
    console.error(error instanceof Error ? error.message : "SEED_FAILED");
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await closeDb();
    } catch {
      process.exitCode = 1;
    }
  });
