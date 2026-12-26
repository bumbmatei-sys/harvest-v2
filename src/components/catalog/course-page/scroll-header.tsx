/** Harvest-owned: the phone's header band once the course page is scrolled (approved drawing, "Course page, further down"), in the shared grey band with the rounded curve (globals.css, `phone-header-curve`). No kit code. */
"use client";
import { useEffect, useRef, useState } from "react";
import { CourseBackButton, CourseShareButton } from "./share-button";

export function ScrollHeader({ title, back, share, shareTitle, link, fallback }: { title: string; back: string; share: string; shareTitle: string; link: string; fallback: string }) {
  const [shown, setShown] = useState(false);
  // Where the page starts: how far that has gone up says how far the person has scrolled, whether the window or a box of the app does the scrolling.
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const read = () => setShown(-(mark.current?.getBoundingClientRect().top ?? 0) > 232);
    read();
    // Capture: a box's scroll does not bubble.
    document.addEventListener("scroll", read, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", read, { capture: true });
  }, []);
  return <><span ref={mark} aria-hidden="true" className="absolute" data-scroll-mark="" />{shown && <div className="phone-header-curve fixed inset-x-0 top-0 z-30 flex items-center gap-3 bg-background/95 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-2 backdrop-blur-md lg:hidden" data-course-header="">
    <CourseBackButton label={back} fallback={fallback} />
    <p className="min-w-0 flex-1 truncate text-center font-semibold">{title}</p>
    <CourseShareButton round link={link} title={shareTitle} label={share} />
  </div>}</>;
}
