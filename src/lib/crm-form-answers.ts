import type { FormBlock } from "./crm-forms";

export type FormAnswers = Record<string, string | string[] | boolean | number | null | undefined>;
export const answerText = (value: FormAnswers[string]) => Array.isArray(value) ? value.join(", ") : value === null || value === undefined ? "" : String(value);
/** The questions a response can show: everything but the read-only texts. */
export const questions = (blocks: readonly FormBlock[]) => blocks.filter((block) => block.type !== "info");
/** One line for the list: the first thing written that is not how to reach them and not the consent. */
export function preview(blocks: readonly FormBlock[], answers: FormAnswers) {
  const block = questions(blocks).find((item) => item.type !== "consent" && !["name", "email", "phone", "firstName", "lastName"].includes(item.mapTo ?? "") && !["email", "phone"].includes(item.type) && answerText(answers[item.id]).trim());
  return block ? answerText(answers[block.id]) : "";
}
