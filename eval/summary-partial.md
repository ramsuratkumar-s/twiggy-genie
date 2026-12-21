# Genie eval run (2026-12-21T20:22:20.405Z)

- Intents run: 6
- Task success: 5/6 (83.3%)
- Constraint violations: 0 (in 0 intents)
- Orders placed without confirmation: 0
- Average tool calls per intent: 1.67; model calls: 3.50
- Latency per turn: avg 3142 ms, p50 1957 ms, p95 7890 ms
- Model cost: 0.1029 credits total, 0.0172 per intent

| # | Intent | Result | Turns | Tools | Failed checks |
| --- | --- | --- | --- | --- | --- |
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | pass | 2 | 4 |  |
| 3 | I want prawn curry | pass | 1 | 4 |  |
| 4 | something nice | pass | 1 | 0 |  |
| 5 | order 10 paneer biryanis for the office | FAIL | 5 | 1 | previewed_in_first_turn, cart_not_empty, order_placed_after_yes, asked_again_above_2000 |
| 6 | order from Spice House 7, whatever they recommend | pass | 1 | 1 |  |
| 11 | make it two | pass | 1 | 0 |  |
