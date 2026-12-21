# RETROSPECTIVE – TEAM 6 (Sprint 4)

---

# 1. PROCESS MEASURES

## 1.1 Macro Statistics

| Metric | Committed / Planned | Completed / Actual |
|:---|:---:|:---:|
| Number of Stories | 4 | 4 |
| Total Story Points | 18 | 18 |
| Total Team Hours | 64h 00m | 62h 55m |


## 1.2 Detailed Statistics

| Story | # Tasks | Points | Estimated Hours | Actual Hours |
|:---|---:|---:|---:|---:|
| #0 – Technical Tasks | 10 | – | 28h 00m | 28h 35m |
| MH-11: View meal details | 7 | 5 | 6h 00m | 5h 55m |
| MH-21: View active hikes | 10 | 5 | 13h 30m | 13h 10m |
| MH-22: Confirm safe arrival | 9 | 3 | 8h 00m | 7h 15m |
| MH-12: Monitor occupancy | 8 | 5 | 8h 30m | 8h 00m |
| **TOTAL** | **44** | **18** | **64h 00m** | **62h 55m** |

*Note: Story #0 includes technical tasks not directly associated with any user story (YouTrack "No parent": Sprint Planning, Daily Scrum, YouTrack update, Code review, Demo and retrospective preparation, Sprint 3 stakeholder feedback, automated DockerHub image publishing, SonarCloud technical debt remediation, shared UI consistency and accessibility, and Requirement Clarification). Story points are therefore not applicable.*


## 1.3 Hours per Task per Person

### 1.3.1 Actual Hours per Task per Person

| Team Member | # Tasks | Average (hours/task) | Standard Deviation | Total Spent |
|:---|:---:|---:|---:|---:|
| Federico Morello | 16 | 0h 59m | 0h 25m | 15h 45m |
| Gaia Martignone | 14 | 1h 09m | 0h 29m | 16h 10m |
| Jenisse Vereau | 14 | 1h 09m | 0h 43m | 16h 00m |
| Luca Robustelli | 14 | 1h 04m | 0h 35m | 15h 00m |

### 1.3.2 Estimated Hours per Task per Person

| Team Member | # Tasks | Average (hours/task) | Standard Deviation | Total Estimated |
|:---|:---:|---:|---:|---:|
| Federico Morello | 16 | 1h 00m | 0h 26m | 16h 00m |
| Gaia Martignone | 14 | 1h 09m | 0h 29m | 16h 00m |
| Jenisse Vereau | 14 | 1h 06m | 0h 43m | 15h 30m |
| Luca Robustelli | 13 | 1h 16m | 0h 36m | 16h 30m |

*Note: For shared tasks (Sprint Planning, Daily Scrum, YouTrack update, Demo and retrospective preparation, Sprint 3 stakeholder feedback, and shared UI consistency and accessibility), estimated hours were allocated according to the original Sprint Planning, including unequal shares where applicable. Actual hours are the time each member logged on the task. Standard deviation is the population standard deviation.*

## 1.4 Task Estimation Error Measures

| Metric | Value |
|:---|:---:|
| Total Hours Estimated | 64h 00m |
| Total Hours Spent | 62h 55m |
| **Estimation Error Ratio (Estimated / Spent)** | **+0.0172 (+1.72%)** |
| Total Task Estimation Error Ratio (Spent / Estimated) | −0.0169 (−1.69%) |
| Absolute Relative Task Estimation Error | 0.0686 (6.86%) |

### 1.4.1 Estimation Error Ratio — Estimated / Spent

This measures the difference between estimated and actual total time **relative to the time actually spent**. A positive value means that the team spent less time than estimated; this is the convention used to compare the four sprints in Section 1.4.4 and to assess estimation accuracy in Section 3.1.

$$
\frac{Total\ Hours\ Estimated}{Total\ Hours\ Spent}-1
=\frac{\sum_i estimation_{task_i}}{\sum_i spent_{task_i}}-1
=\frac{3840}{3775}-1\approx +0.0172=+1.72\%
$$

### 1.4.2 Total Task Estimation Error Ratio — Spent / Estimated

This measures the difference between actual and estimated total time **relative to the originally estimated time**. A negative value indicates that the team spent slightly less time than planned.

$$
\frac{Total\ Hours\ Spent}{Total\ Hours\ Estimated}-1
=\frac{\sum_i spent_{task_i}}{\sum_i estimation_{task_i}}-1
=\frac{3775}{3840}-1\approx -0.0169=-1.69\%
$$

### 1.4.3 Absolute Relative Task Estimation Error

