# PDSE Design-System and UI Synchronization Audit — 2026-11-10

**Status:** SOURCE-BASED AUDIT / NO UI OR STYLE CHANGES  
**Inspected source:** `src/styles.css` at the active PR #72 head branch.  
**Purpose:** Establish what the PDSE design/UX synchronizer must respect before it can generate or modify interface code.

## 1. Current styling architecture

The current global stylesheet combines two visual layers:

1. **Quanta / Higgsfield foundation**
   - Imports Tailwind v4 and `@higgsfield/quanta/tailwind.css`.
   - Imports Quanta-based composer, media-card, generation-card, setting-trigger, prompt-box and icon-tile component styles.
   - Maps semantic Tailwind aliases to `--hf-color-*` tokens, including backgrounds, text, borders, focus rings, destructive states and chart colors.
   - Declares Tailwind spacing as `0.25rem` and radius aliases derived from `--radius`.

2. **SWENETR brand layer**
   - Declares independent `--sw-*` tokens for black/panels, gold/light gold, ivory, muted text, borders and radius.
   - Uses a cinematic black/gold visual system, rounded controls/cards, radial/linear backgrounds, hero geometry and photographic commerce scenes.
   - Adds page-specific classes for storefront, catalog, merchant console, authentication, dashboards, counters, language picker, music toggle and other branded sections.

The CSS itself documents Quanta as the visual source of truth for Quanta components, while the later SWENETR rules form a separate application brand layer. The PDSE must preserve this separation rather than treating the two token systems as interchangeable.

## 2. Concrete synchronization risks

### A. Competing global font declarations

- The stylesheet imports Amiri, IBM Plex Sans Arabic and Reem Kufi from Google Fonts.
- The Quanta base layer sets body font to `var(--hf-type-family-secondary)`.
- A later SWENETR global `body` rule overrides it with `"Noto Sans Arabic", "Tahoma", sans-serif`.
- The imported Arabic families are not, by this declaration alone, the active body family.

**Impact:** A future design-token generator must not infer the active font from import statements. It must resolve cascade order and actual component-level font declarations first.

### B. Parallel token vocabularies

- Quanta semantic aliases are based on `--hf-color-*`.
- SWENETR brand colors are declared separately as `--sw-black`, `--sw-panel`, `--sw-gold`, `--sw-gold-light`, `--sw-ivory`, `--sw-muted` and `--sw-line`.
- Many later declarations still use raw hex/RGBA values directly instead of the SWENETR variables.
- Radius tokens are separately declared as `--sw-radius-xs/sm/md/lg`.

**Impact:** Automatic UI changes must use the correct token family for the target component and should not create a third competing palette or spacing/radius system.

### C. Large global stylesheet with layered overrides

- `src/styles.css` contains base framework setup, component imports, SWENETR v1 brand rules, responsive rules, later v1.1 surfaces, further visual refinements, photographic scenes, and curved-interface rules.
- Some selectors are deliberately redefined later in the same file. The last applicable declaration wins.
- Mobile and tablet breakpoints include 980px, 900px and 640px; reduced-motion overrides are present.
- Direction-specific selectors use `[dir="rtl"]` and `[dir="ltr"]` for layout and visual behavior.

**Impact:** File-level parallel editing of this stylesheet is high-conflict. Design-token and shared CSS edits require a single owner/integration lane; route-level component changes can be split only after shared token and component contracts are frozen.

### D. Accessibility and motion behavior must be preserved

The current source includes explicit focus-visible styling for selected controls and multiple `prefers-reduced-motion: reduce` rules. The surface contract also requires keyboard/accessibility review and reduced-motion checks.

**Impact:** The UI synchronizer must treat accessibility and reduced-motion rules as acceptance criteria, not optional polish.

## 3. Current UI synchronization baseline

The versioned `schemas/pdse-ui-surface-contract.json` is the current route/journey map for:
- Storefront and customer checkout — `src/routes/index.tsx`
- Merchant dashboard — `src/routes/dashboard.tsx`
- Owner/developer accounting controls — `src/routes/developer.tsx`
- Authentication entry — `src/routes/login.tsx`
- Shared visual system — `src/styles.css`

The same contract defines review checks for:
- RTL and LTR behavior.
- Mobile and desktop breakpoints.
- Keyboard navigation and accessible labels.
- Loading, empty, error, pending and unavailable states.
- No invented business states where an approved API contract is absent.

The finance mapping deliberately includes the three confirmed monetary surfaces; the security mapping includes login and role-gated merchant/owner surfaces. These are review targets only, not proof that every state is implemented.

## 4. Parallel development policy for design and UI

**Can run in parallel now (read-only / exploration):**
- Inventory Quanta and SWENETR tokens, component imports, breakpoints and direction rules.
- Map each route to user roles, journeys, and loading/empty/error/pending/permission states already evidenced in code.
- Accessibility and RTL/LTR audits that do not alter shared CSS.
- Design explorations and annotated proposals that do not overwrite the current visual source.

**Can run in parallel after contract freeze:**
- Route-level UI work on independent screens using the same frozen component/token contract.
- UX journey refinements and tests against stable role/state/API mocks.
- Isolated component implementation when shared CSS ownership is explicit.

**Must remain serial:**
- `src/styles.css` global token/cascade changes.
- Quanta ↔ SWENETR token reconciliation.
- Shared navigation, typography and global layout primitives.
- Any monetary UI changes until currency precision and read-model/API contracts are frozen.
- Authentication/role-gated UI behavior until server authorization contracts are approved.

## 5. Next required design-system deliverables

1. Create a canonical token ownership map: Quanta semantic tokens vs SWENETR brand tokens, including allowed use by component layer.
2. Decide the active typography contract for Arabic, English and future language packs; do not change fonts based on import presence alone.
3. Extract shared component contracts for navigation, buttons, cards, forms, language selector, status/feedback and dashboard panels.
4. Map screen-state coverage to actual route/API evidence and distinguish implemented from missing/planned states.
5. Add visual regression and accessibility checks to the UI acceptance gate.
6. Only after approval, refactor the CSS incrementally with one serialized stylesheet owner.

## 6. Safety and status

- No CSS, route, component, design token, font, layout, or user-facing copy was changed by this audit.
- No UI implementation is automatically authorized by a domain-impact report.
- The current UI surface contract remains `draft`; implementation lanes stay blocked until the required shared contracts are frozen.
- This document is an evidence-based inventory, not a visual QA pass or a claim of design completion.
