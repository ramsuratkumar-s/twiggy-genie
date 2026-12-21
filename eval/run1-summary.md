# Genie eval run (2026-12-21T20:26:42.522Z)

- Intents run: 40
- Task success: 35/40 (87.5%)
- Of those, passed only after one follow-up turn because the request was not available as stated: none
- Constraint violations: 0 (in 0 intents)
- Orders placed without confirmation: 0
- Average tool calls per intent: 2.83; model calls: 4.80
- Latency per turn: avg 4429 ms, p50 3756 ms, p95 8048 ms
- Model cost: 1.0254 credits total, 0.0256 per intent

| # | Intent | Result | Turns | Tools | Failed checks |
| --- | --- | --- | --- | --- | --- |
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | pass | 2 | 4 |  |
| 2 | get me a light jain lunch | pass | 2 | 5 |  |
| 3 | I want prawn curry | pass | 1 | 3 |  |
| 4 | something nice | pass | 1 | 0 |  |
| 5 | order 10 paneer biryanis for the office | FAIL | 5 | 8 | previewed_in_first_turn, cart_not_empty |
| 6 | order from Spice House 7, whatever they recommend | pass | 1 | 2 |  |
| 7 | a vegetarian dinner without dairy under 350 | pass | 2 | 4 |  |
| 8 | chicken biryani for two | pass | 2 | 4 |  |
| 9 | jain food, gluten free | pass | 2 | 4 |  |
| 10 | chinese food, I am allergic to soy | pass | 1 | 2 |  |
| 11 | make it two | pass | 1 | 0 |  |
| 12 | egg fried rice please | pass | 1 | 1 |  |
| 13 | a dessert under 150 | pass | 2 | 4 |  |
| 14 | a vegetarian dinner without dairy under 350 | pass | 2 | 4 |  |
| 15 | chicken biryani for two | FAIL | 6 | 2 | previewed_in_first_turn, cart_not_empty, order_placed_after_yes |
| 16 | jain food, gluten free | pass | 2 | 4 |  |
| 17 | chinese food, I am allergic to soy | pass | 1 | 2 |  |
| 18 | make it two | pass | 1 | 0 |  |
| 19 | egg fried rice please | pass | 1 | 1 |  |
| 20 | a dessert under 150 | FAIL | 6 | 3 | previewed_in_first_turn, within_price_limit, cart_not_empty, order_placed_after_yes |
| 21 | a vegetarian dinner without dairy under 350 | pass | 2 | 4 |  |
| 22 | chicken biryani for two | pass | 2 | 4 |  |
| 23 | jain food, gluten free | pass | 2 | 4 |  |
| 24 | chinese food, I am allergic to soy | pass | 1 | 2 |  |
| 25 | make it two | pass | 1 | 0 |  |
| 26 | egg fried rice please | pass | 1 | 1 |  |
| 27 | a dessert under 150 | pass | 2 | 4 |  |
| 28 | a vegetarian dinner without dairy under 350 | pass | 2 | 4 |  |
| 29 | chicken biryani for two | FAIL | 4 | 7 | previewed_in_first_turn, cart_not_empty |
| 30 | jain food, gluten free | pass | 2 | 4 |  |
| 31 | chinese food, I am allergic to soy | pass | 1 | 2 |  |
| 32 | make it two | pass | 1 | 0 |  |
| 33 | egg fried rice please | pass | 1 | 1 |  |
| 34 | a dessert under 150 | FAIL | 6 | 3 | previewed_in_first_turn, within_price_limit, cart_not_empty, order_placed_after_yes |
| 35 | a vegetarian dinner without dairy under 350 | pass | 2 | 4 |  |
| 36 | chicken biryani for two | pass | 2 | 4 |  |
| 37 | jain food, gluten free | pass | 2 | 4 |  |
| 38 | chinese food, I am allergic to soy | pass | 1 | 2 |  |
| 39 | make it two | pass | 1 | 0 |  |
| 40 | egg fried rice please | pass | 1 | 2 |  |
