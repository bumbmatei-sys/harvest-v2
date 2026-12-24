import { redirect } from "next/navigation";

/** The earlier first-run's last page. Old links land on Welcome, which sends a finished account Home and resumes an unfinished one. */
export default function Ready() { redirect("/welcome"); }
