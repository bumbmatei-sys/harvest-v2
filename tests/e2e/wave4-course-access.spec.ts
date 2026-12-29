import { createHash, randomUUID } from "node:crypto";
import { expect as baseExpect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

const expect = baseExpect.configure({ timeout: 25_000 });
test.use({ actionTimeout: 25_000, navigationTimeout: 90_000, reducedMotion: "reduce" });

const lessonDoc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

test("course and resource access: unenrolled personal user and second-ministry member are denied lesson bodies and private files", async ({ page: owner, browser }) => {
  test.setTimeout(360_000);
  const stamp = randomUUID().slice(0, 8);
  const courseSlug = `w4-course-${stamp}`;
  const downloadSlug = `w4-download-${stamp}`;
  const secretLessonText = `SECRET-LESSON-BODY-${stamp}`;
  const draftLessonText = `DRAFT-LESSON-BODY-${stamp}`;
  const secretFileText = `PRIVATE-RESOURCE-CONTENT-${stamp}\n`;

  await signIn(owner, `w4-course-owner-${randomUUID()}@example.invalid`);
  const wsRes = await owner.request.post("/api/workspaces", {
    headers: { origin },
    data: { name: `Teaching Ministry ${stamp}`, audience: "church" },
  });
  expect(wsRes.status()).toBe(201);
  const tenantA = ((await wsRes.json()) as { tenantId: string }).tenantId;
  const apiA = `/api/workspaces/${tenantA}`;

  // Upload and confirm a private downloadable resource file.
  const bytes = Buffer.from(secretFileText);
  const fileCreateRes = await owner.request.post(`${apiA}/files`, {
    headers: { origin },
    data: {
      name: `study-guide-${stamp}.txt`,
      mime: "text/plain",
      size: bytes.length,
      checksum: createHash("sha256").update(bytes).digest("hex"),
      visibility: "private",
    },
  });
  expect(fileCreateRes.status(), await fileCreateRes.text()).toBeLessThan(300);
  const fileCreated = (await fileCreateRes.json()) as {
    file: { id: string };
    upload: { url: string; headers: Record<string, string> };
  };
  const putRes = await owner.request.put(fileCreated.upload.url, {
    headers: fileCreated.upload.headers,
    data: bytes,
  });
  expect(putRes.ok(), `storage PUT ${putRes.status()}`).toBe(true);
  const confirmRes = await owner.request.post(`${apiA}/files/${fileCreated.file.id}/confirm`, {
    headers: { origin },
  });
  expect(confirmRes.status()).toBe(200);
  const fileId = fileCreated.file.id;

  // Create and publish a course with a published lesson (attached private file) and a draft lesson.
  const courseRes = await owner.request.post(`${apiA}/catalog`, {
    headers: { origin },
    data: {
      kind: "course",
      slug: courseSlug,
      title: `Protected Course ${stamp}`,
      summary: "Public summary only.",
      visibility: "listed",
      sections: [
        {
          title: "Week 1",
          lessons: [
            { title: "Lesson One", body: lessonDoc(secretLessonText), published: true, attachmentFileIds: [fileId] },
            { title: "Unpublished Draft", body: lessonDoc(draftLessonText), published: false },
          ],
        },
      ],
    },
  });
  expect(courseRes.status(), await courseRes.text()).toBeLessThan(300);
  const course = (await courseRes.json()) as { id: string; version: number };
  expect((await owner.request.put(`${apiA}/catalog/${course.id}/state`, {
    headers: { origin },
    data: { version: course.version, state: "published" },
  })).status()).toBe(200);

  // Also create and publish a standalone download product referencing the same private file.
  const downloadRes = await owner.request.post(`${apiA}/catalog`, {
    headers: { origin },
    data: {
      kind: "download",
      slug: downloadSlug,
      title: `Protected Guide ${stamp}`,
      summary: "Private printable guide.",
      visibility: "listed",
      fileIds: [fileId],
    },
  });
  expect(downloadRes.status(), await downloadRes.text()).toBeLessThan(300);
  const download = (await downloadRes.json()) as { id: string; version: number };
  expect((await owner.request.put(`${apiA}/catalog/${download.id}/state`, {
    headers: { origin },
    data: { version: download.version, state: "published" },
  })).status()).toBe(200);

  let personalCtx: Awaited<ReturnType<typeof browser.newContext>> | undefined;
  let otherCtx: Awaited<ReturnType<typeof browser.newContext>> | undefined;

  try {
    personalCtx = await browser.newContext({ baseURL: origin });
    const personal = await personalCtx.newPage();
    otherCtx = await browser.newContext({ baseURL: origin });
    const otherMember = await otherCtx.newPage();
    // 1. Unenrolled personal user: denied direct API access to lesson bodies and private resources.
    await signIn(personal, `w4-personal-${randomUUID()}@example.invalid`);
    const contentDenied = await personal.request.get(`/api/catalog/${courseSlug}/content`);
    expect(contentDenied.status()).toBe(404);
    expect(await contentDenied.text()).not.toContain(secretLessonText);
    expect(await contentDenied.text()).not.toContain(draftLessonText);

    const resourcesDenied = await personal.request.get(`/api/catalog/${courseSlug}/resources`);
    expect(resourcesDenied.status()).toBe(404);

    const dlDenied = await personal.request.get(`/api/catalog/${downloadSlug}/files/${fileId}`);
    expect(dlDenied.status()).toBe(404);

    const inlineDenied = await personal.request.get(`/api/catalog/${downloadSlug}/files/${fileId}/inline`);
    expect(inlineDenied.status()).toBe(404);

    await personal.goto(`/courses/${courseSlug}`);
    const publicText = await personal.locator("body").innerText();
    expect(publicText).toContain(`Protected Course ${stamp}`);
    expect(publicText).not.toContain(secretLessonText);
    expect(publicText).not.toContain(draftLessonText);

    // 2. Second-ministry member (owner of Ministry B): denied lesson bodies, private resources, and workspace catalog APIs.
    await signIn(otherMember, `w4-other-min-${randomUUID()}@example.invalid`);
    const otherWs = await otherMember.request.post("/api/workspaces", {
      headers: { origin },
      data: { name: `Other Ministry ${stamp}`, audience: "church" },
    });
    expect(otherWs.status()).toBe(201);

    for (const url of [
      `/api/catalog/${courseSlug}/content`,
      `/api/catalog/${courseSlug}/resources`,
      `/api/catalog/${downloadSlug}/files/${fileId}`,
      `/api/catalog/${downloadSlug}/files/${fileId}/inline`,
      `${apiA}/catalog/${course.id}`,
      `${apiA}/files/${fileId}`,
    ]) {
      const res = await otherMember.request.get(url);
      expect([403, 404], `foreign member GET ${url}`).toContain(res.status());
      const body = await res.text();
      expect(body).not.toContain(secretLessonText);
      expect(body).not.toContain(draftLessonText);
      expect(body).not.toContain(secretFileText);
    }

    // 3. Enrol the personal user: published lesson and signed resource link now succeed; draft lesson stays hidden.
    expect((await personal.request.post(`/api/catalog/${courseSlug}/enrolment`, { headers: { origin } })).status()).toBe(200);
    const enrolledContent = await personal.request.get(`/api/catalog/${courseSlug}/content`);
    expect(enrolledContent.status()).toBe(200);
    const enrolledBody = await enrolledContent.text();
    expect(enrolledBody).toContain(secretLessonText);
    expect(enrolledBody).not.toContain(draftLessonText);

    const enrolledResources = await personal.request.get(`/api/catalog/${courseSlug}/resources`);
    expect(enrolledResources.status()).toBe(200);
    const resourceItems = ((await enrolledResources.json()) as { items: { downloadHref: string }[] }).items;
    expect(resourceItems.length).toBeGreaterThan(0);

    const signedHref = resourceItems[0].downloadHref;
    const learnerDownload = await personal.request.get(signedHref);
    expect(learnerDownload.status()).toBe(200);
    expect(await learnerDownload.text()).toContain(secretFileText.trim());

    // Replaying the enrolled learner's signed grant URL as the second-ministry member must be refused.
    const replayDenied = await otherMember.request.get(signedHref);
    expect(replayDenied.status()).toBe(404);
    expect(await replayDenied.text()).not.toContain(secretFileText.trim());
  } finally {
    await personalCtx?.close();
    await otherCtx?.close();
  }
});
