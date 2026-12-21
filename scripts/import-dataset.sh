#!/usr/bin/env bash
# Step 1 of the idempotent importer: load the official CSVs into the landing tables.
# Step 2: run scripts/seed-merge.sql (upsert by official id, then empty the landing tables).
# Usage: scripts/import-dataset.sh [dataset_dir]   (needs psql access to the database)
set -euo pipefail
DIR="${1:-data/twiggy_genie_v1}"
if [ ! -f "$DIR/restaurants.csv" ]; then
  mkdir -p "$DIR"
  curl -fsSL -o /tmp/twiggy_genie_v1.zip "https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip"
  unzip -o -j -q /tmp/twiggy_genie_v1.zip -d "$DIR"
fi
psql -v ON_ERROR_STOP=1 -c "COPY public.import_restaurants FROM STDIN WITH CSV HEADER" < "$DIR/restaurants.csv"
psql -v ON_ERROR_STOP=1 -c "COPY public.import_dishes FROM STDIN WITH CSV HEADER" < "$DIR/dishes.csv"
echo "Landing tables loaded. Now apply scripts/seed-merge.sql."
