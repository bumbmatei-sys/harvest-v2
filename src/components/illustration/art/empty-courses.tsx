import { paper, gold } from "./shared";

/** An open book with lines of text and a gold bookmark ribbon. */
export function EmptyCourses() {
  return <>
    <path d="M60 40 C52 34 40 33 26 35 V83 C40 81 52 82 60 88 Z" style={paper} />
    <path d="M60 40 C68 34 80 33 94 35 V83 C80 81 68 82 60 88 Z" style={paper} />
    <path d="M60 40 V88" />
    <path d="M34 47 C40 46 46 46 52 48 M34 56 C40 55 46 55 52 57 M34 65 C40 64 44 64 48 65" />
    <path d="M68 48 C72 46 76 46 80 46 M68 57 C74 55 80 55 86 55 M68 66 C74 64 80 64 86 64" />
    <path d="M78 34.5 H86 V58 L82 54 L78 58 Z" style={gold} />
  </>;
}
