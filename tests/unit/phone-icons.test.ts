import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import MessageMultiple01Icon from "@hugeicons/core-free-icons/MessageMultiple01Icon";
import { describe, expect, it } from "vitest";
import { CommunitiesIcon, ConnectIcon, DiscoverIcon, EventsIcon, ForumIcon, HomeIcon } from "@/lib/phone-icons";
import { phoneAppPresentation } from "@/lib/phone-apps";

describe("the phone shell's app icons", () => {
  it("draws Home, Discover (a magnifier), Connect (a chat bubble) and Events from the one icon file", () => {
    expect(phoneAppPresentation("home").icon).toBe(HomeIcon);
    expect(phoneAppPresentation("discover").icon).toBe(DiscoverIcon);
    expect(phoneAppPresentation("connect").icon).toBe(ConnectIcon);
    expect(phoneAppPresentation("events").icon).toBe(EventsIcon);
  });

  it("distinguishes Forum (multi-message threads) from Chat (ConnectIcon) and CommunitiesIcon", () => {
    expect(ForumIcon).not.toBe(ConnectIcon);
    expect(ForumIcon).not.toBe(CommunitiesIcon);

    const forumSvg = renderToStaticMarkup(createElement(ForumIcon));
    const chatSvg = renderToStaticMarkup(createElement(ConnectIcon));
    expect(forumSvg).not.toBe(chatSvg);
    expect(forumSvg.match(/<path\b/g)?.length).toBe(MessageMultiple01Icon.length);
  });
});
