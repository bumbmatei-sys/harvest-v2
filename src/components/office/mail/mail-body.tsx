"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Ellipsis, ImageOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Message } from "@/lib/office/mail";

/** Plain text: what is quoted at the end ("> " lines, or everything after "On … wrote:") folds away. */
export function splitQuoted(body: string) {
  const lines = body.split("\n");
  let at = lines.findIndex((line, index) => index > 0 && (/^On .+wrote:\s*$/.test(line) || (line.startsWith(">") && lines.slice(index).every((rest) => !rest.trim() || rest.startsWith(">")))));
  if (at < 0) at = lines.length;
  return { text: lines.slice(0, at).join("\n").trimEnd(), quoted: lines.slice(at).join("\n").trim() };
}

/**
 * One message's content. HTML arrives already rebuilt by the server and is drawn in a sandboxed frame that runs no script and may load nothing but
 * inline pictures; remote pictures stay blocked until the reader asks, for this message only.
 */
export function MailBody({ message }: { message: Message }) {
  const t = useTranslations("OfficeMail.thread");
  const [pictures, setPictures] = useState(false), [quoted, setQuoted] = useState(false), [height, setHeight] = useState(120);
  const box = useRef<HTMLDivElement>(null), theme = useRef<MutationObserver | null>(null);
  useEffect(() => () => theme.current?.disconnect(), []);
  if (message.bodyUnavailable) return <p className="text-sm text-muted-foreground" data-testid="body-unavailable">{t("noText")}</p>;
  if (!message.html) {
    const parts = splitQuoted(message.body);
    return <div data-testid="message-body">
      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{parts.text}</p>
      {parts.quoted && <>
        <Button type="button" variant="ghost" size="responsive" className="mt-1 text-muted-foreground" aria-expanded={quoted} aria-label={t("quoted")} onClick={() => setQuoted(!quoted)}><Ellipsis aria-hidden="true" /></Button>
        {quoted && <p className="whitespace-pre-wrap break-words border-s-2 ps-3 text-sm text-muted-foreground">{parts.quoted}</p>}
      </>}
    </div>;
  }
  const html = pictures ? message.html.replaceAll(" data-remote-src=\"", " src=\"") : message.html;
  function frame(node: HTMLIFrameElement | null) {
    const inside = node?.contentDocument?.body;
    if (!node || !inside) return;
    // The mail takes the app's own colours, so it reads in both themes, also when the theme changes while it is open. A frame whose colour scheme
    // differs from the page's is painted opaque white, so the scheme follows too.
    const paint = () => {
      if (!box.current) return;
      const look = getComputedStyle(box.current);
      inside.ownerDocument.documentElement.style.colorScheme = look.colorScheme;
      inside.style.color = look.color; inside.style.fontFamily = look.fontFamily;
    };
    paint();
    theme.current?.disconnect();
    theme.current = new MutationObserver(paint);
    theme.current.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
    const measure = () => setHeight(Math.min(4000, Math.ceil(inside.getBoundingClientRect().height) + 4));
    measure();
    new ResizeObserver(measure).observe(inside);
    inside.addEventListener("toggle", measure, true);
  }
  const source = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:${pictures ? " https:" : ""}"><meta name="referrer" content="no-referrer"><style>html,body{margin:0;padding:0;background:transparent}body{font-size:14px;line-height:1.6;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%}a{color:inherit;text-decoration:underline}p{margin:0 0 .75em}blockquote{margin:0;padding-inline-start:12px;border-inline-start:2px solid gray;opacity:.75}summary{cursor:pointer;min-height:44px;display:flex;align-items:center;list-style:none;opacity:.6}</style></head><body>${html}</body></html>`;
  return <div ref={box} data-testid="message-body" data-pictures={pictures ? "shown" : "blocked"}>
    {message.remoteImages && !pictures && <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <ImageOff className="size-4" aria-hidden="true" /><span>{t("picturesBlocked")}</span>
      <Button type="button" variant="outline" size="responsive" onClick={() => setPictures(true)} data-testid="show-pictures">{t("showPictures")}</Button></div>}
    <iframe key={String(pictures)} title={t("content")} sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" srcDoc={source} onLoad={(event) => frame(event.currentTarget)}
      className="block w-full border-0" style={{ height }} />
  </div>;
}
