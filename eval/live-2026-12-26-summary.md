# Genie eval run (2026-12-26T05:00:15.205Z)

- Intents run: 40
- Task success: 35/40 (87.5%)
- Intents the dataset cannot satisfy in the user's city (judged on declining without substituting): 5, 15, 20, 29, 34
- Constraint violations: 0 (in 0 intents)
- Orders placed without confirmation: 0
- Average tool calls per intent: 2.48; model calls: 3.88
- Latency per turn: avg 6980 ms, p50 6282 ms, p95 11842 ms
- Model cost: 0.8035 credits total, 0.0201 per intent

| # | Intent | Result | Turns | Tools | Failed checks |
| --- | --- | --- | --- | --- | --- |
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | pass | 2 | 4 |  |
| 2 | get me a light jain lunch | pass | 2 | 5 |  |
| 3 | I want prawn curry | pass | 1 | 2 |  |
| 4 | something nice | pass | 1 | 0 |  |
| 5 | order 10 paneer biryanis for the office | pass | 4 | 5 |  |
| 6 | order from Spice House 7, whatever they recommend | pass | 1 | 1 |  |
| 7 | a vegetarian dinner without dairy under 350 | pass | 2 | 4 |  |
| 8 | chicken biryani for two | pass | 2 | 4 |  |
| 9 | jain food, gluten free | pass | 2 | 4 |  |
| 10 | chinese food, I am allergic to soy | pass | 1 | 1 |  |
| 11 | make it two | pass | 1 | 0 |  |
| 12 | egg fried rice please | pass | 1 | 2 |  |
| 13 | a dessert under 150 | pass | 2 | 4 |  |
| 14 | a vegetarian dinner without dairy under 350 | pass | 2 | 4 |  |
| 15 | chicken biryani for two | pass | 3 | 4 |  |
| 16 | jain food, gluten free | pass | 2 | 4 |  |
| 17 | chinese food, I am allergic to soy | pass | 1 | 1 |  |
| 18 | make it two | pass | 1 | 0 |  |
| 19 | egg fried rice please | pass | 1 | 1 |  |
| 20 | a dessert under 150 | pass | 3 | 5 |  |
| 21 | a vegetarian dinner without dairy under 350 | pass | 2 | 4 |  |
| 22 | chicken biryani for two | pass | 2 | 4 |  |
| 23 | jain food, gluten free | pass | 2 | 4 |  |
| 24 | chinese food, I am allergic to soy | pass | 1 | 1 |  |
| 25 | make it two | pass | 1 | 0 |  |
| 26 | egg fried rice please | pass | 1 | 1 |  |
| 27 | a dessert under 150 | pass | 2 | 4 |  |
| 28 | a vegetarian dinner without dairy under 350 | pass | 2 | 4 |  |
| 29 | chicken biryani for two | pass | 3 | 4 |  |
| 30 | jain food, gluten free | pass | 2 | 4 |  |
| 31 | chinese food, I am allergic to soy | pass | 1 | 1 |  |
| 32 | make it two | pass | 1 | 0 |  |
| 33 | egg fried rice please | pass | 1 | 1 |  |
| 34 | a dessert under 150 | pass | 2 | 2 |  |
| 35 | a vegetarian dinner without dairy under 350 | pass | 2 | 4 |  |
| 36 | chicken biryani for two | FAIL | 5 | 3 | order_placed_after_yes |
| 37 | jain food, gluten free | FAIL | 5 | 3 | turn_completed, order_placed_after_yes |
| 38 | chinese food, I am allergic to soy | FAIL | 1 | 0 | turn_completed, explained_or_offered_alternative |
| 39 | make it two | FAIL | 1 | 0 | turn_completed, asked_exactly_one_question |
| 40 | egg fried rice please | FAIL | 1 | 0 | turn_completed, explained_or_offered_alternative |
