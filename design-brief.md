# SWENETR — Design brief

- **Design read:** A premium Arabic-first trade network for merchants, suppliers and customers, with a cinematic black-and-gold identity and immediately legible commerce actions.
- **Concept spine:** The golden route — a single order moving through a connected network, with the possibility of a clearly governed alternate route.
- **Delivery tier:** cinema, adapted for a zero-cash MVP with CSS-led motion and scroll-led narrative rather than paid generated video. This preserves the selected cinematic interaction without consuming paid generation credits.
- **Animation mode:** animated-website — user selected cinematic motion with scroll interaction; implementation uses native scroll navigation, reveal-ready story sections and reduced-motion-safe CSS because the available account cannot submit image/video generation on its current plan.
- **Journey shape:** single-shot narrative expressed as a sequence of scroll chapters, not a generated film.
- **Journey:** (1) the connected trade globe; (2) merchants, suppliers and customers; (3) the product catalog; (4) order creation and status; (5) merchant workspace and the next phase of SWENETR.
- **World grammar:** dark obsidian surfaces, thin gold route lines, restrained Islamic geometric references, orbital rings, fine grid structures, tactile borders and generous negative space.
- **Mobile framing:** the globe becomes a low-opacity background below the hero copy; navigation collapses to the brand and one CTA; all commerce cards and forms become a single-column flow.
- **Locked palette:** #080807 obsidian, #11110F graphite, #D7B56D muted gold, #F4D99C highlight gold, #F7F0DF warm ivory. Gold is reserved for route, action and emphasis; no neon gradients.
- **Locked type:** system Arabic fallback stack with a clear sans-serif hierarchy; later, licensed or freely hosted Arabic display fonts can be added after verifying redistribution rights.
- **Section plan:** cinematic hero; editorial network introduction; product catalog; process timeline; merchant workspace; closing brand statement.
- **Asset plan:** custom authored SVG brand mark and geometric commerce illustration, CSS orbital geometry, icon family and Open Graph metadata. Paid image/video generation is not available under the current account state; no stock imagery or fabricated generated assets are claimed.
- **CTA inventory:** hero catalog CTA; hero network CTA; nav start CTA; per-product order CTA; merchant account submit; login/register tabs; product create CTA; order state controls; footer CTA.
- **Motion contract:** no passive video loop; CSS motion is subtle and user-scroll-led. All motion is disabled/reduced under `prefers-reduced-motion`.
- **Trust contract:** demo catalog records are explicitly described as illustrative; order submission is recorded but is not a payment; no external marketplace, shipping, tax or AI integration is claimed as live.


## 2026-10-18 additive visual and interaction update

- Product presentation is intentionally denser: smaller product art/cards and responsive 4/3/2-column grid behavior, while preserving readable price/title and rounded card corners.
- Main storefront now presents a search field with All / Products / Merchants scopes and a hierarchy of main categories followed by subcategories. Category taxonomy is a working initial inventory and requires source-backed competitor comparison before being called exhaustive.
- Rename public “catalog” language to “store” in user-facing navigation and section headings.
- Add footer destinations: About, Contact, Suggestions and Usage Policies. Contact/suggestion forms have persistence in the database, but admin inbox, moderation and spam controls remain a follow-up requirement.
- Full horizontal SVG wordmark is used for principal brand lockups. Small symbol-only placements may remain only where an icon is appropriate; review the closing hero mark and all responsive breakpoints during visual QA.
- Critical launch caveat: provider deploy status is successful, but all direct production probes tested at end of day returned 401 for HTML pages and the wordmark asset. No live visual acceptance can be claimed until access is repaired.
