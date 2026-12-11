import type { MyCourse } from "@/server/free-catalog";

export type { MyCourse };

/** Where a course on My learning continues: the next lesson not yet done, or the course's first page when every lesson is done. */
export const continueHref = (course: Pick<MyCourse, "slug" | "nextLesson">) =>
  `/courses/${encodeURIComponent(course.slug)}/learn${course.nextLesson ? `?lesson=${course.nextLesson}` : ""}`;

/** A course's state on My learning, from the caller's own counts. */
export const courseState = (course: Pick<MyCourse, "lessons" | "completed">) =>
  course.lessons > 0 && course.completed >= course.lessons ? "completed" : course.completed > 0 ? "inProgress" : "notStarted";
