import { useEffect, useState } from "react";

// Narrow phones, including wide landscape phones with a short touch viewport.
// Used for compact note typography; overlay motion is identical at every size.
export const PHONE_NOTES_QUERY = "(max-width: 767px), (max-height: 520px) and (pointer: coarse)";
export function usePhoneNotes() {
  const [phone, setPhone] = useState(() => typeof window.matchMedia === "function" && window.matchMedia(PHONE_NOTES_QUERY).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return undefined;
    const media = window.matchMedia(PHONE_NOTES_QUERY);
    const update = () => setPhone(media.matches);
    update();
    if (media.addEventListener) media.addEventListener("change", update);
    else media.addListener(update); // Android 6-era matchMedia
    return () => {
      if (media.removeEventListener) media.removeEventListener("change", update);
      else media.removeListener(update);
    };
  }, []);
  return phone;
}
