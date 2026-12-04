import { Instagram, Linkedin } from "lucide-react";

export function PlatformIcon({ platform, className = "h-4 w-4" }: { platform: "instagram" | "linkedin" | "x"; className?: string }) {
  if (platform === "instagram") return <Instagram className={className} aria-hidden="true" />;
  if (platform === "linkedin") return <Linkedin className={className} aria-hidden="true" />;
  return <svg viewBox="0 0 24 24" className={className} role="img" aria-label="X"><path fill="currentColor" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24h-6.657l-5.214-6.817-5.968 6.817H1.681l7.73-8.835L1.255 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z" /></svg>;
}
