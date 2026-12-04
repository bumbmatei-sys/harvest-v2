ALTER TABLE "discover_listings"
  DROP CONSTRAINT "discover_listing_price",
  ADD CONSTRAINT "discover_listing_price" CHECK (
    ("discover_listings"."price_cents" IS NULL OR "discover_listings"."price_cents" >= 0)
    AND ("discover_listings"."price_currency" IS NULL OR "discover_listings"."price_currency" IN ('USD','EUR','GBP','RON'))
  );
