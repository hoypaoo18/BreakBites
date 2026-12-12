# Sample calorie estimates

All 36 starter items include caloriesKcal, displayed as estimated kcal per serving on menu cards and food details. Cart lines multiply that value by quantity, including zero-calorie water. Unknown custom items omit calories.

Values are authored illustrative estimates for the portions described in the sample catalog, not laboratory measurements or verified cafeteria recipe calculations. Rice meals include their rice; soup-only items exclude extra rice. Actual recipes, oil, sugar and serving weights can change energy substantially. No dietary recommendations or health claims are made.

General ingredient reference: USDA cooked white rice is approximately 130 kcal per 100 g (https://www.ars.usda.gov/ARSUserFiles/80400535/Data/SR/SR28/reports/sr28fg20.pdf). This does not validate the estimates for mixed dishes. Staff should validate actual recipes and weighed portions before public deployment.

Existing menu records receive missing estimates on startup. Prices, availability, descriptions, existing estimates and past orders are preserved. SQLite persists the added menu payload fields.
