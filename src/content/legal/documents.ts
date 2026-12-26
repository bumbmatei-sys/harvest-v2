/**
 * DRAFT legal texts (U13-09), in plain English, written from what the app does. They are not legal advice and no lawyer has checked them.
 * A text marked "[Gap: …]" is missing a fact only the founder can give. Shown only behind the legal pages switch (lib/legal-mode).
 * A change people must agree to again gets a new `version` and `date`, and `changed`: one sentence saying what changed.
 * {contact} is the support address of the deployment (SUPPORT_EMAIL, lib/support); it is never typed here.
 */
export const legalIds = ["terms", "privacy", "guidelines"] as const;
export type LegalId = typeof legalIds[number];
export type LegalSection = { id: string; title: string; paragraphs?: readonly string[]; points?: readonly string[] };
export type LegalDocument = { id: LegalId; title: string; version: string; date: string; changed?: string; sections: readonly LegalSection[] };

export const legalDocuments: Record<LegalId, LegalDocument> = {
  terms: {
    id: "terms", title: "Terms of service", version: "1", date: "2026-12-25",
    sections: [
      { id: "who", title: "Who these terms are between", paragraphs: [
        "These terms are between you and Harvest, which is run by [Gap: company or person name, address and company number].",
        "You agree to them when you create an account. A ministry that uses Harvest agrees to them too." ] },
      { id: "what", title: "What Harvest is", paragraphs: [
        "Harvest is software for churches and ministries. It helps them keep contacts, plan events and volunteers, run communities and courses, send newsletters and keep records of gifts. A free account lets you follow your own walk and take part in ministries.",
        "Harvest does not take payments today. Before it does, these terms will say how payments work." ] },
      { id: "account", title: "Your account", paragraphs: ["You must be 18 or older."], points: [
        "You sign in with your email address and a one-time code. Keep your email account safe.",
        "Use an address that is yours. One person, one account.",
        "Tell us if you think someone else is using your account." ] },
      { id: "content", title: "What you put in Harvest", paragraphs: [
        "What you write and upload stays yours. You allow us to store it, show it to the people you or your ministry chose, and copy it for backups, only so that Harvest works.",
        "Only upload what you have the right to use." ] },
      { id: "ministries", title: "If you run a ministry", paragraphs: ["You are responsible for the people your ministry reaches."], points: [
        "Collect only what you need, and say why.",
        "Contact people only in the ways they agreed to, and stop when they say no.",
        "Answer people who ask to see, correct or delete their information.",
        "Give team members only the access their work needs.",
        "Ministries also need a data processing agreement with us. [Gap: the agreement and how a ministry accepts it]" ] },
      { id: "rules", title: "Rules for using Harvest", paragraphs: ["Follow the community guidelines. Do not break the law, attack the service, try to reach information that is not yours, or send unwanted messages."] },
      { id: "prices", title: "Prices", paragraphs: ["Harvest is free today. When paid plans open, you see the price and how to cancel before you choose one. Nothing is charged without your yes."] },
      { id: "availability", title: "Availability and changes", paragraphs: [
        "We work to keep Harvest running and your information safe, but we do not promise it will never be interrupted or wrong. Keep your own copy of what you cannot lose.",
        "If we change these terms in a way that matters, we ask you to read and agree to the new version." ] },
      { id: "ending", title: "Ending", paragraphs: [
        "You can delete your account at any time. A ministry’s only owner first hands it to someone else.",
        "We can limit or close an account that breaks these terms or puts others at risk. Write to {contact} and a person looks at it again." ] },
      { id: "responsibility", title: "Our responsibility and disputes", paragraphs: ["[Gap: limits of liability, which country’s law applies and where disputes are decided]"] },
      { id: "contact", title: "Contact", paragraphs: ["Write to {contact}.", "[Gap: postal address]"] },
    ],
  },
  privacy: {
    id: "privacy", title: "Privacy policy", version: "1", date: "2026-12-25",
    sections: [
      { id: "who", title: "Who is responsible", paragraphs: [
        "For your account and sign-in, Harvest decides how your information is used. Harvest is run by [Gap: company or person name and address].",
        "For what a ministry keeps about the people it reaches, the ministry decides and Harvest acts on its instructions. Ask that ministry first about that information; we help it answer." ] },
      { id: "keep", title: "What we keep", points: [
        "Your account: name, email address, sign-ins, language and settings, and a photo or town if you add them.",
        "With each sign-in: your IP address and your browser.",
        "If you connect a mailbox, calendar or file storage: what is needed to show it to you in Harvest.",
        "How fast pages load, only if speed measurements are turned on.",
        "What you do: memberships, posts, messages, course progress, notes, event answers and volunteering.",
        "What a ministry adds about you: contact details, notes, tasks, follow-up, gifts it recorded and what you agreed to be contacted about.",
        "What keeps the service safe: a record of important actions and short-lived counts that stop abuse." ] },
      { id: "faith", title: "Information about faith", paragraphs: [
        "Some of this can show your religious beliefs, which the law protects more strictly. A ministry’s form asks you to agree with a box you tick yourself, and a prayer request has its own box. You can take back what you agreed to.",
        "We never guess your beliefs.",
        "[Gap: question for the lawyer: does religious information need its own box?]" ] },
      { id: "why", title: "Why we use it", points: [
        "To provide what you asked for: your account and the ministry tools you use.",
        "To send you what you agreed to: account messages, follow-up and newsletters, each separately.",
        "To keep people and the service safe, and to meet legal duties." ] },
      { id: "see", title: "Who can see it", paragraphs: [
        "People in a ministry see what their role allows. Members of a community see what you post there. Public pages show only what a ministry published.",
        "Your information goes from one ministry to another only when you agree, for example when a church refers you to another church: then your first name, your email address or phone number, and a note if one is added.",
        "We do not sell your information or use it for our own advertising." ] },
      { id: "providers", title: "Companies that help us", paragraphs: [
        "We use other companies to run parts of Harvest: a database host in the European Union, a hosting and file storage network, and services that deliver email from the United States. If a ministry connects social accounts, a social publishing service handles those posts and messages.",
        "Where information leaves the European Union or the United Kingdom, it goes under the protections the law provides for that.",
        "A page with a video loads it from YouTube, Vimeo or VK, which then see your IP address and browser.",
        "[Gap: the named list of these companies, where each one keeps information, and the signed agreements]" ] },
      { id: "cookies", title: "Cookies and your device", paragraphs: [
        "We use what is needed to keep you signed in and remember your choices, and we store files on your device when you save them for offline use. We use no advertising or cross-site tracking.",
        "Two small cookies, harvest-tz and harvest-narrow, hold your time zone and whether your screen is narrow, so that a page is drawn right the first time." ] },
      { id: "long", title: "How long we keep it", paragraphs: ["Your account lasts until you delete it. These are our limits for other information:"], points: [
        "Sign-ups from a QR code or event that were never confirmed: at most 30 days.",
        "Answers to a ministry’s forms: 90 days.",
        "Contacts a ministry keeps: until it deletes them; flagged for review after 24 months without activity.",
        "Closed follow-up cases and most activity records: 12 months. Records of gifts, payments and consent: 10 years.",
        "Newsletter delivery and click records: 90 days, then only totals.",
        "Declined community applications: 90 days. Deleted chat and direct messages: 30 days.",
        "Prayer requests and prayers sent during a live stream, also on its prayer wall: 90 days. Your own prayer list: until you delete it or your account.",
        "Messages to ministers and churches: 180 days after they are answered, or one year if nobody answers.",
        "Reports about a minister’s profile: 180 days after they are dealt with. Direct messages kept as evidence of a report: up to 180 days after the decision.",
        "[Gap: how long other reports are kept]",
        "Backups: at most 30 days.",
        "[Gap: the clean-up jobs behind all of these limits are not yet running on a schedule; confirm before this text is published]" ] },
      { id: "leaving", title: "Leaving and deleting", paragraphs: [
        "When you leave a community, your posts and channel messages stay as “Former member”. When you delete your account, they stay the same way, and your direct messages, course progress, memberships and profile are deleted." ] },
      { id: "rights", title: "Your rights", paragraphs: ["You can:"], points: [
        "download your information from your profile;",
        "correct it, or delete your account;",
        "take back a permission, or unsubscribe from a newsletter;",
        "ask to limit or object to a use;",
        "complain to your data protection authority." ] },
      { id: "safety", title: "Safety", paragraphs: ["Each ministry’s information is kept apart from every other’s. Sign-in needs a code sent to your email. If something goes wrong that puts your information at risk, we tell the ministry and, where the law requires it, you and the authorities."] },
      { id: "children", title: "Children", paragraphs: ["Harvest is for adults. We close the account of anyone under 18 that we learn about and delete the information."] },
      { id: "contact", title: "Contact", paragraphs: ["Write to {contact} about your privacy.", "[Gap: postal address, and whether a representative in the European Union or the United Kingdom is needed]"] },
    ],
  },
  guidelines: {
    id: "guidelines", title: "Community guidelines", version: "1", date: "2026-12-25",
    sections: [
      { id: "purpose", title: "What this is for", paragraphs: ["Harvest communities and pages are places to grow in faith and serve others. These guidelines apply everywhere people can see what you write. A community may add its own rules."] },
      { id: "do", title: "Please do", points: [
        "Be kind, also when you disagree.",
        "Keep confidences. What someone shares about their life or in a prayer request is not yours to pass on.",
        "Say who you are honestly." ] },
      { id: "dont", title: "Not allowed", points: [
        "Harassment, bullying, threats or hate.",
        "Sexual content, and anything that puts a child at risk.",
        "Spam, scams, or asking people for money under false pretenses.",
        "Pretending to be another person or ministry.",
        "Collecting other people’s information, or sharing it without their yes.",
        "Anything illegal, or that you have no right to share." ] },
      { id: "report", title: "Report something", paragraphs: ["Use Report on a post, message or page. The people who lead a community can remove content and members. Harvest can take down a public listing or close an account. If someone is in immediate danger, call the emergency number where you are."] },
      { id: "appeal", title: "If you disagree with a decision", paragraphs: ["Ask the people who lead that community first. Write to {contact} and a person looks at it again."] },
    ],
  },
};
