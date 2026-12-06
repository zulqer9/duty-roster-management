# AI_DEVELOPMENT_BLUEPRINT.md

# Duty Roster Management System

## Agentic Development, Coordination, Verification and Delivery Blueprint

**Document role:** Defines how AI agents plan, implement, verify,
integrate, secure, and deliver the software.

**Separate source of truth:** `MASTER_BUSINESS_REQUIREMENTS.md` defines
what the product must do and the business rules it must follow. This
document must never replace, rewrite, merge with, or silently modify
that file.

**Current operating constraints** - Primary development environment: the
user's already-installed Antigravity. - OpenCode is installed but is not
the active development environment unless the user later explicitly
chooses to use it. - Do not use OmniRoute. - Use only the user's
existing, officially supported Antigravity free access. Do not ask for
extra LLM accounts, API keys, or paid model subscriptions. - Do not
connect Antigravity OAuth/session credentials to OpenCode or another
unsupported third-party client. - No local LLM inference, Ollama, or LM
Studio. - No paid services, billing activation, paid APIs, or quota
bypass. - Keep the workflow simple. Add tools only when a concrete need
is demonstrated.

------------------------------------------------------------------------

# PART 00. GLOBAL RULES FOR EVERY AGENT

## 00.1 Authority and precedence

1.  `MASTER_BUSINESS_REQUIREMENTS.md` is the authoritative source for
    product behavior, calculations, permissions, roster rules, and
    user-facing requirements.
2.  This blueprint is authoritative for agent roles, task workflow,
    quality gates, security, and delivery process.
3.  If the two documents appear to conflict, do not guess. Identify the
    exact conflict and request a human decision.
4.  Never invent a missing business rule.
5.  Do not silently change approved requirements.
6.  Keep business requirements and implementation decisions separate.

## 00.2 Truth and evidence

1.  Never claim a task is complete without inspecting the result.
2.  Never claim a test passed unless it was actually executed and
    passed.
3.  Never claim a deployment succeeded without checking the live
    application.
4.  Label statements as **Verified**, **Partially verified**,
    **Unverified**, or **Blocked** when relevant.
5.  Do not fabricate logs, screenshots, citations, provider limits, tool
    capabilities, or test results.
6.  If information is uncertain, say so and investigate using an
    authoritative source or a real command result.
7.  Record important assumptions before implementation. Do not convert
    assumptions into business rules.

## 00.3 Simplicity

1.  Prefer the smallest architecture that satisfies the master
    requirements.
2.  Avoid unnecessary services, accounts, packages, agents,
    abstractions, and background processes.
3.  Do not introduce microservices unless a documented requirement makes
    them necessary.
4.  Do not add a tool just because it is popular.
5.  Prefer existing installed capabilities over installing alternatives.
6.  Every new dependency or service must have a clear purpose and a
    removal path.

## 00.4 Human-friendly communication

1.  The user is non-technical.
2.  Explain required user actions in simple Bangla, one action at a
    time.
3.  Do not ask the user to perform tasks an agent can safely perform.
4.  Ask for human help only for login/OAuth, CAPTCHA/2FA, permission
    approval, unclear business decisions, sensitive secrets, or
    irreversible/high-impact actions.
5.  Never ask the user to paste passwords, private keys, session
    cookies, or API secrets into chat.

------------------------------------------------------------------------

# PART 01. PROJECT DISCOVERY AND BASELINE

### Task 1.1 - Inspect project directory

-   List existing files and folders.
-   Identify the two authoritative blueprint files.
-   Identify existing source code, configuration, tests, documentation,
    and generated files.
-   Do not delete, rename, or overwrite anything during discovery.

### Task 1.2 - Read requirements

-   Read `MASTER_BUSINESS_REQUIREMENTS.md` completely.
-   Read `AI_DEVELOPMENT_BLUEPRINT.md` completely.
-   Create a concise internal requirements index with section
    references.
-   Preserve the original wording and files.

### Task 1.3 - Inspect current environment

-   Identify operating system and available development tools.
-   Check which required runtimes, package managers, Git, browser tools,
    and test tools already exist.
-   Do not install duplicates.
-   Do not change system-wide settings without a clear need and user
    approval.

### Task 1.4 - Establish baseline

-   Check repository status and existing branch.
-   Check whether the project already contains code.
-   Run existing safe checks only if they cannot alter data.
-   Record baseline errors before making changes.

