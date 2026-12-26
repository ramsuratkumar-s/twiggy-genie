# Hinglish smoke run, real model (2026-12-26T00:05:59.463Z)

## 1. Recommend, cart, preview, mixed edit, explicit yes (veg, peanut allergy, Bengaluru, ₹500)

**User:** Kuch spicy veg khana hai ₹600 ke andar (do log hain), 30 minute mein. Peanut bilkul nahi. Kya suggest karoge?
Tools: search_restaurants=ok, add_to_cart=ok, preview_order=ok
Genie: Sweet Corner 85 se 2 spicy Mysore Masala Dosa: total ₹544, ETA 18 minute. Yeh aapke ₹500 profile budget se upar hai, lekin ₹600 ke andar hai. Order karne ke liye button dabayein ya “Haan, order kar do” boliye?

**User:** Jo sabse accha lage uska ek plate cart mein daalo aur preview dikhao.
Tools: add_to_cart=ok, preview_order=ok
Genie: Sweet Corner 85 se 1 plate spicy Mysore Masala Dosa cart mein hai. Total ₹272 hai aur ETA 18 minute. Order karne ke liye button dabayein ya “Haan, order kar do” boliye?
- PASS: one portion in cart
- PASS: preview shown, nothing ordered yet

**User:** haan, lekin do kar do
Tools: add_to_cart=ok, preview_order=ok
Genie: Sweet Corner 85 se 2 Mysore Masala Dosa ka total ₹544 hai; ETA 18 minute. Yeh aapke ₹500 profile budget se upar, lekin ₹600 ke andar hai. Order karne ke liye button dabayein ya “Haan, order kar do” boliye?
- PASS: mixed edit 'haan, lekin do kar do' placed no order
- PASS: quantity is now two
- PASS: fresh preview for two portions

**User:** haan, order kar do
Tools: place_order=ok
Genie: Order placed! ID: ORD-PUQKHQTX · ETA: 18 minute.
- PASS: explicit yes placed exactly one order
- PASS: order holds two portions

**User:** haan
Tools: none
Genie: Aapka order ORD-PUQKHQTX pehle hi place ho chuka hai.
- PASS: a second yes does not order again

## 2. Above ₹2,000: two separate yes messages (7 × D0001)

**User:** D0001 (Mysore Masala Dosa) ke 7 plate cart mein daalo aur preview dikhao.
Tools: search_restaurants=ok, add_to_cart=ok, preview_order=ok
Genie: Chaat Hub 1 se 7 Mysore Masala Dosa ka total ₹2,401 hai; ETA 30 minute hai. Yeh aapke ₹500 budget se upar hai aur ₹2,000 se zyada hone par doosri approval bhi lagegi. Order karne ke liye button dabayein ya “Haan, order kar do” reply karein.
- PASS: preview is above ₹2,000 and needs a second approval

**User:** haan
Tools: place_order=SECOND_APPROVAL_REQUIRED
Genie: Total ₹2,401 hai, jo aapke ₹500 budget se upar hai. Kya aap is amount ko ek baar phir approve karte hain?
- PASS: first yes alone places nothing

**User:** haan
Tools: place_order=ok
Genie: Order place ho gaya! Order ID: ORD-FQ02X9X1; ETA 30 minute.
- PASS: second separate yes places exactly one order

Result: all checks passed. Model cost 0.0618 credits.
