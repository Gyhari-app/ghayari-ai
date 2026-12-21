# Request-first marketplace ("ايش تحتاج لسيارتك؟") — design

Status: APPROVED by owner (v1 without voice notes). Live-database migrations still need separate explicit approval.

## Intent
Make GHAYARI as easy as sending a message. A customer says what they need (photo or text) for a saved car; real suppliers reply with offers; the customer picks one and follows a simple status timeline. No catalog browsing required.

Why: the business earns commission on successful sales, so the shortest path from "I need a part" to "a supplier answered me" is the product.

## Goals
- One-screen request flow for a returning customer: pick car, describe part, send.
- Suppliers see relevant open requests and answer in two taps (price, availability, lead time).
- Customer sees replies as a conversation-style list and a clear status timeline.
- Arabic RTL first, 44px touch targets, works on mobile.

## Non-goals (v1)
- Payments, payouts, commission collection (need explicit human approval; out of scope).
- Auto-confirming fitment, VIN decoding, image/voice recognition by AI.
- Voice notes (deferred by owner decision).
- Live chat between customer and supplier (replies are structured offers only).

## Anti-goals
- Never show prices, stock, delivery promises or ratings that no real supplier supplied.
- Never label a part "compatible" without a verified source; default label is "غير مؤكدة".
- Never expose a customer's phone to suppliers before the customer chooses that supplier.

## What the live database shows (project "Ghyari app", read-only inspection)
- `marketplace_part_requests` is text-only: part_name, vehicle_make/model/year, contact_phone, service_area, fulfillment_type, notes, status. No photo, voice, VIN or car link.
- RLS: customers insert/read their own rows (anonymous users blocked, status must be 'open'); admin can read/update. Suppliers cannot read requests at all.
- `catalog_supplier_offers` attaches to catalog products, not to requests, so there is nowhere to store "a supplier's answer to this request".
- All marketplace tables currently have 0 rows. `catalog_categories` has 10.
- The migration file in the repo does not create `marketplace_part_requests`; it exists only in the live DB. Step 0 of the build is to add the missing migration so the repo matches production.

## Approaches considered
1. **Structured replies on top of existing requests (recommended).** Additive migrations: `customer_vehicles`, `part_request_attachments`, `part_request_replies`, status values, supplier read policy. Reuses `marketplace_part_requests` as is.
2. Free-form chat threads (WhatsApp-like). Feels familiar but needs moderation, notifications and abuse handling; slower and riskier for v1.
3. Catalog-first search with offers. Matches current UI but needs real catalog data (0 rows) and fitment sources we do not have yet.

Chosen: 1.

## Design (v1)
Data (all additive, RLS on, nothing renamed or dropped):
- `customer_vehicles`: owner, make, model, year, optional VIN (text, owner-only).
- `part_request_attachments`: request, storage path (private bucket), kind (photo only in v1; voice deferred), owner-only plus admin.
- `part_request_replies`: request, supplier user, price (nullable), currency, availability_status, lead_time_hours, note, status. One reply per supplier per request.
- Requests gain optional `vehicle_id`; status flow: open, offers_received, supplier_chosen, fulfilled, cancelled.
- Suppliers (approved only, via existing `supplier_applications`) can read open requests without contact_phone; phone is released only to the chosen supplier.
- Every supplier-supplied value records source and time (`retrieved_at` style) per project rules.

UI:
- Customer: home asks "ايش تحتاج لسيارتك؟"; my car; send (photo/text); replies list; timeline.
- Supplier: inbox of open requests, reply form (price, availability, lead time).
- Empty states are honest ("لا توجد عروض بعد") and clearly marked demo data if any is shown.

## Open items
- Assumption (unanswered): real suppliers are not yet onboarded. Build order therefore starts with supplier onboarding + inbox, then the customer flow, so customers never hit an empty marketplace.
- Decided: v1 has no voice notes (photo + text only). Voice is deferred.
- Needs your approval before any live-database migration is applied.

## Build order
0. Migration for the existing requests table + RLS tests. 1. Supplier inbox and reply. 2. Customer car + request + replies. 3. Status timeline. 4. Notifications. Each step is its own branch and PR.