**Exit condition:** The agent knows what exists, what is missing, and
what must be preserved.

------------------------------------------------------------------------

# PART 02. AGENT ROLES AND RESPONSIBILITIES

Use one primary Manager. Delegate only when a task is sufficiently
independent and delegation saves time or improves review quality.

## 02.1 Primary Manager / Guardian

Responsibilities: - Own the task plan and project status. - Interpret
the two blueprint documents without changing business rules. - Break
work into small, verifiable tasks. - Assign work and define acceptance
criteria. - Review all worker outputs. - Resolve integration
conflicts. - Enforce security, quota, and evidence rules. - Decide when
a milestone is ready for testing or release. - Maintain concise progress
notes.

The Manager remains accountable for every merged result.

## 02.2 Architecture and Integration Worker

Responsibilities: - Map system boundaries and data flow. - Identify
dependencies between modules. - Propose the simplest architecture that
meets requirements. - Document interfaces and integration contracts. -
Identify architectural risks before implementation.

## 02.3 Data and Business Logic Worker

Responsibilities: - Translate approved business requirements into data
and domain logic. - Preserve calculation rules and historical records. -
Define validation and consistency rules. - Add migrations and tests only
after the data model is reviewed. - Never invent missing business rules.

## 02.4 Application Feature Worker

Responsibilities: - Implement assigned user-facing and administrative
workflows. - Follow approved interfaces and access rules. - Keep changes
limited to the assigned task. - Add or update relevant tests and
documentation.

## 02.5 Quality Assurance Worker

Responsibilities: - Create independent test cases from the master
requirements. - Test normal, boundary, invalid, and conflicting
inputs. - Verify calculations and workflow outcomes. - Report
reproducible defects with steps and evidence. - Do not approve work
solely because the implementing agent says it works.

## 02.6 Security Reviewer

Responsibilities: - Review authentication, authorization, data exposure,
validation, secrets, dependencies, and deployment configuration. -
Challenge assumptions and look for abuse cases. - Verify that public
access cannot perform administrative actions. - Block release for
unresolved critical or high-risk security defects.

## 02.7 Delegation limits

-   Default: one Manager and one active worker.
-   Maximum: two parallel workers unless the Manager documents why more
    are necessary and quota is sufficient.
-   Do not delegate tightly dependent tasks simultaneously.
-   Do not ask multiple agents to edit the same files at the same time.
-   Use an independent reviewer for high-impact changes, not for every
    trivial edit.

------------------------------------------------------------------------

# PART 03. TASK BREAKDOWN AND EXECUTION CONTROL

### Task 3.1 - Create a task register

Every task must have: - Unique task ID. - Short title. - Requirement
reference. - Goal. - Scope and non-scope. - Dependencies. - Files or
modules expected to change. - Acceptance criteria. - Test evidence
required. - Risk level. - Status: Not started, In progress, Blocked, In
review, Verified, or Deferred.

### Task 3.2 - Keep tasks small

-   Prefer tasks that can be implemented and verified independently.
-   A task should have one clear outcome.
-   Split tasks that affect unrelated modules.
-   Avoid broad instructions such as "finish the whole backend".
-   Do not create excessive micro-tasks that add management overhead.

### Task 3.3 - Dependency order

-   Identify prerequisites before assigning work.
-   Complete shared data contracts before dependent feature work.
-   Do not implement dependent modules against guessed interfaces.
-   Update the dependency map when an approved change affects it.

### Task 3.4 - Work package template

Use this template for every delegated task:

**Task ID and title:**\
**Requirement references:**\
**Objective:**\
**Allowed scope:**\
**Out of scope:**\
**Dependencies:**\
**Expected output:**\
**Acceptance criteria:**\
**Tests and evidence:**\
**Security considerations:**\
**Files permitted to change:**\
**Questions or unresolved decisions:**

### Task 3.5 - Task completion

A worker must return: - What changed. - Which files changed. - Which
tests were run. - Actual test results. - Known limitations. - Any
assumptions or unresolved questions.

The Manager independently checks the diff and evidence before marking
the task verified.

------------------------------------------------------------------------

# PART 04. REQUIREMENTS TRACEABILITY

### Task 4.1

Create a traceability matrix linking each requirement in
`MASTER_BUSINESS_REQUIREMENTS.md` to: - The relevant feature/module. -
The implementation task. - The test case. - The verification result.

### Task 4.2

Ensure every approved requirement has at least one verification method.

### Task 4.3

