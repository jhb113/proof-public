import type { ComponentPropsWithoutRef, ReactNode } from "react";

export function StitchBadge({children, tone = "neutral", className = ""}: {
  children: ReactNode;
  tone?: "neutral" | "primary" | "tertiary";
  className?: string;
}) {
  return <span className={`stitch-badge ${className}`} data-tone={tone}>{children}</span>;
}

export function StitchImage({src, alt, className = "", ...props}: ComponentPropsWithoutRef<"img">) {
  const fallback = "/project-fallback.svg";
  // Published project images can be temporary Supabase URLs.
  // eslint-disable-next-line @next/next/no-img-element
  return <img {...props} className={`stitch-image ${className}`} src={src || fallback} alt={alt ?? ""} onError={event => {
    if (event.currentTarget.getAttribute("src") !== fallback) event.currentTarget.src = fallback;
  }} />;
}

export function StitchAvatar({name, src, className = ""}: {name: string; src?: string; className?: string}) {
  return <span className={`stitch-avatar ${className}`} aria-hidden="true">
    {src ? <StitchImage src={src} alt="" /> : name.trim().slice(0, 2)}
  </span>;
}