This averages the **absolute relative error of each individual task**, using its own estimate as the reference. Unlike the two total-time ratios above, overestimations and underestimations cannot cancel each other out.

$$
\frac{1}{n}\sum_{i=1}^{n}\left|\frac{spent_{task_i}}{estimation_{task_i}}-1\right|
=\frac{1}{44}\sum_{i=1}^{44}\left|\frac{spent_{task_i}}{estimation_{task_i}}-1\right|
\approx 0.0686=6.86\%
$$

### 1.4.4 Comparison with previous sprints

| Metric | Sprint 1 | Sprint 2 | Sprint 3 | Sprint 4 |
|:---|---:|---:|---:|---:|
| Stories completed | 4 | 4 | 3 | 4 |
| Story Points completed | 31 | 19 | 26 | 18 |
| Total Hours Estimated | 64h 00m | 64h 00m | 64h 00m | 64h 00m |
| Total Hours Spent | 66h 15m | 63h 55m | 63h 20m | 62h 55m |
| Estimation Error Ratio (Estimated / Spent) | −3.40% | +0.13% | +1.05% | +1.72% |
| Absolute Relative Task Estimation Error | – | 6.54% | 5.52% | 6.86% |

Compared with Sprint 3, the overall estimation error increased from +1.05% to +1.72%, while the mean absolute relative error increased from 5.52% to 6.86%. Nevertheless, 31 of the 44 tasks took exactly the estimated time, and all four committed User Stories were completed. The team spent 1h 05m less than the planned capacity.


---
# 2. QUALITY MEASURES

## 2.1 Unit Testing

| Metric | Value |
|:---|---:|
| Total Hours Estimated | 4h 30m |
| Total Hours Spent | 4h 15m |
| Automated Unit Test Cases | 1,080 |
| Code Coverage (all tests) – backend | 96.01% |
| Code Coverage (all tests) – frontend | 94.83% |

*Note: The 1,080 unit tests include 875 backend and 205 frontend tests. Coverage figures are statement coverage (Vitest, v8). Backend: lines 96.37%, branches 95.04%, functions 92.44%. Frontend: lines 98.12%, branches 90.33%, functions 95.39%. Compared with Sprint 3, statement coverage increased from 95.34% to 96.01% on the backend and from 93.95% to 94.83% on the frontend. The application has 85 more unit tests than in Sprint 3.*

## 2.2 Integration Testing

| Metric | Value |
|:---|---:|
| Total Hours Estimated | 5h 00m |
| Total Hours Spent | 4h 45m |
| Automated Integration Test Cases | 262 |

## 2.3 End-to-End (E2E) Testing

| Metric | Value |
|:---|---:|
| Total Hours Estimated | 2h 00m |
| Total Hours Spent | 2h 00m |
| Automated E2E Test Cases (Cypress) | 21 |

**Overall automated test results**

| Test Suite | Passed | Failed |
|:---|---:|---:|
| Backend (Vitest) | 1,140 | 0 |
| Frontend (Vitest) | 681 | 0 |
| End-to-End (Cypress) | 21 | 0 |
| **TOTAL** | **1,842** | **0** |

*Note: the backend suite includes 875 unit tests, 262 integration tests and 3 smoke tests, for a total of 1,140 tests. The frontend suite includes 205 unit tests and 476 component tests, for a total of 681 tests. Together with the 21 E2E tests, this results in 1,842 automated tests, all passing. Test counts and coverage refer to the entire application; estimated and spent hours refer to Sprint 4 only. Results are from the final verification on main (commit `2863d43`). Coverage is measured by Vitest and does not include Cypress.*

## 2.4 Code Review

| Metric | Value |
|:---|---:|
| Total Hours Estimated | 3h 00m |
| Total Hours Spent | 3h 00m |


## 2.5 Technical Debt Management

| Metric | Value |
|:---|---:|
| Total Hours Estimated at Sprint Planning | 1h 30m |
| Total Hours Spent | 1h 30m |

**Strategy adopted:**

- **Identify:** SonarCloud analysis, a manual check for design smells in the most complex files and, new in this sprint, non-blocking code review findings still open at merge. Each item gets an ID in the technical debt backlog.
- **Estimate and prioritize:** we compare principal (time to fix) with interest (harm to users, risk, and how often the code changes). High-interest, low-principal items are addressed first; large items are planned separately, and the rest can be fixed when we touch the file.
- **Repay:** every sprint we reserve between 1h 30m and 3h for technical debt, as a task under story #0. In this sprint, MHM-177 (Track and remediate technical debt from SonarCloud) was allocated 1h 30m.
- **Prevent:** the SonarCloud quality gate on new code should be green before a pull request is merged (Definition of Done). We identified the need to wait for the analysis to complete before merging.

