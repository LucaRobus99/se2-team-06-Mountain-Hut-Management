# RETROSPECTIVE – TEAM 6 (Sprint 3)

---

# 1. PROCESS MEASURES

## 1.1 Macro Statistics

| Metric | Committed / Planned | Completed / Actual |
|:---|:---:|:---:|
| Number of Stories | 3 | 3 |
| Total Story Points | 26 | 26 |
| Total Team Hours | 64h 00m | 63h 20m |


## 1.2 Detailed Statistics

| Story | # Tasks | Points | Estimated Hours | Actual Hours |
|:---|---:|---:|---:|---:|
| #0 – Technical Tasks | 9 | – | 28h 00m | 27h 30m |
| MH-09: Repeat a weekly schedule | 9 | 5 | 8h 30m | 8h 25m |
| MH-10: Define menus | 11 | 8 | 10h 30m | 10h 40m |
| MH-20: Register a hike | 13 | 13 | 17h 00m | 16h 45m |
| **TOTAL** | **42** | **26** | **64h 00m** | **63h 20m** |

*Note: Story #0 includes technical tasks not directly associated with any user story (YouTrack "No parent": Sprint Planning, Daily Scrum, YouTrack update, general organization and requirement clarification, Code review, Demo and retrospective preparation, Sprint 2 stakeholder feedback, SonarCloud analysis and technical debt remediation, UI consistency and test suite improvements). Story points are therefore not applicable.*

## 1.3 Hours per Task per Person

### 1.3.1 Actual Hours per Task per Person

| Team Member | # Tasks | Average (hours/task) | Standard Deviation | Total Spent |
|:---|---:|---:|---:|---:|
| Federico Morello | 14 | 1h 06m | 0h 35m | 15h 25m |
| Gaia Martignone | 15 | 1h 05m | 0h 28m | 16h 10m |
| Jenisse Vereau | 14 | 1h 07m | 0h 51m | 15h 40m |
| Luca Robustelli | 13 | 1h 14m | 0h 29m | 16h 05m |

### 1.3.2 Estimated Hours per Task per Person

| Team Member | # Tasks | Average (hours/task) | Standard Deviation | Total Estimated |
|:---|---:|---:|---:|---:|
| Federico Morello | 15 | 1h 04m | 0h 34m | 16h 00m |
| Gaia Martignone | 16 | 1h 00m | 0h 28m | 16h 00m |
| Jenisse Vereau | 14 | 1h 09m | 0h 52m | 16h 00m |
| Luca Robustelli | 13 | 1h 14m | 0h 28m | 16h 00m |

*Note: For shared tasks (e.g. Sprint Planning, Daily Scrum, YouTrack update), estimated hours were allocated according to the original Sprint Planning, including unequal shares where applicable. Actual hours are the time each member logged on the task. Standard deviation is the population standard deviation.*

## 1.4 Task Estimation Error Measures

| Metric | Value |
|:---|:---:|
| Total Hours Estimated | 64h 00m |
| Total Hours Spent | 63h 20m |
| **Estimation Error Ratio (Estimated / Spent)** | **+0.0105 (+1.05%)** |
| Total Task Estimation Error Ratio (Spent / Estimated) | −0.0104 (−1.04%) |
| Absolute Relative Task Estimation Error | 0.0552 (5.52%) |

### 1.4.1 Estimation Error Ratio — Estimated / Spent

This measures the difference between estimated and actual total time **relative to the time actually spent**. A positive value means that the team spent less time than estimated; this is the convention used to compare the three sprints in Section 1.4.4 and to assess estimation accuracy in Section 3.3.

$$
\frac{Total\ Hours\ Estimated}{Total\ Hours\ Spent}-1
=\frac{\sum_i estimation_{task_i}}{\sum_i spent_{task_i}}-1
=\frac{3840}{3800}-1\approx +0.0105=+1.05\%
$$

### 1.4.2 Total Task Estimation Error Ratio — Spent / Estimated

