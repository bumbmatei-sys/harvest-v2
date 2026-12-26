"use client";
import { createContext } from "react";

/** True inside the staff side-menu shell, where a page's own frame shows only its title and content. */
export const StaffShellContext = createContext(false);
