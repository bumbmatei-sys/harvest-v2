import { afterEach, describe, expect, it, vi } from "vitest";
import { bookedMail, cancelledMail, codeMail, movedMail, newMemberMail, soonMail, teamMail, videoMail, type BookingFacts } from "../../src/server/booking-email";

const facts: BookingFacts = {
  ministry: "Grace Church", ministryAddress: "12 Garden Street", member: "Daniel Park", visitor: "Maya Reed", meeting: "Talk and pray",
  startsAt: new Date("2027-01-05T08:00:00Z"), endsAt: new Date("2027-01-05T08:30:00Z"), visitorTimeZone: "Europe/Bucharest", memberTimeZone: "Europe/London",
  place: { kind: "in_person", name: "Grace Church", address: "12 Garden Street", directionsUrl: "https://maps.example.test/g" }, manageUrl: "https://app.example.test/b#t", calendarUrl: "https://app.example.test/c.ics",
};
const settings = () => vi.stubEnv("BETTER_AUTH_URL", "https://app.example.test");
afterEach(() => vi.unstubAllEnvs());

describe("booking emails", () => {
  it("gives the visitor their own time and zone, the place and the links", () => {
    settings();
    const mail = bookedMail(facts, "en");
    expect(mail.subject).toBe("You’re booked with Grace Church");
    expect(mail.text).toContain("Tuesday, 10:00 to 10:30 AM\nTalk and pray with Daniel Park\nEastern European Standard Time");
    expect(mail.text).toContain("Add to your calendar: https://app.example.test/c.ics");
    expect(mail.text).toContain("Move or cancel: https://app.example.test/b#t");
    expect(mail.text).toContain("Grace Church, 12 Garden Street. Sent with Harvest.");
    expect(soonMail(facts, "en").text).toContain("Get directions: https://maps.example.test/g");
  });
  it("keeps the meeting link out of the video mail and names the site", () => {
    settings();
    const mail = videoMail({ ...facts, place: { kind: "video", joinPageUrl: "https://app.example.test/join#t", site: "meet.example.test" } }, "en");
    expect(mail.text).toContain("Join the call: https://app.example.test/join#t");
    expect(mail.text).toContain("The button opens meet.example.test.");
    expect(mail.html).not.toContain('href="https://meet.example.test');
  });
  it("tells the team member in their own zone, with the note escaped and never in the subject", () => {
    settings();
    const mail = teamMail({ ...facts, visitorEmail: "maya@example.invalid", newInPeople: true, note: "We moved <here>.", openUrl: "https://app.example.test/o" }, "en");
    expect(mail.subject).toBe("Maya Reed booked a time");
    expect(mail.text).toContain("Tuesday, 8:00 to 8:30 AM");
    expect(mail.text).toContain("We moved <here>.");
    expect(mail.html).toContain("We moved &lt;here&gt;.");
    expect(mail.text).toContain("New in People");
  });
  it("takes paths as links, and writes moved and cancelled for either reader", () => {
    settings();
    const paths = { ...facts, manageUrl: "/booking/t", calendarUrl: "/api/public/booking/t/calendar", place: { kind: "in_person" as const, name: "Grace Church", address: "12 Garden Street", directions: "Door by the car park" } };
    const moved = movedMail(paths, "en");
    expect(moved.text).toContain("Move or cancel: https://app.example.test/booking/t");
    expect(moved.text).toContain("Door by the car park");
    const cancelled = cancelledMail(paths, "en");
    expect(cancelled.text).toContain("The meeting with Daniel on Tuesday at 10:00 AM will not take place.");
    expect(cancelled.html).not.toContain("href=");
    const member = soonMail({ ...paths, reader: "member" }, "en");
    expect(member.text).toContain("Your meeting with Maya is on Tuesday at 8:00 AM.");
    expect(member.text).not.toContain("/booking/t");
  });
  it("sends the code in the sign-in look, saying which meeting it is for", () => {
    settings();
    const mail = codeMail({ code: "482915", ministry: "Grace Church", meeting: { kind: "Talk and pray", startsAt: facts.startsAt, endsAt: facts.endsAt, timeZone: "Europe/Bucharest" } }, "en");
    expect(mail.subject).toBe("Your code to book with Grace Church");
    expect(mail.text).toContain("\n\n482915\nWorks for 10 minutes");
    expect(mail.text).toContain("Talk and pray");
    expect(mail.html).not.toContain("href=");
  });
});

describe("booking emails from the queue", () => {
  it("names only the reminders the meeting sends, and tells a new member without saying it moved", () => {
    settings();
    const far = { ...facts, startsAt: new Date(Date.now() + 5 * 86_400_000), endsAt: new Date(Date.now() + 5 * 86_400_000 + 1_800_000) };
    expect(bookedMail(far, "en").text).toContain("the day before and one hour before");
    expect(bookedMail({ ...far, reminders: { dayBefore: false, hourBefore: true } }, "en").text).toContain("You get a reminder one hour before.");
    expect(bookedMail({ ...far, reminders: { dayBefore: false, hourBefore: false } }, "en").text).not.toContain("reminder");
    const changed = newMemberMail(far, "en");
    expect(changed.subject).toMatch(/^You now meet /);
    expect(changed.text).not.toContain("moved");
  });
  it("gives the team member the booking in Harvest and never the visitor's links", () => {
    settings();
    const own = { ...facts, reader: "member" as const, openUrl: "/workspaces/w/bookings?booking=b", manageUrl: "/booking/secret", place: { kind: "video" as const, joinPageUrl: "/booking/secret/join" } };
    for (const mail of [soonMail(own, "en"), videoMail(own, "en"), movedMail(own, "en"), cancelledMail(own, "en")]) expect(mail.text).not.toContain("secret");
    expect(videoMail(own, "en").text).toContain("/workspaces/w/bookings?booking=b");
  });
});
