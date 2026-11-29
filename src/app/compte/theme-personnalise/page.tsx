import { permanentRedirect } from "next/navigation";

export default function RetiredCustomThemePage() {
  permanentRedirect("/compte#themes");
}
