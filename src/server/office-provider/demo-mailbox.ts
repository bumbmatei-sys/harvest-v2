import type { MailMessage } from "../mail/port";

/**
 * The synthetic demo mailbox (about 25 conversations) the in-memory provider shows in development and tests. Every person, address and word here is made
 * up and uses reserved example domains; nothing is ever sent anywhere.
 */
/** The demo mailbox's own address. */
export const demoAddress = "recipient@example.test";
const me = demoAddress;
type Mail = { from: string; name: string; text?: string; html?: string; hours: number; cc?: string[]; attachments?: { name: string; mimeType: string; size: number }[]; to?: string[] };
type Talk = { ref: string; subject: string; folder?: string; unread?: boolean; starred?: boolean; mails: Mail[] };

const person = (name: string) => ({ name, from: `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.test` });
const talk = (ref: string, subject: string, mails: Mail[], extra: Partial<Talk> = {}): Talk => ({ ref, subject, mails, ...extra });

const talks: Talk[] = [
  talk("sample-thread", "Planning tomorrow’s meeting", [{ from: "sender@example.test", name: "Sam Sender", hours: 1, text: "Could we review the agenda before the meeting?" }], { unread: true }),
  talk("youth-retreat", "Youth retreat: transport and rooms", [
    { ...person("Ruth Okafor"), hours: 52, text: "We have 34 names for the retreat. Can we book two buses, or one bus and two cars?" },
    { from: me, name: "You", to: ["ruth.okafor@example.test"], hours: 30, text: "One bus and two cars is enough. I will ask Daniel about the rooms." },
    { ...person("Ruth Okafor"), hours: 3, cc: ["daniel.ionescu@example.test"], attachments: [{ name: "Retreat rooms.pdf", mimeType: "application/pdf", size: 184_320 }, { name: "Bus quote.jpg", mimeType: "image/jpeg", size: 96_400 }],
      html: "<p>Rooms are confirmed for <b>12 to 14 June</b>. The list is attached.</p><p>Daniel, can you check the meals?</p><blockquote><p>One bus and two cars is enough. I will ask Daniel about the rooms.</p></blockquote>" },
  ], { unread: true, starred: true }),
  talk("sunday-rota", "Sunday rota for June", [
    { ...person("Daniel Ionescu"), hours: 20, text: "The June rota is ready. Two Sundays still need a second greeter." },
    { ...person("Ana Dumitru"), hours: 6, text: "I can take the second Sunday." },
  ], { unread: true }),
  talk("newsletter-hall", "This week at the community hall", [{ name: "Community Hall", from: "news@hall.example", hours: 9,
    html: "<table width=\"100%\"><tr><td align=\"center\"><img src=\"https://images.hall.example/banner.png\" width=\"560\" alt=\"Community hall\"><h2>This week at the hall</h2><p>Coffee morning on <b>Tuesday</b>. Open doors on Friday.</p><p><a href=\"https://hall.example/diary\">See the diary</a></p></td></tr></table>" }]),
  talk("hall-booking", "Re: Hall booking on 3 July", [
    { from: me, name: "You", to: ["bookings@hall.example"], hours: 80, text: "Is the hall free on 3 July from 6 pm?" },
    { name: "Hall bookings", from: "bookings@hall.example", hours: 74, text: "Yes, it is free. The fee is the same as last time.\n\n> Is the hall free on 3 July from 6 pm?" },
  ]),
  talk("food-drive", "Food drive: what we still need", [{ ...person("Maria Popa"), hours: 14, attachments: [{ name: "Shopping list.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", size: 22_016 }], text: "Rice, oil and baby food are still short. The list is attached." }], { unread: true }),
  talk("worship-songs", "Songs for Sunday", [{ ...person("Caleb Vasile"), hours: 26, text: "Three songs for Sunday: the first two we know well, the third is new." }, { ...person("Ana Dumitru"), hours: 24, text: "Send me the chords for the new one and I will practise it." }], { starred: true }),
  talk("visitor-hello", "Thank you for the welcome", [{ ...person("Elena Marin"), hours: 33, text: "We visited last Sunday and felt at home. Is there a group for young families?" }], { unread: true }),
  talk("repairs", "Roof repair quotes", [{ ...person("Mihai Stan"), hours: 45, attachments: [{ name: "Quote A.pdf", mimeType: "application/pdf", size: 120_000 }, { name: "Quote B.pdf", mimeType: "application/pdf", size: 118_000 }], text: "Two quotes for the roof. The second is cheaper but cannot start before August." }]),
  talk("prayer-night", "Prayer night moved to Thursday", [{ ...person("Ioana Radu"), hours: 49, text: "Because of the holiday, prayer night is on Thursday this week." }]),
  talk("volunteer-training", "Volunteer training: who is coming?", [{ ...person("Daniel Ionescu"), hours: 58, text: "Training is on Saturday at 10. Please answer by Wednesday." }]),
  talk("receipts", "Receipts from the men’s breakfast", [{ ...person("Andrei Neagu"), hours: 70, attachments: [{ name: "Receipts.zip", mimeType: "application/zip", size: 410_000 }], text: "Here are the receipts from the breakfast." }]),
  talk("partner-update", "Update from our partner church", [{ name: "Partner Church", from: "office@partner.example", hours: 96, html: "<p>Dear friends,</p><p>Our winter programme is over. <i>Thank you</i> for praying.</p>" }]),
  talk("sound-desk", "Sound desk is crackling", [{ ...person("Caleb Vasile"), hours: 100, text: "The second channel crackles. I will test it on Friday." }]),
  talk("car-share", "Lift to the hospital visit", [{ ...person("Maria Popa"), hours: 120, text: "Can someone give me a lift on Monday morning?" }, { from: me, name: "You", to: ["maria.popa@example.test"], hours: 118, text: "I can pick you up at nine." }]),
  talk("bible-study", "Reading plan for the study group", [{ ...person("Ioana Radu"), hours: 130, text: "We start the letter to the Philippians next week." }]),
  talk("printer", "Printing for Sunday", [{ ...person("Elena Marin"), hours: 150, text: "I can print the sheets on Saturday if you send them by Friday." }]),
  talk("cleaning", "Cleaning day", [{ ...person("Andrei Neagu"), hours: 165, text: "Cleaning day is the last Saturday of the month." }]),
  talk("camp-fees", "Camp fees and help for two families", [{ ...person("Ruth Okafor"), hours: 190, text: "Two families cannot pay the full fee. Can the fund help?" }], { starred: true }),
  talk("insurance", "Insurance renewal reminder", [{ name: "Insurer", from: "no-reply@insurer.example", hours: 210, html: "<p>Your policy renews next month. <a href=\"https://insurer.example/policy\">View your policy</a>.</p>" }]),
  talk("photos", "Photos from the baptism", [{ ...person("Mihai Stan"), hours: 240, attachments: [{ name: "Baptism 1.jpg", mimeType: "image/jpeg", size: 2_400_000 }], text: "A few photos from Sunday. Ask the families before sharing them." }]),
  talk("library", "Books for the lending shelf", [{ ...person("Ana Dumitru"), hours: 260, text: "I have a box of books for the shelf." }]),
  talk("old-minutes", "Minutes of the April meeting", [{ ...person("Daniel Ionescu"), hours: 700, attachments: [{ name: "Minutes April.pdf", mimeType: "application/pdf", size: 64_000 }], text: "Minutes attached." }], { folder: "archive" }),
  talk("old-event", "Spring picnic wrap-up", [{ ...person("Maria Popa"), hours: 800, text: "Thank you all for the picnic." }], { folder: "archive" }),
  talk("spam-offer", "You have won a prize", [{ name: "Prize desk", from: "winner@prize.example", hours: 12, text: "Claim your prize today." }], { folder: "spam", unread: true }),
];

export function demoMailbox(now: Date): MailMessage[] {
  return talks.flatMap((item) => item.mails.map((mail, index) => {
    const ref = item.ref === "sample-thread" ? "sample-message" : `${item.ref}-${index + 1}`;
    const mine = mail.from === me;
    return {
      ref, threadRef: item.ref, subject: item.subject, body: mail.text ?? "", ...(mail.html && { html: mail.html }),
      from: mail.from, fromName: mail.name, to: mail.to ?? [me], ...(mail.cc && { cc: mail.cc }),
      date: new Date(now.getTime() - mail.hours * 3_600_000).toISOString(),
      attachments: (mail.attachments ?? []).map((file, at) => ({ ref: `${ref}-file-${at + 1}`, ...file })),
      unread: Boolean(item.unread) && index === item.mails.length - 1 && !mine, starred: Boolean(item.starred) && index === item.mails.length - 1,
      labelRefs: [mine && !item.folder ? "sent" : item.folder ?? "inbox"],
    };
  }));
}
