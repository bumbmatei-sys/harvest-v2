"use client";
import { createContext } from "react";

/** True inside the staff side-menu shell, where a page's own frame shows only its title and content. */
export const StaffShellContext = createContext(false);

/** The phone header's Back asks the page first: a page with something open of its own cancels the event and closes it. */
export const staffBack = "harvest-staff-back";