This measures the difference between actual and estimated total time **relative to the originally estimated time**. A negative value indicates that the team spent slightly less time than planned.

$$
\frac{Total\ Hours\ Spent}{Total\ Hours\ Estimated}-1
=\frac{\sum_i spent_{task_i}}{\sum_i estimation_{task_i}}-1
=\frac{3800}{3840}-1\approx -0.0104=-1.04\%
$$

### 1.4.3 Absolute Relative Task Estimation Error

This averages the **absolute relative error of each individual task**, using its own estimate as the reference. Unlike the two total-time ratios above, overestimations and underestimations cannot cancel each other out.

$$
\frac{1}{n}\sum_{i=1}^{n}\left|\frac{spent_{task_i}}{estimation_{task_i}}-1\right|
=\frac{1}{42}\sum_{i=1}^{42}\left|\frac{spent_{task_i}}{estimation_{task_i}}-1\right|
\approx 0.0552=5.52\%
$$

### 1.4.4 Comparison with previous sprints

| Metric | Sprint 1 | Sprint 2 | Sprint 3 |
|:---|---:|---:|---:|
| Stories completed | 4 | 4 | 3 |
| Story Points completed | 31 | 19 | 26 |
| Total Hours Estimated | 64h 00m | 64h 00m | 64h 00m |
| Total Hours Spent | 66h 15m | 63h 55m | 63h 20m |
| Estimation Error Ratio (Estimated / Spent) | −3.40% | +0.13% | +1.05% |
| Absolute Relative Task Estimation Error | – | 6.54% | 5.52% |

Compared with Sprint 2, the overall estimation error increased slightly, while the mean absolute relative error decreased from 6.54% to 5.52%. Individual task estimates were therefore closer to actual effort on average. The team spent 40 minutes less than the planned capacity.


---

# 2. QUALITY MEASURES

## 2.1 Unit Testing

| Metric | Value |
|:---|---:|
| Total Hours Estimated | 4h 30m |
| Total Hours Spent | 4h 40m |
| Automated Unit Test Cases | 995 |
| Code Coverage (all tests) – backend | 95.34% |
| Code Coverage (all tests) – frontend | 93.95% |

*Note: The 995 unit tests include 819 backend and 176 frontend tests. Coverage figures are statement coverage (Vitest, v8). Backend: lines 95.94%, branches 93.69%, functions 92.23%. Frontend: lines 97.30%, branches 89.16%, functions 93.84%. Backend statement coverage increased from 93.4% in Sprint 2 to 95.34%.*

## 2.2 Integration Testing

| Metric | Value |
|:---|---:|
| Total Hours Estimated | 4h 30m |
| Total Hours Spent | 4h 15m |
| Automated Integration Test Cases | 223 |

## 2.3 End-to-End (E2E) Testing

| Metric | Value |
|:---|---:|
| Total Hours Estimated | 1h 30m |
| Total Hours Spent | 1h 30m |
| Automated E2E Test Cases (Cypress) | 17 |

**Overall automated test results**

| Test Suite | Passed | Failed |
|:---|---:|---:|
| Backend (Vitest) | 1,045 | 0 |
| Frontend (Vitest) | 578 | 0 |
| End-to-End (Cypress) | 17 | 0 |
| **TOTAL** | **1,640** | **0** |

*Note: the backend suite includes 819 unit tests, 223 integration tests and 3 smoke tests, for a total of 1,045 tests. The frontend suite includes 176 unit tests and 402 component tests, for a total of 578 tests. Together with the 17 E2E tests, this results in 1,640 automated tests, all passing. All results are from the final verification on main*

## 2.4 Code Review

| Metric | Value |
|:---|:---:|
| Total Hours Estimated | 3h 00m |
| Total Hours Spent | 3h 00m |


## 2.5 Technical Debt Management

| Metric | Value |
|:---|---:|
| Total Hours Estimated at Sprint Planning | 3h 00m |
| Total Hours Spent | 2h 40m |

**Strategy adopted:**

