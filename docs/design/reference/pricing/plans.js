// Drawing only: the approved plans of 24 December 2026 (docs/prd/freemium-pricing-business-model.md). The app's own source is src/lib/plan-catalog.ts.
const PLANS = [
  { id: "free", name: "Free", line: "To begin with", month: 0, items: ["1 admin, 100 people, 50 tasks", "1 project, event, course and form", "1 community, 50 members", "Giving records and church directory", "500 MB for files"] },
  { id: "starter", name: "Starter", line: "To run your ministry", month: 1900, year: 20400, items: ["3 admins", "Unlimited people, tasks and projects", "10 events, courses, forms and products", "5 communities, 500 members", "5,000 newsletter emails a month", "2 connections, 5 automations", "10 GB for files"] },
  { id: "pro", name: "Pro", line: "To grow your ministry", month: 4900, year: 52800, best: true, items: ["15 admins, each with their own role", "Unlimited people, tasks and projects", "Unlimited events, courses and forms", "Unlimited communities, 5,000 members", "10,000 newsletter emails a month", "4 connections, 25 automations", "25 GB for files"] },
  { id: "max", name: "Max", line: "The most of everything", month: 9900, year: 106800, items: ["50 admins, several church locations", "Unlimited people, tasks and projects", "Unlimited events, courses and forms", "Unlimited communities, 20,000 members", "11,000 newsletter emails a month", "8 connections, 100 automations", "50 GB for files"] },
];
const EXTRAS = [["One more admin", 300], ["One more connection", 800], ["25 GB more for files", 200], ["10,000 newsletter emails", 400, "once"]];
// A year is whole dollars a month times twelve, decided 24 December 2026.
const usd = (cents) => "$" + (cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 });
const price = (plan, yearly) => plan.month === 0 ? { big: "$0", small: "forever" } : yearly
  ? { big: usd(plan.year / 12), small: "a month", note: `${usd(plan.year)} a year` } : { big: usd(plan.month), small: "a month", note: "Billed monthly" };
const query = new URLSearchParams(location.search);
const icon = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const CHECK = icon('<path d="M20 6 9 17l-5-5"/>'), DOWN = icon('<path d="m6 9 6 6 6-6"/>'), BACK = icon('<path d="m15 18-6-6 6-6"/>'), RIGHT = icon('<path d="m9 18 6-6-6-6"/>'), X = icon('<path d="M18 6 6 18M6 6l12 12"/>');
const BELL = icon('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0"/>');
const ticks = (plan) => `<ul class="ticks">${plan.items.map((x) => `<li>${CHECK}<span>${x}</span></li>`).join("")}</ul>`;