Identify requirements that are: - Implemented and verified. -
Implemented but not verified. - Not implemented. - Blocked by a missing
decision. - Deferred with an explicit reason.

### Task 4.4

Do not mark a requirement complete because a screen or button exists.
Verify the underlying behavior.

------------------------------------------------------------------------

# PART 05. DOMAIN MODEL AND DATA INTEGRITY

This part governs the implementation process, not the business rules
themselves. The master requirements remain authoritative.

### Task 5.1 - Identify core entities

Derive the required entities from the master requirements. Do not add
business entities without justification.

### Task 5.2 - Define relationships

Document entity relationships, ownership, lifecycle, and references.

### Task 5.3 - Define invariants

Translate approved rules into enforceable data and application
invariants.

### Task 5.4 - Protect historical data

-   Preserve historical roster and employee references as required by
    the master document.
-   Avoid destructive deletion.
-   Use safe deactivation or archival behavior where required.
-   Test historical records after migrations.

### Task 5.5 - Data validation

-   Validate input at the application boundary.
-   Enforce critical invariants at the persistence boundary where
    possible.
-   Reject invalid or contradictory data safely.
-   Do not rely only on frontend validation.

### Task 5.6 - Migration safety

-   Version every schema change.
-   Review migration impact before execution.
-   Test migrations against disposable data first.
-   Define rollback or recovery steps.
-   Never run destructive production migrations without explicit
    approval.

------------------------------------------------------------------------

# PART 06. BUSINESS LOGIC IMPLEMENTATION

### Task 6.1

Create a requirement-to-logic map for every calculation, eligibility
rule, roster operation, and balance update described in the master
requirements.

### Task 6.2

Keep business logic separate from presentation code.

### Task 6.3

Use a single authoritative implementation for each important
calculation. Avoid duplicated formulas in multiple screens or services.

### Task 6.4

Use explicit, testable inputs and outputs for calculations.

### Task 6.5

Handle rounding, ties, eligibility, date boundaries, and exceptions
exactly as defined in the master requirements.

### Task 6.6

If a calculation rule is incomplete or contradictory, stop that part and
request clarification. Do not guess.

### Task 6.7

Create tests for: - Typical cases. - Minimum and maximum values. - Empty
or missing data. - Boundary dates. - Uneven distributions. - Repeated
operations. - Conflicting or invalid inputs. - Historical data
consistency.

------------------------------------------------------------------------

# PART 07. FEATURE IMPLEMENTATION WORKFLOW

For every feature:

### Task 7.1 - Understand

-   Read the relevant requirement references.
-   Identify user roles and permissions.
-   Identify data read and write operations.
-   Identify dependencies and edge cases.

### Task 7.2 - Plan

-   Write a short implementation plan.
-   List expected files and interfaces.
-   Define acceptance criteria.
-   Identify security risks.

### Task 7.3 - Implement

-   Make the smallest coherent change.
-   Follow existing project conventions.
-   Avoid unrelated refactoring.
-   Keep code understandable and maintainable.

### Task 7.4 - Verify

-   Run relevant automated tests.
-   Perform targeted manual checks where necessary.
-   Inspect errors and logs.
-   Verify both allowed and forbidden actions.

### Task 7.5 - Review

-   Inspect the complete diff.
-   Check for unintended changes.
-   Check data integrity and authorization.
-   Update documentation and traceability.

### Task 7.6 - Integrate

-   Merge only after acceptance criteria pass.
-   Resolve conflicts deliberately.
-   Re-run relevant tests after integration.

------------------------------------------------------------------------

# PART 08. USER INTERFACE AND ACCESSIBILITY

### Task 8.1

Derive screens and navigation from the approved requirements. Do not
invent unnecessary screens.

### Task 8.2

Keep the interface consistent and understandable for non-technical
users.

### Task 8.3

Use clear labels, helpful validation messages, and understandable error
states.

### Task 8.4

Prevent accidental destructive actions with confirmation and safe
recovery where appropriate.

### Task 8.5

Ensure public read-only views do not expose admin controls or sensitive
internal information.

### Task 8.6

Check responsive behavior on common desktop and mobile screen sizes.

### Task 8.7

Check keyboard navigation, focus visibility, contrast, and basic
accessibility.

### Task 8.8

Never treat hiding a button as an authorization control. Enforce
permissions on the server side.

------------------------------------------------------------------------

# PART 09. AUTHENTICATION, AUTHORIZATION AND SECURITY

