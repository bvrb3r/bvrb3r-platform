# BVRB3R Financial Accountability Policy v2.6

Approved December 21, 2026 for isolated testing only. This version governs the QA model. Any change to responsibility, amounts or collection requires a new reviewed version. No live deductions, contract changes, bank instructions, payroll adjustments or customer refunds are authorized by this model.

## Who bears the unrecovered processing expense?

| Verified reason | Party |
| --- | --- |
| Barber cancellation, no-show, nonperformance or substantiated quality failure | Independent barber, booth renter or AutoBooth provider with a valid recovery agreement |
| Same service failure involving an employee or shop owner | Employing or operating shop with a valid agreement |
| Shop closure | Responsible shop with a valid agreement |
| App error or duplicate platform charge | Platform |
| Client cancellation, change of mind or no-show | Apply the applicable cancellation or rebooking policy in review |
| Fraud, chargeback, unknown status or conflicting evidence | Investigate and hold |

A complaint opens review. AI may organize evidence. A human must document the decision and supporting facts, including appointment history, both parties’ accounts and applicable terms. Notify the provider of the reason, calculation and appeal channel before enforcement. An independent reviewer handles an appeal. Suspend recovery during disputes and appeals. Flag credits owed after overturns or processor credits. Keep payment, refund, review, appeal and recovery references for audit.

## Amounts and safeguards

- A confirmed refund and a finding of fault are separate events. Reverse only the excess previously transferred after returning the specified service and tip components. Preserve all remaining tips. No withdrawal from wages or tips.
- Never charge back the platform's own refunded booking revenue. For a service-related refund, allocate net retained processing expense by cumulative refunded gross divided by original gross. Round once to the nearest cent. Tip-only and booking-fee-only refunds assign no processing expense to providers. Mixed responsibility requires separate review.
- The QA operator supplies trusted references for contracts, reviewers and eligible service earnings. A single allocation may be used once for one charge. Pending amounts, blocked reversals, disputes and missing agreements prevent recovery. Later refunds after a decision require manual review. Never treat an outstanding amount as cash.
- Uncollectible amounts remain platform exposure. A write-off must preserve the audit history and any money already recovered. Use reserves for shortfalls and restrict review to the affected payment.
- Example in USD for an approved independent-provider failure: return 66.07 to the client, reverse up to 62.00 of previously transferred earnings and record at most 2.22 in fee recovery. Only successful recovery eliminates that processing loss. No extra 4.07 penalty.

## Operations

In disposable QA, install refund-policy.sql then refund-controls.sql after the Stripe reconciliation schema. Run refund-tests.sql in a separate session with stop-on-error. The tests roll back. The existing daily staging close produces an aggregate review snapshot. Reviewers must verify classification, agreement, eligible balance and evidence independently. The sandbox never calls a processor to collect.

Before enforcement, require legal review, signed terms, authenticated reviewer identities, actual balance verification, provider notice and appeal tools, independently verified reversals, and separate production authorization.
