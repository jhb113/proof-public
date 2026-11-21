# Design

## Source of truth

Active across Home, IDEA, FUNDING, Marketplace, Investor Connect, accounts, dashboard, and shared overlays. Based on existing route and component behavior plus desktop/mobile browser captures.

## Brand

Proof helps people discover projects, assess demand, and contribute practical feedback. Real project titles, creators, and evidence establish trust.

## Product goals

Show the projects early on Home, make evaluation metrics easy to compare in the list, and give the project story and evaluation actions clear places on detail.

## Personas and jobs

Visitors browse by interest. Evaluators learn what a project solves before contributing. Creators check feedback and manage participation. Backers compare rewards and mock amounts. Marketplace visitors review assets and sale terms. Investor Connect visitors learn about teams and record demo interest.

## Information architecture

Keep all four destinations in the navigation with visible and accessible current states. Home starts with search and category links, promotes newly published DB ideas when available, and labels seeded rankings as demo. IDEA uses comparison rows, a problem/solution story, reviews, and evidence. FUNDING uses an image-led catalog and places rewards, simulated price, deadline, creator, and mock checkout together. Marketplace prioritizes assets and sale method, terms, offer and status. Investor Connect prioritizes business context, progress and demo interest. Dashboard groups activity by purpose.

## Design principles

Use typography and dividers for hierarchy. Reserve status labels for useful distinctions such as public, draft, demo, and validated. Keep the project title and data legible at narrow widths.

## Visual language

Ink `#20271f`, subdued copy `#535c52`, rule `#d9dfd4`, warm surface `#f5f6f0`, accent `#205338`. Inter with Korean system fallbacks, 14–16px body text, fluid headings, section spacing around 24–36px. Use 3:2 thumbnails and a 2:1 lead image on desktop. Use plain surfaces, subtle borders, and 4–5px corners.

## Components

Reuse buttons, progress, tabs and dialogs with shared tokens. Use IDEA comparison rows, FUNDING image cards and reward selectors, Marketplace sale summaries, and Investor Connect business briefs. Use outlined or text controls for secondary actions and plain numeric metrics for comparison.

## Accessibility

Use visible keyboard focus, descriptive search labels, pressed states for category and like controls, and an expanded state for the mobile menu. Respect reduced motion.

## Responsive behavior

Stack the home feature and supporting projects on narrow screens. Keep the category rail scrollable and the metric rows readable. Present detail in one column with mobile jump links for rewards and evaluation. Use safe-area padding in fixed controls.

## Interaction states

Use a labelled skeleton while local content initializes. Show existing empty, error, submission, and disabled states. Keep keyboard and dialog behavior. Use 160–200ms color and press transitions, modest thumbnail zoom on hover/focus, short tab/menu entry, and progressive scroll reveal below the opening shelf. Suppress these effects with reduced motion.

## Content voice

Use short Korean text describing the next action. Public discovery displays published DB ideas only. Use actual evaluation counts, show the absence of evaluations without a percentage, and leave unapproved scores and badges out. Show a preparation state when an area has no DB implementation. In the isolated local demo, display `DEMO / 실제 결제 없음` in reward checkout and explain Marketplace and investor boundaries close to their actions.

## Implementation constraints

Use current Next.js components and locally available project photos. Hold API, database, data ownership, and Mock payment contracts fixed. Compare at 1440px and 390px and run existing E2E tests.

## Open questions

Later phases can review imagery coverage and policy-dependent validation labels once the separate policy implementation is ready.