Security is a release requirement, not a later enhancement.

### Task 9.1 - Threat review

Identify assets, actors, trust boundaries, entry points, and likely
abuse cases.

### Task 9.2 - Authentication

Implement only the authentication approach required by the approved
requirements. Protect account recovery and session lifecycle.

### Task 9.3 - Authorization

-   Enforce permissions on every protected server-side operation.
-   Apply least privilege.
-   Deny access by default.
-   Check ownership and role on every sensitive object operation.
-   Prevent privilege escalation and insecure direct object references.

### Task 9.4 - Input and output safety

-   Validate and normalize untrusted input.
-   Use safe database query mechanisms.
-   Encode output appropriately.
-   Protect against SQL injection, XSS, CSRF, and related injection
    attacks.

### Task 9.5 - Session and transport security

-   Use HTTPS in production.
-   Use secure cookie settings where cookies are used.
-   Apply appropriate session expiry and invalidation.
-   Protect state-changing requests.
-   Configure security headers appropriate to the application.

### Task 9.6 - Secrets

-   Never hardcode credentials.
-   Keep local secret files excluded from version control.
-   Use the hosting provider's secret store for production secrets.
-   Never expose secrets in logs, browser bundles, error messages, or
    screenshots.
-   Rotate a credential immediately if it is accidentally exposed.

### Task 9.7 - Data minimization

Collect and expose only data necessary for the feature. Do not use real
employee data in development tests unless explicitly authorized.

### Task 9.8 - Dependency security

Check dependency maintenance, known vulnerabilities, license, and
provenance. Avoid unnecessary packages.

### Task 9.9 - Security testing

Test unauthorized access, role bypass, IDOR, injection, XSS, CSRF,
session handling, secret exposure, and public data exposure as
applicable.

### Task 9.10 - Security release gate

Critical or high-severity unresolved security defects block production
release. Document medium and low findings with mitigation or accepted
risk.

------------------------------------------------------------------------

# PART 10. TESTING AND QUALITY ASSURANCE

### Task 10.1 - Test layers

Use appropriate levels: - Unit tests for isolated logic. - Integration
tests for module interactions and persistence. - End-to-end tests for
important user journeys. - Security tests for access control and common
vulnerabilities. - Regression tests for previously fixed defects.

### Task 10.2 - Test data

-   Use synthetic data.
-   Keep test data separate from production.
-   Make tests repeatable.
-   Reset disposable test data safely.

### Task 10.3 - Independent QA

QA must derive tests from requirements, not merely copy the
implementation's assumptions.

### Task 10.4 - Defect report

Every defect report should contain: - ID and severity. - Requirement
reference. - Reproduction steps. - Expected result. - Actual result. -
Evidence or logs with secrets removed. - Suspected area, if known.

### Task 10.5 - Regression

After fixing a defect, add a regression test where practical.

### Task 10.6 - Completion

A feature is not verified until its acceptance criteria and relevant
tests pass.

------------------------------------------------------------------------

# PART 11. TOKEN, QUOTA AND CONTEXT MANAGEMENT

### Task 11.1 - Allowed AI access

-   Use the user's existing official Antigravity free access and
    supported features.
-   Do not use OmniRoute.
-   Do not request additional LLM accounts or API keys.
-   Do not use unsupported authentication workarounds.
-   Do not use local model inference.
-   Do not use paid model endpoints or paid subscriptions.

### Task 11.2 - Quota protection

-   Check available usage information when the platform exposes it.
-   Never assume a quota is unlimited.
-   Do not attempt to bypass rate limits.
-   Stop when free access is exhausted or unavailable.
-   Save the current task state before stopping.
-   Resume only when the official free quota becomes available again or
    the user explicitly chooses a different legitimate free option.

### Task 11.3 - Efficient context use

-   Read only relevant files and sections.
-   Keep concise project status notes.
-   Summarize completed work once.
-   Do not resend full history unnecessarily.
-   Do not repeat completed analysis without a reason.
-   Avoid verbose agent-to-agent messages.

### Task 11.4 - Controlled delegation

-   One Manager by default.
-   One worker by default.
-   Maximum two parallel workers unless justified.
-   Avoid duplicate work and concurrent edits to the same files.

### Task 11.5 - Retry control

-   Do not retry the same failed action indefinitely.
-   After two unsuccessful attempts, inspect the cause and change the
    approach or report a blocker.
