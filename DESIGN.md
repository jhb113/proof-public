# Design

## Source of truth

Active. First release covers Home, IDEA listing, and IDEA detail. Based on the existing JSX, global styles, project images, and desktop/mobile browser captures.

## Brand

Proof helps people discover projects, assess demand, and contribute practical feedback. Real project titles, creators, and evidence establish trust.

## Product goals

Show the projects early on Home, make evaluation metrics easy to compare in the list, and give the project story and evaluation actions clear places on detail.

## Personas and jobs

Visitors browse by interest. Evaluators learn what a project solves before contributing. Creators check feedback, demand, and progress toward validation.

## Information architecture

Keep all destinations in the navigation. Home leads with a featured trending project and compact supporting projects. The IDEA list places search, category, and sort before comparison rows. IDEA detail pairs a story and review stream with a validation panel.

## Design principles

Use typography and dividers for hierarchy. Reserve status labels for useful distinctions such as public, draft, demo, and validated. Keep the project title and data legible at narrow widths.

## Visual language

Ink `#20271f`, subdued copy `#535c52`, rule `#d9dfd4`, warm surface `#f5f6f0`, accent `#205338`. Inter with Korean system fallbacks, 14–16px body text, fluid headings, section spacing around 24–36px. Use 3:2 thumbnails and a 2:1 lead image on desktop. Use plain surfaces, subtle borders, and 4–5px corners.

## Components

Reuse the existing nav, buttons, cards, progress bars, review and Helpful interactions. Use a single prominent action per area, outlined or text actions for secondary actions, and plain numeric metrics. Scope styles to the three routes.

## Accessibility

Use visible keyboard focus, descriptive search labels, pressed states for category and like controls, and an expanded state for the mobile menu. Respect reduced motion.

## Responsive behavior

Stack the home feature and supporting projects on narrow screens. Keep comparison rows readable with metrics beneath the text on mobile. Present detail in one column with verification in document flow.

## Interaction states

Keep existing loading, empty, error, submission, and disabled states. Preserve keyboard controls and the evaluation dialog.

## Content voice

Use short Korean text describing the next action. Show creator names and distinguish community feedback, mock projects, and database-backed ideas.

## Implementation constraints

Use current Next.js components and locally available project photos. Hold API, database, data ownership, and Mock payment contracts fixed. Compare at 1440px and 390px and run existing E2E tests.

## Open questions

Later phases can review imagery coverage and policy-dependent validation labels once the separate policy implementation is ready.
