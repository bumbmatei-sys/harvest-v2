import { paper, gold, Ground, dropPath } from "./shared";

/** A watering can over a young sprout; a gold drop falls between them. */
export function CoverVolunteer() {
  return <>
    <g transform="translate(-5 0)">
      <Ground y={90} from={24} to={100} />
      <path d="M42 58 C42 44 62 44 62 58" />
      <path d="M34 58 H68 V86 a4 4 0 0 1 -4 4 H38 a4 4 0 0 1 -4 -4 Z" style={paper} />
      <path d="M68 70 L84 54" />
      <path d="M80.5 51 L86 56 M82 49.5 L87.5 54.5" />
      <path d={dropPath(88, 60, 3.4)} style={gold} />
      <path d="M90 90 V76" />
      <path d="M90 80 C84 80 81 76 81 71 C86 71 90 74 90 80 Z" style={paper} />
      <path d="M90 77 C90 71 93 68 99 68 C99 73 96 77 90 77 Z" style={paper} />
    </g>
  </>;
}
