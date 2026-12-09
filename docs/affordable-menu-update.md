# Affordable sample menu and food photos

Updated December 9, 2026 (Asia/Manila).

## Result

Nine stores and 36 food choices remain. All items now have representative AI-generated food photographs instead of food emoji. Prices and portion descriptions are samples for a campus demonstration; they need cafeteria verification before real use. Pay-at-counter remains unchanged.

| Before | After | Why |
| --- | --- | --- |
| Category emoji repeated on every food item | A matching food photograph for each of the 36 choices | Helps students and teachers recognize what they are selecting |
| Older starter prices | Meals PHP 30-75, snacks/sandwiches PHP 15-40, drinks PHP 15-20, rice PHP 10 | Provides an affordable sample menu with clear portions |
| General descriptions | Serving count, rice inclusion and drink size where relevant | Makes the sample price easier to understand |

## Sample menu

| Store | Food | Sample price (PHP) | Sample serving |
| --- | --- | ---: | --- |
| Home-style Kitchen | Chicken Adobo | 60.00 | One student-size chicken adobo serving with steamed rice. Soy-vinegar sauce. |
| Home-style Kitchen | Pork Menudo | 55.00 | A regular serving of pork, potatoes and carrots in tomato sauce with rice. |
| Home-style Kitchen | Pinakbet with Rice | 40.00 | Mixed squash, eggplant, okra and string beans with rice. Cooked with shrimp paste. |
| Home-style Kitchen | Extra Rice | 10.00 | One scoop of steamed white rice. Add to any meal or soup. |
| Silog Station | Beef Tapsilog | 70.00 | A small serving of beef tapa with garlic rice and one fried egg. |
| Silog Station | Longsilog | 55.00 | Two small longganisa sausages with garlic rice and one fried egg. |
| Silog Station | Tocilog | 55.00 | A small serving of sweet pork tocino with garlic rice and one fried egg. |
| Silog Station | Hotsilog | 45.00 | Two small hotdogs with garlic rice and one fried egg. |
| Noodle House | Lomi | 45.00 | One regular bowl of thick egg noodles with egg and vegetables. |
| Noodle House | Pancit Bihon | 35.00 | One regular plate of rice noodles with vegetables and chicken. |
| Noodle House | Pancit Canton | 40.00 | One regular plate of stir-fried egg noodles with vegetables and chicken. |
| Noodle House | Chicken Mami | 40.00 | One regular bowl of chicken noodle soup with cabbage. |
| Soup Corner | Chicken Tinola | 50.00 | One bowl of chicken soup with green papaya, ginger and leafy greens. Rice is separate. |
| Soup Corner | Pork Sinigang | 60.00 | One bowl of pork and vegetables in tamarind broth. Rice is separate. |
| Soup Corner | Arroz Caldo | 30.00 | One regular bowl of chicken rice porridge with ginger and spring onion. |
| Soup Corner | Ginisang Monggo | 30.00 | One bowl of mung bean stew with leafy greens. Rice is separate; ask staff about ingredients. |
| Merienda Stall | Puto (3 pieces) | 20.00 | Three small steamed rice cakes. A simple snack between classes. |
| Merienda Stall | Bibingka | 25.00 | One small rice cake with coconut, served on a banana leaf. |
| Merienda Stall | Suman (2 pieces) | 20.00 | Two small sticky rice rolls wrapped in banana leaves. |
| Merienda Stall | Kutsinta (3 pieces) | 20.00 | Three small rice cakes with grated coconut. |
| Fresh Drinks | Buko Juice | 20.00 | One 250 ml cup of young coconut juice with coconut strips. |
| Fresh Drinks | Bottled Water (500 ml) | 15.00 | One 500 ml bottle of drinking water. |
| Fresh Drinks | Iced Tea | 15.00 | One 250 ml cup of iced tea. |
| Fresh Drinks | Calamansi Juice | 20.00 | One 250 ml cup of calamansi juice with ice. |
| Campus Grill | Chicken Inasal | 75.00 | One small grilled chicken portion with steamed rice. |
| Campus Grill | Pork Barbecue Meal | 55.00 | Two small pork barbecue skewers with steamed rice. |
| Campus Grill | Grilled Liempo | 75.00 | One regular serving of grilled pork belly with rice and dipping sauce. |
| Campus Grill | Chicken Barbecue Meal | 65.00 | One small chicken barbecue portion with steamed rice. |
| Sandwich Stop | Egg Sandwich | 25.00 | Egg filling between two slices of bread. |
| Sandwich Stop | Tuna Sandwich | 35.00 | Tuna filling between two slices of bread. |
| Sandwich Stop | Ham and Cheese Sandwich | 35.00 | Ham and cheese between two slices of bread. |
| Sandwich Stop | Classic Burger | 40.00 | One small burger with a patty, lettuce and sauce. |
| Baked Treats | Pandesal (3 pieces) | 15.00 | Three small soft bread rolls. |
| Baked Treats | Ensaymada | 25.00 | One small sweet bun with butter, sugar and cheese. |
| Baked Treats | Banana Bread | 20.00 | One regular slice of banana bread. |
| Baked Treats | Mamon | 20.00 | One small soft sponge cake. |

## Data preservation

The main data was backed up automatically to data/cafeteria.json.before-affordable-menu-v3.json before migration to schema version 3. Existing order snapshots are unchanged. Staff prices that differed from the old starter prices are retained, as are availability and customized descriptions. New prices apply only to untouched old defaults. The migration runs once; subsequent staff price edits survive restarts. The supplied main instance had zero orders and no custom price differences when inspected.

## Verification

- All 15 automated tests pass, including the new migration-preservation regression and all five priority-fix regressions.
- TypeScript checking and the production build pass.
- All 36 menu cards render a food photo; all nine deployed assets return HTTP 200 with image/webp.
- Visually inspected the generated photo atlases and desktop/mobile browser screenshots.
- Photos appear in food details, add confirmation and cart.
- Customer checkout: Chicken Adobo PHP 60 + Buko Juice PHP 20 = PHP 80, with two store fulfillments and Pay at counter.
- Staff menu displays the same updated prices and all 36 items.
- Simulated image failure displays Photo unavailable while ordering remains enabled.
- Mobile cart at 390 x 844 has no document-wide horizontal overflow.
- Main local server restarted and migration backup/order preservation verified.

## Assets

Food images: public/food/kitchen.webp, silog.webp, noodles.webp, soups.webp, merienda.webp, drinks.webp, grill.webp, sandwiches.webp and bakery.webp. Total: 1,603,942 bytes. Each atlas has four food views; these are generated illustrations in a photographic style, not actual cafeteria photographs. Local loading avoids third-party image-host dependence.

The built-in image_gen tool produced the original photographs. WebP encoding preserves the dimensions and content; CSS displays the correct quadrant for each item. Original generated PNGs remain in their default generated_images location. Full generation prompts are recorded in [food-photo-prompts.md](food-photo-prompts.md).

## Demo reminder

The previous PHP 110 demonstration example is now **PHP 80** (Chicken Adobo PHP 60 plus Buko Juice PHP 20). Update spoken examples accordingly. Real-phone and public-deployment verification remain separate.
