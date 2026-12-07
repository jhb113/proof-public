# Design

## Source of truth

Active, updated 2026-11-30. The Stitch sections below govern the shared visual system and current application routes. Product policy comes from `docs/PROOF-POLICIES.md`.

### Stitch Creator Community, phase 1

The reference is `stitch_proof_ui_ux_redesign.zip`, particularly `proof_design_system_creator_community.md`. C is the design direction. The shared header connects real routes and the mobile bar keeps the four discovery areas and personal activity reachable. The mobile detail header has the contextual back link and real validation state. The desktop grid is capped at 1280px with 24px outer gutters and switches to 16px mobile gutters.

Warm porcelain `#FFFBF9`, white cards, espresso `#261814`, coral `#A83300`, teal `#00628B` and warm outlines `#E8D5CE` come from the Stitch specification. Noto Sans KR is for headings, IBM Plex Sans KR for text and metadata, JetBrains Mono for counts and percentages. Use 12px controls and standard cards, 16px featured cards, and pill navigation or tags. Interactive changes use 140ms ease-out and reduced-motion support. The current light UI follows the export.

The hero uses a real published IDEA when available. Discovery cards use existing API and Storage data. Activity and validation show the existing public data or a clear empty state. The evaluation form retains its validations and mutations. Evaluate on detail without promising bonus points, and present missing quality as unjudged. Public badges, unauthorized participant lists, sample REP and usable MP stay out of the public screen.

| Surface | Desktop / mobile export | App route and status |
| --- | --- | --- |
| IDEA discovery | `c._idea` / `idea_2` | `/ideas`, phase 1 |
| IDEA detail and evaluation | `idea_1` / `idea_3` | `/ideas/[id]`, phase 1 |
| IDEA writing | `_1` / `_4` | `/ideas/new`, `/ideas/[id]/edit`, writer flow |
| FUNDING | `funding_1`, `funding_2` / `funding_3` | `/funding`, `/funding/[id]`, `/funding/apply`, `/funding/[id]/edit`, `/admin/funding`; DB campaigns (Draft) with the existing development demo kept |
| Marketplace | `marketplace_1` / `marketplace_2` | `/marketplace` and listing workflows, development demo |
| Investor Connect | `investors_1` / `investors_2` | `/investors` and project detail, development demo |
| Dashboard and REP/MP | `rep_mp` / `_3` | `/dashboard`, account activity and ledger |
| Evaluator directory | `_2` / `_5` | No directory route. Existing profile link remains. |

The two alternative IDEA explorations are archived references. Home, authentication, account settings and public profiles reuse the same warm surfaces and form controls. The authoring screen applies the three-section Stitch layout while retaining rich editing, draft recovery, cover selection, and history. Exported leaderboard and live feedback rows contain static example identities and counts. The app uses real existing links and data, and a dedicated evaluator directory, live feedback stream, and maker-support relationship are deferred. Export image URLs require Google authentication. Visual QA uses untouched original captures and a separate equal-image comparison with repo fixtures. Verify at 1440px, 1024px, 390px and 360px.

The reusable local comparison command is `node scripts/capture-stitch-comparison.mjs` with `STITCH_QA_BASE_URL` set to a local Proof server and `STITCH_QA_REFERENCE` set to the unzipped export directory. The default output folder is the sibling `stitch-qa` folder. QA covers both layouts and the evaluation dialog. At 1024px the header uses tighter spacing to fit all links. The mobile evaluation shortcut and fixed navigation keep core actions reachable, and the writing surfaces retain their existing space for the image inspector. Build, types, lint and fixture Playwright were verified with the existing API and schema. The three skipped tests require real Supabase accounts or a real Gemini call.

### Stitch Creator Community, remaining surfaces

Home keeps public project search and DB-driven shelves. Dashboard groups actual ideas, reviews and REP/MP in tabs. Append `--remaining` to the visual comparison command for the additional screens. Set `STITCH_QA_DEMO_URL` to a local development server with `NEXT_PUBLIC_PROOF_DEMO=1` and use `STITCH_QA_OUTPUT` for the separate gallery. The mock-only commerce flows retain their existing development flag. The public empty state names the area and links back to IDEA. Funding shows mock reward amounts in won and does not use MP as payment. Marketplace and Investor Connect show only their existing simulated paths. The directory export informs profile treatment. Proof has no evaluator listing API, so a dedicated directory and ranking remain deferred.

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

IDEA free-form writing uses a document canvas with a wrapped formatting toolbar, the same `.rich-document` typography as the published story, and an independent cover image panel. Selecting an image reveals its replacement, movement, alignment, size, alternative text and caption controls. Uploads show preview/progress/retry. Autosave status distinguishes account storage from browser-only fallback. Restoring a previous draft is an explicit action, especially when its base revision differs.

## Accessibility

Use visible keyboard focus, descriptive search labels, pressed states for category and like controls, and an expanded state for the mobile menu. Respect reduced motion.

## Responsive behavior

Stack the home feature and supporting projects on narrow screens. Keep the category rail scrollable and the metric rows readable. Present detail in one column with mobile jump links for rewards and evaluation. Use safe-area padding in fixed controls.

At 390px, the editor toolbar wraps and selected image controls use a bottom inspector. Image percentage widths and alignment remain visible; tables scroll within the document instead of widening the page. The cover panel never removes a body image.

## Interaction states

Use a labelled skeleton while local content initializes. Show existing empty, error, submission, and disabled states. Keep keyboard and dialog behavior. Use 160–200ms color and press transitions, modest thumbnail zoom on hover/focus, short tab/menu entry, and progressive scroll reveal below the opening shelf. Suppress these effects with reduced motion.

## Content voice

Use short Korean text describing the next action. Public discovery displays published DB ideas only. Use actual evaluation counts, show the absence of evaluations without a percentage, and leave unapproved scores and badges out. Show a preparation state when an area has no DB implementation. In the isolated local demo, display `DEMO / 실제 결제 없음` in reward checkout and explain Marketplace and investor boundaries close to their actions.

## Implementation constraints

Use current Next.js components and locally available project photos. Preserve data ownership, revision/review validity rules and Mock payment boundaries. The rich editor adds nullable JSON content and a cover path through an additive migration; legacy clients may omit both fields. Store Storage paths, never temporary signed URLs, in content or drafts. Compare at 1440px and 390px and run existing E2E tests.

### FUNDING application and review (Draft, 2026-12-07)

DB FUNDING reuses Stitch tokens in `src/components/funding.css`: image-led campaign cards, a sticky aside with the mock meter, rewards, `DEMO / 실제 결제 없음` and the order form, and a status banner plus timeline for applications under review. The application form lists that the validation badge is not required. Operator review lives on the campaign detail and `/admin/funding`. Payment choices are labelled virtual methods with no card or account fields. See `docs/FUNDING.md`.

## Open questions

Later phases can review imagery coverage and policy-dependent validation labels once the separate policy implementation is ready.
