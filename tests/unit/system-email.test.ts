import { afterEach, describe, expect, it, vi } from "vitest";
import * as design from "../../src/lib/email/system";
import { emailChangedMail, newEmailMail, signInMail, teamInvitationMail } from "../../src/server/system-email";

const settings = () => { vi.stubEnv("BETTER_AUTH_URL", "https://app.example.test"); vi.stubEnv("SUPPORT_EMAIL", "help@example.test"); };
const addresses = (html: string) => [...html.matchAll(/(?:href|src)="([^"]*)"/g)].map((match) => match[1]);
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("the emails Harvest sends itself", () => {
  it("writes the code as one piece of real text, never in the subject, a link or a picture address", () => {
    settings();
    for (const mail of [signInMail("482915", "en"), newEmailMail("482915", "en")]) {
      expect(mail.html).toContain(">482915</p>");
      expect(mail.text).toContain("\n\n482915\nWorks for 10 minutes");
      expect(mail.subject).not.toMatch(/\d{6}/);
      expect(addresses(mail.html!).filter((address) => address.includes("482915"))).toEqual([]);
      // No link at all in a code mail: only the pictures that come with Harvest.
      expect(mail.html).not.toContain("href=");
      expect(addresses(mail.html!).every((address) => /^https:\/\/app\.example\.test\/email\/[a-z-]+\.(jpg|png)$/.test(address))).toBe(true);
    }
  });
  it("tells the old address with the help address and no way to sign in", () => {
    settings();
    const mail = emailChangedMail("en");
    expect(addresses(mail.html!).filter((address) => !address.includes("/email/"))).toEqual(["mailto:help@example.test"]);
    expect(mail.text).toContain("Write to us right away: help@example.test");
    expect(mail.text).not.toContain("https://app.");
  });
  it("invites with the button, the role and the real number of days", () => {
    settings();
    const mail = teamInvitationMail({ ministry: "Grace <Church>", inviter: "Daniel Park", role: "member", url: "https://app.example.test/invitations/accept#token=abc", days: 14 }, "en");
    expect(mail.subject).toBe("Join Grace <Church> on Harvest");
    expect(mail.html).toContain("Grace &lt;Church&gt;");
    expect(mail.html).not.toContain("Grace <Church>");
    expect(mail.text).toContain("Daniel Park invites you to the team.");
    expect(mail.text).toContain("Accept invitation: https://app.example.test/invitations/accept#token=abc");
    expect(mail.text).toContain("works for 14 days");
  });
  it("still sends the plain text when the design cannot be made", () => {
    settings();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(design, "renderSystemEmail").mockImplementation(() => { throw new Error("broken"); });
    const mail = signInMail("482915", "en");
    expect(mail.html).toBeUndefined();
    expect(mail.text).toContain("482915");
  });
  it("leaves the pictures out where the app has no https address", () => {
    vi.stubEnv("BETTER_AUTH_URL", "http://127.0.0.1:3100");
    expect(signInMail("482915", "en").html).not.toContain("<img");
  });
});
