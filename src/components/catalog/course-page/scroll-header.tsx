/** Harvest-owned: the phone's header band once the course page is scrolled (approved drawing, "Course page, further down"), in the shared grey band with the rounded curve (globals.css, `phone-header-curve`). No kit code. */
"use client";
import { useEffect, useState } from "react";
import { CourseBackButton, CourseShareButton } from "./share-button";

export function ScrollHeader({ title, back, share, shareTitle, link, fallback }: { title: string; back: string; share: string; shareTitle: string; link: string; fallback: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const read = () => setShown(window.scrollY > 232);
    read();
    window.addEventListener("scroll", read, { passive: true });
    return () => window.removeEventListener("scroll", read);
  }, []);
  if (!shown) return null;
  return <div className="phone-header-curve fixed inset-x-0 top-0 z-30 flex items-center gap-3 bg-background/95 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-2 backdrop-blur-md lg:hidden" data-course-header="">
    <CourseBackButton label={back} fallback={fallback} />
    <p className="min-w-0 flex-1 truncate text-center font-semibold">{title}</p>
    <CourseShareButton round link={link} title={shareTitle} label={share} />
  </div>;
}
