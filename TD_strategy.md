# Technical Debt Strategy – Mountain Hut Management (Team 06)

## 1. Strategy summary

We treat technical debt (TD) as an explicit backlog. The strategy follows the course model: identify, estimate principal and interest, prioritize by cost/benefit, repay in a fixed slot every sprint.

- **Identify:** automatic static analysis with SonarCloud (bugs, vulnerabilities, code smells, duplication, cognitive complexity). On top of that, a manual check for design smells (God class, brain method) in the most complex files.
- **Estimate:** principal = SonarCloud remediation time, adjusted by the team where one fix removes several issues. Interest = how much the item hurts users, adds risk or slows us down, and how often that code changes.
- **Prioritize:** pay first what has high interest and low principal. Plan high-principal items as their own stories. Fix low-interest, low-principal items when we touch the file anyway.
- **Repay:** a fixed 3-hour slot each sprint, a task under story #0, estimated at sprint planning.
- **Prevent:** clean as you code. A pull request merges only if the quality gate on new code is green.

**For the retrospective (Quality measures → Technical Debt management):**

- Strategy adopted: SonarCloud-based identification, prioritized by interest vs principal, repaid in a 3 h time-box per sprint (story #0), new debt blocked by the quality gate in the Definition of Done.
- Total hours estimated at sprint planning: **3 h**
- Total hours spent: *(fill in at sprint end from the task board)*

## 2. Where we stand (SonarCloud, 2 Dec 2026)

| Metric | Value | Rating / note |
| --- | --- | --- |
| Lines of code | 34,522 |  |
| Bugs | 4 | Reliability **E**, 21 min to fix |
| Vulnerabilities | 1 | Security **B**, 5 min to fix |
| Security hotspots | 0 | 100% reviewed |
| Code smells | 18 | Maintainability **A** |
| Technical debt (Sonar index) | 216 min (≈ 3.6 h) | debt ratio ≈ 0.0% |
| Duplication | 2.6% (52 blocks) | mostly email templates and tests |
| Cognitive complexity | 2,772 total | concentrated in 5 files |
| Coverage | not reported | lcov is never uploaded to SonarCloud |
| **Quality gate** | **Failed** | new code: reliability E (limit A), security B (limit A) |

**How to read it:** an A in maintainability and 3.6 h of debt look healthy, but the Sonar debt index counts only code-smell fix time. It ignores three things that matter more here:

1. Reliability bugs, which are what fails the quality gate.
2. Complexity packed into a few large files (brain classes).
3. Missing coverage data. We cannot measure partial test coverage, which the course lists as a classic form of TD.

## 3. Identification + Estimate: TD items

All 23 open Sonar issues, plus design and test debt that Sonar does not put in its debt index.

| ID | Item | Category | Evidence | Sonar effort |
| --- | --- | --- | --- | --- |
| TD1 | Promises neither awaited nor caught | Bug (reliability) | S9383, `StaffMenuEditor.jsx:87`, `AvailabilityPage.jsx:117` | 10 min |
| TD2 | `.sort()` without `localeCompare` on photo paths | Bug, critical | S2871, `AvailabilitySlotCard.jsx:18` | 10 min |
| TD3 | JSX comment rendered as text | Bug | S6438, `StaffMenuEditor.jsx:125` | 1 min |
| TD4 | Express reveals its version (`x-powered-by`) | Vulnerability | S5689, `backend/scripts/start-e2e-server.mjs:17` | 5 min |
| TD5 | Regexes with super-linear backtracking (ReDoS risk), 8 places. The trailing-slash regex `/\/+$/` is copy-pasted in 4 backend files; the email regex is duplicated in backend and frontend | Code smell + duplication (shotgun surgery) | S8786: `config.js`, `emailService.js`, `requirePasswordChange.js`, `passwordResetService.js`, `utils/validation.js`, `contactValidation.js`, `menuValidation.js`, `menuContent.js` | 160 min |
| TD6 | Tests with no assertion | Test debt, blocker | S2699, `LoginPage.test.jsx:211`, `AppNavbar.test.jsx:173` | 20 min |
| TD7 | “Function always returns the same value” | Probably a false positive: it returns the Map it fills | S3516, `bookingDao.js:190` | 4 min |
| TD8 | Accessibility: `tabIndex` on non-interactive elements, labels with no text, non-native control, `autoFocus` | Code smell | S6845 ×2, S6853 ×2, S6848, S9379 | 30 min |
| TD9 | `NaN` instead of `Number.NaN` | Code smell | S7773, `editBooking.js:9` | 2 min |
| TD10 | Coverage never imported into SonarCloud | Test / process debt | coverage metric missing | not counted |
| TD11 | Code cleanup - Unused code / irrelevant code | Code smell  | unnecessary unused code `emailService.js` `upload-mailgun-templates.mjs` and similarly populate init files | not counted |
| TD12 | Brain classes, God-class candidates | Identity disharmony | cognitive complexity: `slotService.js` 191 (572 LOC), `SlotManagementPage.jsx` 148, `MyBookingsPage.jsx` 127, `StaffReservationsPage.jsx` 119, `BookingPage.jsx` 113 | not counted |
| TD13 | Duplicated test setup | Test duplication | `ProtectedRoute.test` 59%, `registrationService.test` 31%, `slotService.test` 18% | not counted |

## 4. Prioritization: interest vs principal

As in the course, a good cost/benefit ratio means low principal and high interest. Each item goes into one quadrant:

|  | **Low principal** (under 1 h) | **High principal** (hours to days) |
| --- | --- | --- |
| **High interest** | **Pay now (this sprint):** TD1–TD4 (they fail the quality gate), TD5 (input-facing code, 5 issues share one root cause), TD6 (tests that give false confidence), TD7 (triage), TD10 (we can't manage test debt we can't see) | **Plan as stories:** TD11, splitting the brain classes. Every new booking or slot feature touches these files, so the interest grows each sprint |
| **Low interest** | **Fix when touching the file:** TD8, TD9 | **Monitor:** TD12, TD13. They are stable files that rarely change |

How we judged interest: does it hit users or security, does it block the quality gate, and how often does that code change? Bug fixes and new stories keep touching the booking and slot code, so debt there costs more than debt in the email templates.

## 5. This sprint: 3-hour repayment plan

One task under story #0, “TD repayment”. Sonar estimates come from its remediation time. Our estimate is lower for TD5 because a shared helper removes 5 of its 8 issues in one change.

| # | Task | Items | Sonar est. | Our est. | Done when |
| --- | --- | --- | --- | --- | --- |
| 1 | Fix the 4 bugs and the vulnerability: add `.catch` or `await` to the promises, `localeCompare` sort, `{/* */}` comment, `app.disable('x-powered-by')` | TD1–TD4 | 26 min | 40 min | Reliability A, Security A; existing tests green |
| 2 | Remove backtracking regexes: one `trimTrailingSlashes()` helper in `backend/src/utils` used by the 4 files; one linear `isValidEmail` per side; rewrite `stripTags` and the menu list parser; unit tests for the helpers | TD5 | 160 min | 70 min | 8 S8786 issues closed; new tests pass |
| 3 | Add real assertions to the 2 empty tests | TD6 | 20 min | 15 min | 2 blockers closed |
| 4 | Send coverage to SonarCloud: CI job runs `vitest run --coverage` (backend and frontend), scanner reads the `lcov.info` files, Automatic Analysis turned off | TD10 | – | 45 min | Coverage % visible on the dashboard |
| 5 | Mark S3516 as a false positive in SonarCloud with a comment; re-run the analysis and check the gate | TD7 | 4 min | 10 min | Quality gate passes |
|  | **Total** |  |  | **180 min = 3 h** |  |

**Expected result:** quality gate failed → passed. Reliability E → A. Security B → A. Open issues 23 → 7 (only TD8 and TD9 left). Sonar debt 216 min → about 32 min. Coverage measured for the first time, which gives a baseline for the test-debt goal next sprint.

**Risk:** task 4 needs admin rights on the SonarCloud project (owner LucaRobus99) to turn off Automatic Analysis. If that blocks, the team owner does the switch and we spend the 45 min on TD8 and TD9 instead.

## 6. Backlog for later sprints

| Item | Plan | Estimate | Trigger |
| --- | --- | --- | --- |
| TD11 Unused methods cleanup | Remove the code that is not needed, e.g.  `emailService.js` `upload-mailgun-templates.mjs` and similarly populate init files they should be added in a separate script not part of the app initialization. This is out of scope of the application | 3 h, as its own story | Next sprint, before more slot or booking features |
| TD12 God classes | Split `slotService.js` by responsibility (weekly copy, menu assignment, availability). Move logic out of `SlotManagementPage.jsx` and `MyBookingsPage.jsx` into hooks and subcomponents. Target: no function above cognitive complexity 15 (Sonar S3776). Builds on `docs/refactor-plan-booking-core.md` | 6–8 h, as its own story | Next sprint, before more slot or booking features |
| TD8, TD9 | Fix remaining open issues | 30 min | Planned techinical deb |
| TD13 | Test data builders and shared fixtures for booking and slot tests | 2 h | When those test files next grow |

## 7. Process rules

1. **Definition of Done gets one more item:** the SonarCloud quality gate on new code is green, so no new bugs or vulnerabilities and duplication under 3%.
2. **Fixed budget:** 3 h of TD repayment per sprint as a story #0 task, estimated at planning, hours logged on the board.
3. **Re-rank every sprint:** at planning, take a fresh Sonar snapshot, re-score interest and principal, pick the top items that fit the budget.
4. **Deliberate debt is written down:** when we take a shortcut to hit the demo, we open a ticket labelled `tech-debt` that says why. Prudent, deliberate debt is fine; hidden debt is not.
5. **False positives are documented:** marked in SonarCloud with a reason, never silently ignored.

Why it matters beyond grades: the ACM and IEEE codes of ethics ask engineers to keep quality trade-offs visible to everyone affected. An explicit TD backlog is how we do that.
