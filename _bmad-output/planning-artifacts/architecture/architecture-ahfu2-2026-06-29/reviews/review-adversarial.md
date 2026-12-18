# Review - Adversarial Divergence

Verdict: pass after fixes.

Attack cases checked:
- Two builders implement chat reference independently. AD-6, AD-16, and AD-17 now force one formatted context service, backend-visible one-turn disable, and authenticated identity.
- One builder reuses report upload parsing while another creates a medical-record parser. AD-5 prevents report analysis re-ownership.
- One builder treats staff summary as a role check while another treats it as user authorization. AD-8, AD-9, AD-10, and AD-18 bind grant, role, expiry, revocation, audit, and consent state.
- One builder soft-deletes records while another still includes them in profile or prompt. AD-4 and AD-11 block deleted records from product use.

Findings resolved:
- Authenticated identity for sensitive chat context was under-specified; fixed by AD-17.
- Purpose-specific consent was under-specified; fixed by AD-18.

No remaining high-risk divergence found at feature altitude.