- **Dedicated task every sprint:** as decided in the Sprint 2 retrospective, a technical debt task (MHM-135, SonarCloud Analysis and Technical Debt Remediation) was planned at Sprint Planning with its own time budget.
- **Measure with SonarCloud, fix by severity:** the code was analysed with SonarCloud and the High and Medium severity issues were fixed first (reliability bugs such as unsafe regular expressions, a function that always returned the same value, frontend tests without real assertions, and sensitive data written to logs). Low-severity issues stay in the backlog for later sprints.
- **Separate branch and PRs:** fixes were made on a `fix/technical-debt` branch and merged through reviewed PRs (#49, #51, #56), so they do not mix with feature work.
- **Clean up while working on stories:** dead code and design problems found during the sprint were refactored in small dedicated PRs (MH-09 dead copy-week helpers, MH-10 menu naming rule, MH-20 hike templates moved to the database).
- **Written down:** a first draft of a technical debt management document was started to keep the process consistent between sprints.

*Note: The UI consistency and test suite improvements task (MHM-136: 2h estimated / 2h spent) also improved maintainability, but it is not counted above because it was planned as a UI task, not as technical debt.*

---

# 3. GENERAL ASSESSMENT
## 3.1 What caused your errors in estimation (if any)?

Overall, our estimations remained accurate, building on the experience gained in the previous sprints. We managed to complete the committed User Stories within the expected timeframe.

Any minor deviations were mainly related to unexpected technical details and the additional effort required to integrate and verify certain changes. However, our improved understanding of the codebase and development process helped us make more reliable estimations.

## 3.2 What lessons did you learn (both positive and negative) in this sprint?

**Positive:**

- Daily Scrum meetings became more regular, improving communication and helping the team stay aligned on progress and priorities.
- We maintained a consistent working pace and managed to complete the committed User Stories within the planned estimates.
- The experience gained in previous sprints allowed us to work more independently and coordinate more efficiently.

**Negative:**

- Some technical improvement goals, particularly the CI pipeline and automated Docker deployment, were not completed.
- We realized that technical infrastructure improvements require dedicated time and should not be underestimated when planning the sprint.
- Even though our development process has improved, there is still room to make our workflow more automated and efficient.

## 3.3 Which improvement goals set in the previous retrospective were you able to achieve?

- **More regular Daily Scrums:** we managed to organize them more consistently, improving team communication and coordination.
- **Avoid overcommitting:** we maintained a realistic workload and successfully completed the committed User Stories.
- **Estimation accuracy:** we continued to benefit from the improvements made in previous sprints, keeping our estimates reliable. As shown in Section 1.4.4, the absolute relative task estimation error decreased from 6.54% to 5.52%, although the overall estimation error increased slightly from +0.13% to +1.05%.
- **Team coordination:** communication and collaboration remained effective, allowing us to maintain a consistent development pace.

## 3.4 Which ones were you not able to achieve? Why?

- **Streamline deployment:** we were not able to implement the CI pipeline with GitHub Actions and automate Docker image deployment. Other development priorities required attention, and the task proved more demanding than expected.
- **Further improve automation:** although our development workflow is becoming more structured, some processes still require manual intervention.

## 3.5 Improvement goals for the next sprint and how to achieve them (technical tasks, team coordination, etc.)

| **Goal** | **How to achieve it** |
|---|---|
| **Complete the CI/CD pipeline** | Prioritize the GitHub Actions setup, automate Docker image builds and ensure that automated tests pass before deployment. |
| **Maintain effective team coordination** | Continue holding regular Daily Scrums, communicate blockers early and keep track of progress throughout the sprint. |

## 3.6 One thing you are proud of as a Team!

We are proud of the consistency and maturity we have developed as a team throughout the three sprints. We have significantly improved our communication, coordination and estimation accuracy compared to the beginning of the project. In this sprint, we managed to maintain a steady working pace, complete all committed User Stories and collaborate effectively, demonstrating that the improvements introduced in previous retrospectives are having a positive impact.