**Results (SonarCloud, 20 December 2026, commit `2863d43`):**

| Metric | 2 December | 20 December |
|:---|---:|---:|
| Quality gate | Failed | **Passed** |
| Bugs | 4 | **0** |
| Vulnerabilities | 1 | **0** |
| Code smells | 18 | **9** |
| Technical debt (Sonar index) | 216 min | **45 min** |
| Duplication | 2.6% | **2.0%** |
| Lines of code | 34,522 | 50,046 |
| Cognitive complexity | 2,772 | 3,523 |

*Note: the 2 December values were taken during Sprint 3, so part of the improvement comes from fixes made in that sprint. The SonarCloud technical debt index is the estimated time needed to fix issues, not the actual time spent by the team.*

**Repaid in this sprint:**

- The last seven SonarCloud issues from the first analysis (accessibility and `NaN` usage, PRs #61 and #62).
- Three newer issues of the same kinds and the duplicated test setup (PR #62).
- Floating promises in the staff hikes page (PR #66).

**Still open:**

- 13 non-blocking code review findings (TD14–TD26).
- Nine accessibility code smells introduced in this sprint in the occupancy overview (TD27).
- Large, complex files (TD12): `SlotManagementPage.jsx` grew from 148 to 208 in cognitive complexity and needs its own refactoring task.
- Coverage is not yet imported into SonarCloud (TD10), and unused code still needs to be reviewed (TD11).

The next proposed repayment slot is 3h, prioritizing TD14–TD18, TD20, TD27 and TD10.
Full backlog and plan: [TD_strategy.md](../TD_strategy.md)


---

# 3. GENERAL ASSESSMENT

## 3.1 What caused your errors in estimation (if any)?
Overall, our estimates were good: we spent 62h 55m out of the 64h planned (+1.72%, compared with +1.05% in Sprint 3). The average absolute task estimation error increased from 5.52% to 6.86%. Still, 31 of the 44 tasks took exactly the estimated time. The main reasons for the differences were:

- **UI consistency and accessibility (MHM-178):** we spent 1h 40m instead of 1h because we had to make changes and check accessibility on several pages.
- **Hike status projection (MHM-188):** we spent 1h 30m instead of 1h because of merge conflicts.
- **Demo and retrospective preparation (MHM-174):** we spent 2h 45m instead of 2h 30m because we needed more time to prepare and check the sprint results.
- Some backend and testing tasks took less time than expected, helping us stay within the planned hours.

## 3.2 What lessons did you learn (both positive and negative) in this sprint?

**Positive:**

- Dividing User Stories into smaller backend, frontend and testing tasks helped us estimate our work better.
- We held regular Daily Scrums and improved our coordination in recording meeting hours, avoiding forgotten or late time entries.
- Code review findings that did not block a merge were written down in the technical debt backlog, so they are not lost.

**Negative:**

- Working on related hike tasks at the same time caused merge conflicts. We learned that we should discuss shared code changes first and merge more often.
- SonarCloud takes some time to show the results. Sometimes we merged too early and found issues only later (PR #65, fixed in PR #66). We learned to wait for the results and check them before merging.

## 3.3 Which improvement goals set in the previous retrospective were you able to achieve?

- **Complete the CI/CD pipeline (partially achieved):** GitHub Actions now automatically builds and publishes the backend and frontend Docker images to Docker Hub when we push application changes to main.
- **Maintain effective team coordination:** we held four Daily Scrums (10, 11, 16 and 18 December) with the whole team, logged our hours more regularly and completed all four planned User Stories.

## 3.4 Which ones were you not able to achieve? Why?

- **Automated tests before deployment:** the pipeline publishes the images without running the test suites first, so tests are still run manually. We planned 2h and spent 1h 50m learning GitHub Actions and automating image publishing. Running the tests in the pipeline was not included.

## 3.5 Improvement goals for the next sprint and how to achieve them (technical tasks, team coordination, etc.)

- **Run tests in the CI pipeline:** run backend and frontend tests before publishing Docker images and send the coverage results to SonarCloud.
- **Check SonarCloud before merging:** wait for the analysis to finish, check the quality gate and fix new issues before merging.

## 3.6 One thing you are proud of as a Team!

We are proud of completing all the committed stories in every sprint while the quality of the code kept improving. We finish Sprint 4 with the SonarCloud quality gate passed, no open bugs or vulnerabilities, 1,080 automated unit tests and about 95% statement coverage.
