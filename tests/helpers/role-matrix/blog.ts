import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import { blogExternalDeliveries, blogExternalJobs, blogPosts, blogSettings } from "@/db/schema";
import { changeBlogPostState, createBlogPost, getBlog, saveBlogPost } from "@/server/blog";
import { areaCases, managers, type MatrixFixture } from "./cases";

const local = "Synthetic matrix article";
const foreign = "Synthetic other ministry article";
const manage = { staff: managers, grants: ["website", "manage"], denied: 403 } as const;
const destinations = { ...manage, denied: 404 } as const;
const post = "/posts/[postId]";
const postTables = [blogPosts, blogSettings, blogExternalDeliveries, blogExternalJobs] as const;
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
const body = (title: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: title }] }] });

async function article({ db, people }: MatrixFixture, title: string, other = false) {
  const tenant = other ? people.other : people.tenant;
  const owner = other ? people.outsider : people.owner;
  const draft = await createBlogPost(db, owner, tenant);
  return saveBlogPost(db, owner, tenant, draft.id, { version: draft.version, title, body: body(title) });
}

export async function seedBlog(fixture: MatrixFixture) {
  const { db, people } = fixture;
  const own = await article(fixture, local);
  const other = await article(fixture, foreign, true);
  await changeBlogPostState(db, people.owner, people.tenant, own.id, { action: "publish", version: own.version });
  await changeBlogPostState(db, people.outsider, people.other, other.id, { action: "publish", version: other.version });
  return { own: own.id, other: other.id };
}

type Records = Awaited<ReturnType<typeof seedBlog>>;
const own = (_: MatrixFixture, records: Records) => ({ params: { postId: records.own }, excluded: [records.other, foreign] });
const otherPost = (records: Records) => ({ foreign: { postId: records.other }, missing: { postId: randomUUID() } });
const showsLocal = (text: string) => expect(text).toContain(local);

export const blogCases = areaCases<Records>("/blog", [
  { path: "", method: "GET", ...manage, tables: [blogSettings], prepare: own, verify: showsLocal },
  {
    path: "", method: "PUT", ...manage, tables: [blogSettings],
    prepare: async ({ db, people }) => {
      const { settings } = await getBlog(db, people.owner, people.tenant);
      return { body: { version: settings.version, handle: settings.handle, title: "Synthetic blog settings" } };
    },
  },
  { path: "/posts", method: "POST", ...manage, tables: postTables },
  { path: post, method: "GET", ...manage, prepare: own, foreign: otherPost, verify: showsLocal },
  {
    path: post, method: "PUT", ...manage, tables: postTables,
    prepare: async (fixture) => {
      const row = await article(fixture, local);
      return { params: { postId: row.id }, body: { version: row.version, title: "Synthetic revised article" } };
    },
  },
  {
    path: post, method: "DELETE", ...manage, tables: postTables,
    prepare: async (fixture) => {
      const row = await article(fixture, local);
      return { params: { postId: row.id }, query: new URLSearchParams({ version: String(row.version) }) };
    },
  },
  {
    path: post + "/state", method: "POST", ...manage, tables: postTables,
    prepare: async (fixture) => {
      const row = await article(fixture, local);
      return { params: { postId: row.id }, body: { action: "schedule", version: row.version, at: inHours(2) } };
    },
  },
  {
    path: post + "/slug", method: "GET", ...manage,
    prepare: (fixture, records) => ({ ...own(fixture, records), query: new URLSearchParams({ title: "Synthetic article slug" }) }),
    verify: (text) => expect(JSON.parse(text).slug).toBe("synthetic-article-slug"),
  },
  {
    path: "/planner", method: "GET", ...manage,
    prepare: (fixture, records) => ({ ...own(fixture, records), query: new URLSearchParams({ from: inHours(-1), to: inHours(5) }) }),
    verify: showsLocal,
  },
  { path: "/destinations", method: "GET", ...destinations, prepare: own },
  { path: post + "/destinations", method: "GET", ...destinations, prepare: own, foreign: otherPost },
]);