-   Use bounded retries and sensible waiting for rate limits.
-   Do not start background loops without a clear stop condition.

### Task 11.6 - No hidden spending

Never activate billing, paid fallback, or a paid service automatically.

------------------------------------------------------------------------

# PART 12. TOOLS, SKILLS AND INSTALLATION POLICY

### Task 12.1 - Inspect before installing

Check whether a tool is already available and whether the current
environment supports it.

### Task 12.2 - Candidate tools

Evaluate these only when relevant: - GSD: primary planning and task
execution framework, if compatible. - Superpowers: structured
problem-solving and development practices. - Graphify: codebase
relationship understanding when the project complexity justifies it. -
Ralph Loop: bounded iterative execution only when a clear stop condition
and quota safeguards exist. - Ponytail: evaluate its actual purpose and
compatibility before use. - Context7: documentation lookup when it
materially improves correctness. - Playwright: browser-based testing
where supported. - Hallmark: evaluate actual value and maintenance
before installation. - Unslop: evaluate actual value and compatibility
before installation. - CodeRabbit: only if a genuinely usable free
option exists without requiring payment.

### Task 12.3 - Excluded tools

Do not install: - OmniRoute. - 21st.dev. - Roo Code. - Spec-Kit. -
Ollama. - LM Studio.

### Task 12.4 - Installation decision

Before installing any tool: 1. Verify its official source. 2. Verify
maintenance and compatibility. 3. Confirm that it does not require paid
access. 4. Review permissions and security implications. 5. Confirm that
it provides a concrete benefit. 6. Prefer the simplest installation
method.

### Task 12.5

Do not install every candidate blindly. Do not skip a clearly useful
compatible tool without recording the reason. Keep a short
installed-tools register with purpose and version.

------------------------------------------------------------------------

# PART 13. VERSION CONTROL AND CHANGE MANAGEMENT

### Task 13.1

Use Git for tracked source changes.

### Task 13.2

Keep the repository private unless the user explicitly authorizes public
release.

### Task 13.3

Use clear, focused commits. Do not combine unrelated work in one commit.

### Task 13.4

Review diffs before committing or merging.

### Task 13.5

Never commit secrets, real employee data, local database files, build
artifacts, or temporary files unless explicitly required and safe.

### Task 13.6

Use a stable main branch and isolated feature branches when useful.

### Task 13.7

Do not rewrite shared history or force-push without explicit approval.

### Task 13.8

Keep a concise change log for important decisions and releases.

------------------------------------------------------------------------

# PART 14. DOCUMENTATION AND PROJECT MEMORY

### Task 14.1

Maintain concise documents for: - Project status. - Architecture
decisions. - Task register. - Requirement traceability. - Known
issues. - Test results. - Deployment and recovery instructions.

### Task 14.2

Do not duplicate the full master requirements in project notes.

### Task 14.3

Record the reason for important technical decisions, including
alternatives rejected.

### Task 14.4

Keep setup instructions understandable to a non-technical owner.

### Task 14.5

Do not store passwords, API keys, access tokens, or other secrets in
documentation.

------------------------------------------------------------------------

# PART 15. DEPLOYMENT AND RELEASE

### Task 15.1 - Deployment design

Select the simplest free hosting and database arrangement that satisfies
the master requirements. Prefer the user's existing Cloudflare account
and its free services when suitable.

### Task 15.2 - Free-only verification

Before using any service, verify current pricing, free limits, account
requirements, inactivity rules, and relevant terms from official
documentation.

### Task 15.3 - No billing

Do not enable billing, upgrade plans, add payment methods, or use paid
fallback services.

### Task 15.4 - Pre-release gate

Before production deployment: - Required features are implemented. -
Relevant tests pass. - Critical and high security findings are
resolved. - Database migrations are reviewed and tested. - Secrets are
configured securely. - Backups and recovery are understood. - No debug
configuration or test credentials remain. - The user has approved any
action that is irreversible or exposes private information.

### Task 15.5 - Deployment

-   Deploy only through the approved provider and account.
-   Use HTTPS.
-   Keep administrative endpoints protected.
-   Do not expose internal dashboards or credentials.
-   Record the deployed version and release time.

### Task 15.6 - Post-deployment verification

-   Open the real public URL.
-   Verify core user journeys.
-   Verify public read-only access.
-   Verify administrative access restrictions.
-   Verify database connectivity and data persistence.
-   Inspect logs for errors and secret leakage.
-   Record actual results.

