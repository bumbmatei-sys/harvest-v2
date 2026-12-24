import { describe, expect, it } from "vitest";
import { churchLabel, consentFields, fillWording, isPending, liaisonCandidates, recipientCanOpen, recipientCanReport, referralPayload, referralReference, referralTone, latestToday } from "../../src/lib/church-referral-ui";
import type { MemberAccess } from "../../src/lib/member-access-ui";

const member = (userId: string, role: string, grants: MemberAccess["grants"] = {}): MemberAccess => ({ userId, role, grants, canManageAdmins: false, name: userId, email: `${userId}@example.invalid` });

describe("church referral screens", () => {
  it("records the disclosed fields in the server's order", () => {
    expect(consentFields({ firstName: "A", contact: { kind: "email", value: "a@example.invalid" }, note: "n" })).toEqual(["firstName", "email", "note"]);
    expect(consentFields({ firstName: "A", contact: { kind: "phone", value: "+12025550123" } })).toEqual(["firstName", "phone"]);
  });
  it("trims the payload, drops a blank note and waits for the required parts", () => {
    expect(referralPayload({ firstName: " Ana ", kind: "email", contact: " a@example.invalid ", note: "  " })).toEqual({ firstName: "Ana", contact: { kind: "email", value: "a@example.invalid" } });
    expect(referralPayload({ firstName: "", kind: "email", contact: "a@example.invalid", note: "" })).toBeNull();
    expect(referralPayload({ firstName: "Ana", kind: "phone", contact: " ", note: "x" })).toBeNull();
  });
  it("fills only the placeholders of the server's wording", () => {
    const wording = "I agree that [Sending church] may share my first name, [email or phone] and my note with [Receiving church] so they can contact me.";
    expect(fillWording(wording, { sendingName: "Hope", receivingName: "Grace", contact: "email address" }))
      .toBe("I agree that Hope may share my first name, email address and my note with Grace so they can contact me.");
  });
  it("opens only pending and accepted referrals for the receiving church and decides only pending ones", () => {
    expect(["sent", "accepted", "declined", "withdrawn", "expired"].filter((state) => recipientCanOpen(state as never))).toEqual(["sent", "accepted"]);
    expect(["sent", "accepted", "declined", "withdrawn", "expired"].filter((state) => recipientCanReport(state as never))).toEqual(["sent", "accepted", "declined"]);
    expect(isPending("sent")).toBe(true);
    expect(isPending("accepted")).toBe(false);
    expect(referralTone("accepted")).toBe("success");
    expect(referralTone("unknown")).toBe("neutral");
    expect(referralReference("0a1b2c3d-0000-4000-8000-000000000000")).toBe("0A1B2C3D");
  });
  it("offers as liaisons only the people the server accepts", () => {
    const members = [member("o", "owner"), member("a", "admin"), member("m", "member"), member("v", "viewer"), member("cm", "collaborator", { connect: "manage" }), member("cv", "collaborator", { connect: "view" }), member("cn", "collaborator", { crm: "manage" }), member("g", "guest")];
    expect(liaisonCandidates(members).map((item) => item.userId)).toEqual(["o", "a", "m", "cm"]);
  });
  it("shows a church's published public name, or the neutral label when it has none", () => {
    expect(churchLabel("Grace Chapel", "Unnamed church")).toBe("Grace Chapel");
    expect(churchLabel(null, "Unnamed church")).toBe("Unnamed church");
    expect(churchLabel("  ", "Unnamed church")).toBe("Unnamed church");
  });
  it("uses the UTC date, as the server compares the consent date", () => {
    expect(latestToday(new Date("2026-12-10T23:30:00-05:00"))).toBe("2026-12-11");
    // Midday UTC is already the next day in the far east, so that ministry's today is accepted.
    expect(latestToday(new Date("2026-12-10T12:00:00Z"))).toBe("2026-12-11");
    expect(latestToday(new Date("2026-12-10T09:00:00Z"))).toBe("2026-12-10");
  });
});
