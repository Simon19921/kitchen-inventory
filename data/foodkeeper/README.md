# USDA FoodKeeper data (source for the M4 shelf-life table)

- **File:** `foodkeeper-en.json`, the English JSON from the USDA Food Safety and Inspection Service, `https://www.fsis.usda.gov/shared/data/EN/foodkeeper.json`, listed on data.gov as [FSIS - FoodKeeper Data](https://catalog.data.gov/dataset/fsis-foodkeeper-data).
- **Downloaded:** 2026-12-17 by the owner in a browser (the USDA site refuses automated downloads). SHA-256 `037df0d301126acd8a48824506f04d49d8be1a1144b81fa69e4170228dc2e91a`.
- **Contents:** sheets `Version` (data version 128, "Modified_Date" 09-06-2018; data.gov lists the dataset as updated 2025-01-22), `Category` (25), `Product` (661 foods: pantry, fridge and freezer times, also "from date of purchase" and "after opening"), `CookingTips`, `CookingMethods`, `Data Dictionary`.
- **Use:** M4 builds a compact bilingual shelf-life table from it (Health Canada's chart wins for meats, poultry, fish and leftovers where they differ; Québec's Thermoguide+ gives the time once opened of cream, sour cream, tofu, plant drinks, yogurt and kefir). The app does not load this file directly.
- **License:** US federal government data, public domain in the US; listed as public access on data.gov.