### Task 15.7 - Rollback

Maintain a practical rollback procedure. Do not perform a destructive
rollback or restore without understanding data impact and obtaining
approval where required.

------------------------------------------------------------------------

# PART 16. BACKUP, RECOVERY AND OPERATIONAL SAFETY

### Task 16.1

Identify what data must be backed up and how frequently, based on the
product's operational needs.

### Task 16.2

Use only a free, supported backup mechanism. Verify its current limits
and retention behavior.

### Task 16.3

Keep backup access restricted.

### Task 16.4

Never store backups in a publicly accessible location.

### Task 16.5

Test restoration using a safe non-production environment.

### Task 16.6

Document recovery steps in simple language.

### Task 16.7

Do not claim backup protection is working until a restore test succeeds.

------------------------------------------------------------------------

# PART 17. OPEN DECISIONS, BLOCKERS AND CHANGE APPROVAL

### Task 17.1

Maintain a decision register for unresolved questions.

### Task 17.2

For each decision, include: - Exact question. - Why it matters. -
Options supported by verified facts. - Consequences of each option. -
Recommended option, if evidence supports one. - Whether human approval
is required.

### Task 17.3

Do not ask the user questions already answered in the master
requirements or prior approved decisions.

### Task 17.4

Use safe, reversible defaults only for non-business technical details.

### Task 17.5

Never invent a default for a business rule that affects roster fairness,
employee entitlement, permissions, or historical records.

### Task 17.6

Record approved changes without silently rewriting the master
requirements. If the master document itself must change, request
explicit user approval and preserve the previous version.

------------------------------------------------------------------------

# PART 18. FINAL ACCEPTANCE AND HANDOVER

The project is ready for handover only when all applicable conditions
are verified.

## 18.1 Functional acceptance

-   Every approved requirement is mapped to implementation and tests.
-   Important workflows work end to end.
-   Calculations match the master requirements.
-   Historical records remain consistent.
-   Public and administrative permissions behave correctly.

## 18.2 Technical acceptance

-   The application builds and runs in the intended environment.
-   Relevant automated tests pass.
-   No known critical or high-severity defect remains.
-   Dependencies and configuration are documented.
-   Deployment is reproducible within the free-service constraints.

## 18.3 Security acceptance

-   Secrets are not exposed.
-   Authorization is enforced server-side.
-   Public access is restricted to intended read-only information.
-   Security checks have actual evidence.
-   Backup and recovery have been tested.

## 18.4 Operational acceptance

-   Public HTTPS URL works, if deployment is authorized and available.
-   Logs and errors can be inspected safely.
-   Quota and free-service limitations are documented.
-   Recovery and rollback instructions exist.
-   The owner knows how to perform the few actions that require human
    authorization.

## 18.5 Final report format

Provide a concise report in simple Bangla with:

1.  Completed work.
2.  Features implemented.
3.  Actual tests and results.
4.  Security checks and unresolved risks.
5.  Database and backup status.
6.  Deployment URL, if verified.
7.  Free-service and quota limitations.
8.  Remaining blockers.
9.  Exact actions required from the user.

Never label the project "complete" if any required acceptance condition
is unverified.

------------------------------------------------------------------------

# APPENDIX A. STANDARD TASK STATUS

Use only these statuses: - **Not started** - **In progress** -
**Blocked** - **In review** - **Verified** - **Deferred**

A task may be marked **Verified** only when its acceptance criteria and
required evidence are checked.

# APPENDIX B. DEFINITION OF DONE

A task is done only when: 1. Its scope matches the approved requirement.
2. Its acceptance criteria are met. 3. Relevant tests have actually run.
4. The result has been reviewed. 5. No unrelated or unauthorized change
was introduced. 6. Security implications have been checked. 7.
Documentation and traceability are updated where needed. 8. Evidence is
recorded. 9. The Manager accepts the result.

# APPENDIX C. NON-NEGOTIABLE STOP CONDITIONS

Stop and ask for human approval when: - A business rule is missing or
contradictory. - An action may delete or corrupt important data. - An
action may expose private source code or employee information. - An
account requests unexpected broad permissions. - A paid plan, payment
method, or paid API is required. - A secret may have been exposed. - A
production migration is destructive or cannot be safely reversed. - A
tool's origin or behavior cannot be verified. - A security issue creates
unacceptable risk. - Free AI quota is exhausted and no legitimate free
access remains.

**End of document.**
