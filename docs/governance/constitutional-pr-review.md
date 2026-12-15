# Constitutional proposal and PR review checklist

Companion to [the Harvest Product Constitution](../../CONSTITUTION.md). Use for significant product proposals and implementation PRs once the constitution is ratified (when PR #595 is merged into `main` with the founder's explicit approval). Copy applicable sections into the PR or attach a linked review record. This is not a new runtime feature, automated gate or substitute for existing independent review, security policies, exact-head CI and explicit approvals.

## 1. Proposal and authority

- User / ministry outcome:
- Requirement and approved decision links:
- Current source, relevant services, components and open PRs inspected:
- Scope, non-goals and dependency owner:
- Evidence of need or approved strategic requirement:
- Alternatives, including improving existing functionality or doing nothing:
- Estimated implementation, operation and maintenance costs:
- Conflicts, proposed exception and required decision:
- Implementation authorization (separate from this review):

## 2. Constitutional review

Record **Pass / Revise / Unreviewed / N/A (reason)** with a link to evidence for every criterion. Do not assign an artificial aggregate approval score.

| Criterion | Reviewer question | Articles | Status / evidence |
|---|---|---|---|
| Mission | Meaningful human or ministry outcome? | 1, 5, 14 | |
| Existing functionality | Reuse existing canonical services and shared UI first? | 2–4, 17 | |
| Integration | Connected journey and contextual next action, not another silo? | 2, 5–6 | |
| Simplicity | Immediate working surface, progressive disclosure and understandable flow? | 7–8, 10, 20 | |
| Architecture | One canonical record, typed links, genuine consumers, no unauthorized duplication? | 3–4, 17 | |
| Cross-device | Appropriate phone/desktop, accessibility, theme and interaction consistency? | 9–10 | |
| Performance | Actual relevant measurements and no unacceptable regression? | 11, 18 | |
| Privacy/security | Tenant, permission, purpose, consent, ownership, retention and activation boundaries? | 14–16, 18 | |
| Sustainability | Transparent cost/caps, free personal core, portability and maintainability? | 12–13, 17, 20 | |
| Evidence | Actual need, tested outcome, risks and truthful status? | 5, 18–20 | |

A failed mandatory security, privacy, legal or activation requirement blocks affected work/release. Resolve material conflicts before proceeding with disputed scope. N/A requires concrete explanation; no numerical score overrides hard gates.

## 3. Definition of done — implementation evidence

- [ ] Approved requirements and scope satisfied; conflicts resolved.
- [ ] Shared systems reused; exceptions and real consumer evidence documented.
- [ ] Relevant end-to-end user journey works at approved scope.
- [ ] Phone and desktop behavior, accessibility, touch/keyboard and localization verified where applicable.
- [ ] Light/dark and semantic theme regressions checked where applicable.
- [ ] Loading, empty, error, partial failure, interruption, retry and recovery paths verified.
- [ ] Source and destination permissions, tenant isolation and cross-tenant negative tests verified.
- [ ] Privacy, consent, retention/erasure and safe data handling satisfied.
- [ ] Subscription limits and feature/readiness gates enforced server-side.
- [ ] Relevant performance measurements and regression comparison recorded.
- [ ] Required unit/integration/RLS/E2E and exact-head CI pass.
- [ ] Independent reviewer completed review; unresolved blockers identified.
- [ ] Documentation, acceptance evidence, migration/rollback and operational ownership updated.

For a docs-only or limited-scope PR, mark non-applicable checks with rationale rather than pretending runtime verification. For gated flows, distinguish synthetic adapter evidence from live behavior. UI PRs still need the founder's kit item approval (16 Nov 2026 gate), kit and design-system provenance (`docs/ui-sources.md`, `src/lib/ui-provenance.ts`), shared-component and responsive screenshot evidence; no visual piece is built from scratch (3 Dec 2026 build rule).

## 4. Release and activation record (only when applicable)

| Decision | Owner / approval reference | Status |
|---|---|---|
| Scope or constitutional amendment | Founder | |
| Implementation | Authorized decision-maker | |
| Exact-head review / CI | Independent reviewer | |
| Merge | Explicit required authority | |
| Production migration | Separate approved migration plan | |
| Deployment | Explicit release authorization | |
| Feature/provider activation | Separate applicable privacy, security, legal, billing and founder approval | |

Never assume one approval implies another. No real data collection, sending, invitations, payments, provider effects or production changes from this checklist. A reviewer's sign-off must identify exact head and evidence. Record any affected gate and safe disabled behavior.

## 5. Final review summary

- Exact commit and environment:
- What changed:
- Reused architecture / affected consumers:
- Tests and measurements actually run:
- Remaining limitations, unresolved decisions and risks:
- Rollback / recovery and owner:
- Independent reviewer and date:
- Recommendation (revise / ready for formal review / approved only within documented authority):

## 6. Amendment record

If a governing article must change, state the article/version, reason and evidence, alternatives, consequences for users/data/security/business, dependent documents and migration impact, explicit founder approval and independent review. Preserve dated history. Specific product layouts, prices, providers and release timing may evolve under normal approved decisions when consistent with the constitution; do not amend durable principles to bypass a launch or activation gate.
