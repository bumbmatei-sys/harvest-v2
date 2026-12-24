import { choiceArt, landscape, personalArt, tourArt, type ChoiceArt, type PersonalArt, type TourArt } from "./art";

export type Picture = { tour: TourArt } | { personal: PersonalArt } | { choice: ChoiceArt };

/**
 * The picture of one step, the founder's approved drawing: a calm landscape over the whole top and one picture on it, which is always shown whole. Decorative.
 * The markup is made from constants in `art.ts` only.
 */
export function StepPicture({ picture }: { picture: Picture }) {
  const made = "tour" in picture ? tourArt(picture.tour) : "personal" in picture ? personalArt(picture.personal) : choiceArt(picture.choice);
  // The drawing's own frames: the tour's picture above a sheet that starts at 560, a choice's above one that starts at 368.
  const frame = "choice" in picture ? { land: 420, art: 368, down: 64 } : { land: 600, art: 560, down: 28 };
  return <div className="ob-art" aria-hidden="true" data-picture={Object.values(picture)[0]} key={Object.values(picture)[0]}>
    <svg className="ob-land" viewBox={`0 0 390 ${frame.land}`} preserveAspectRatio="xMidYMin slice" dangerouslySetInnerHTML={{ __html: landscape(made.palette, frame.land) }} />
    <svg className="ob-scene" viewBox={`0 0 390 ${frame.art}`} preserveAspectRatio="xMidYMin meet" dangerouslySetInnerHTML={{ __html: made.art.replace("</defs>", `</defs><g transform="translate(0 ${frame.down})">`) + "</g>" }} />
  </div>;
}
