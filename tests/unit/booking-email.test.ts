import { afterEach, describe, expect, it, vi } from "vitest";
import { bookedMail, soonMail, teamMail, videoMail, type BookingFacts } from "../../src/server/booking-email";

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
});
