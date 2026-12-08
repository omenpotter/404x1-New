# Milestone report template (sections A to P)

Copy this file into the milestone report and fill every section. Delete no headings: an empty section must say why it is empty.

## A. Executive summary
What the owner asked for, what was achieved, what was not, and the one-line verdict.

## B. Project baseline
Repository, branch, baseline commit, Builder commit, published commit, environment, plan. Exact hashes.

## C. Recovery checkpoint
The actual reference that can restore this state (tag, SHA, checkpoint ID, archive). If none exists, say so: never imply a backup exists because a procedure is documented.

## D. Agent utilisation
Which specialists actually ran, on which executor, with which model where verifiable, what each produced, whether the independent reviewer was genuinely separate from the implementer, and any limitation that prevented real multi-agent execution. State plainly when roles were executed sequentially by one agent.

## E. Implementation
Completed features and corrections, each with its evidence class. No feature is "done" without a passing check or a stated reason it could not be checked.

## F. Files changed
Paths grouped by purpose (code, tests, evidence, docs, configuration). Note anything deliberately untouched.

## G. Testing
Exact commands, exact results, failures verbatim, and what was not executed or is blocked. Distinguish unit, integration, browser, concurrency, performance, failure-recovery, type check, lint, build.

## H. Security
Confirmed findings, corrections applied, residual risk, and anything requiring platform qualification.

## I. Performance
Measured numbers with the method used, and separately labelled estimates with their assumptions.

## J. Operating costs
New or changed costs, estimated usage, integration credits, and optimisation options. No purchases without approval.

## K. Independent review
Findings raised, which were real, which were rejected and why, and the corrections that followed.

## L. Remaining limitations
Technical blockers, external dependencies, platform uncertainties, and what cannot be verified from this environment.

## M. Owner decisions
Every action that needs explicit approval, written as a decision the owner can accept or reject.

## N. Rollback
Exact steps to restore the previous state, including what source rollback does not restore (data, schemas, published bundles).

## O. Final readiness verdict
One of: development complete / local qualification complete / platform qualification pending / owner acceptance pending / production readiness HOLD / production readiness PASS. A HOLD is mandatory while any critical requirement is unresolved.

## P. Next milestone
The shortest safe path to the next objective, with its dependencies and the approvals it needs.
