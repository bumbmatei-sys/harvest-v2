"use client";
import { createContext, useContext } from "react";

const Menu = createContext(false);
export const UnifiedMenuProvider = Menu.Provider;

/**
 * Whether this page has the unified phone menu, as the server already knows it. For what is drawn inside phone-only blocks (the stylesheet
 * chooses the width there), so the first paint is the ready page: no other search, chips or buttons are drawn first and swapped under a finger.
 */
export const useUnifiedMenu = () => useContext(Menu);
