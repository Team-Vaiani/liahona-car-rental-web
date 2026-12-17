"use client";

import { useState } from "react";
import { content } from "@/content";

/**
 * Opens a Viber chat from a `viber://chat?number=%2B…` link. Viber has no web fallback, so if the
 * app doesn't open (not installed), the phone number is shown so the visitor can message it manually.
 */
export function ViberLink({
  label,
  href,
  className,
  children,
}: {
  label: string;
  href: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const [showFallback, setShowFallback] = useState(false);

  function handleClick(event: React.MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    // Viber Desktop opens `chat`; the phone apps only reliably handle `add` with the number without "+".
    const number = decodeURIComponent(new URL(href).searchParams.get("number") ?? "").replace("+", "");
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    let appOpened = false;
    const onLeave = () => {
      appOpened = true;
    };
    window.addEventListener("blur", onLeave);
    document.addEventListener("visibilitychange", onLeave);
    window.location.href = isMobile ? `viber://add?number=${number}` : href;
    window.setTimeout(() => {
      window.removeEventListener("blur", onLeave);
      document.removeEventListener("visibilitychange", onLeave);
      setShowFallback(!appOpened);
    }, 1500);
  }

  return (
    <>
      <a href={href} onClick={handleClick} className={className} title={label}>
        {children ?? label}
      </a>
      {showFallback && (
        <span role="status" className="mt-1 block text-xs">
          {content.ui.viberFallback(content.site.contactPhone)}
        </span>
      )}
    </>
  );
}
