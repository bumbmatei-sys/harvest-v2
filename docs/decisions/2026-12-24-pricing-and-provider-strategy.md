# Founder decisions: plans, prices, add-ons and providers (24 December 2026)

The founder sent "Final Revised Provider Strategy, Subscription Plans, Add-ons and Financial Sustainability" with these words: "This is how we are going to build from now on the prices and the adjusted subscriptions. So eventually you can put the prices in the pricing screens." It replaces the 15 December price direction (PR #589) wherever the two differ.

**It authorizes documents, a roadmap and preparation. It does not authorize** live billing, switching on a provider, moving production data or a deployment. The founder read the findings and approved the order of work the same day.

## Decided

1. **Providers.** Zernio carries Office (Gmail, Outlook, Google and Microsoft calendars, Google Drive, OneDrive), social media, the inbox, results, Auto-DM, ads and external blogs, and later texts, WhatsApp and calls. Reason: it charges per connected account, not per request. Composio is only for the AI assistant's outside tools and never moves Office data. The earlier idea to move Office to Composio is dropped. Unchanged: Cloudflare Workers and R2, Neon, Amazon SES for newsletters, Cloudflare Email Service for transactional mail with Resend as backup, Dodo Payments for Harvest subscriptions.
2. **No own video hosting or streaming for now.** A livestream is an embedded YouTube Live. No video cost or allowance in the plans.
3. **Names.** Free, Starter, Pro, Max, plus Personal (free forever) and Enterprise (custom). Stored ids stay as they are: `free`, `starter`, `pro`, `organization`.
4. **Prices.** $19, $49 and $99 a month. On a yearly plan $17, $44 and $89 a month, so $204, $528 and $1,068 a year (rounded down by the founder later the same day). Yearly is the start everywhere, Pro is "Recommended". This replaces "two months free".
5. **Allowances** (Free / Starter / Pro / Max, including Point 57L revisions): administrators 1 / 2 / 5 / 15; external connections 0 / 2 / 4 / 8; newsletter emails a month 0 / 5,000 / 15,000 / 30,000; nonessential notification emails a month 0 / 1,000 / 2,000 / 3,000; storage 250 MB / 10 / 25 / 50 GB; Auto-DM runs a month 0 / 100 / 250 / 1,000; managed ads 0 / 10 / 25 / 100; internal AI cost ceiling none / $0.55 / $1.25 / $1.50 a month. Max margin decision is deferred until private beta usage data (do not alter Max allowances or `unit-economics.md` margin math). SES cost assumptions in `pricing-reference.ts` remain unchanged until actual SES costs are verified.
6. **One shared pool of external connections** per ministry for social accounts, personal Office mailboxes, blogs, ad accounts and other billable connections. $8 a month for one more. Count what the provider bills, once. An administrator brings no connection of their own.
7. **No monthly Office request limit.** The planned limits of 300, 950 and 1,200 are gone. Provider limits, fair use and separately metered sending still apply.
8. **Essential mail is never blocked** by an allowance: sign-in, security and transactional.
9. **Nothing else shrinks:** contacts, projects, tasks, communities, members, courses, products, events, forms, QR codes, fundraisers, seats. Donations 0%. Sales fees stay 8 / 4 / 2 / 0% as proposed.
10. **Add-ons** and their prices as in the [PRD](../prd/freemium-pricing-business-model.md), section 4: paid plans only, monthly for what stays, packs for what is used up, no automatic extra charge, never a feature of a higher plan, no yearly discount.
11. **Goal:** at least 70% gross margin on monthly and yearly plans, 75 to 80% direct margin on add-ons.
12. **Texts, WhatsApp and phone calls** are written down for later and are not built without a separate yes.

13. **Approved after the report, same day:** the [order of work](../plans/plans-and-addons-roadmap.md); X off at launch; 70% margin at normal use and never under 65%; the included social messages, Auto-DM runs and managed ads; packs valid for 12 months; 14 days after a failed payment or a smaller plan; add-ons on a yearly plan charged for the rest of that year on one invoice. See section 12 of the [PRD](../prd/freemium-pricing-business-model.md).
