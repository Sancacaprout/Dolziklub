"use client";

import { useRouter } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export function AccountSignOut({ nav = false, onSignedOut }: { nav?: boolean; onSignedOut?: () => void } = {}) {
  const router = useRouter();
  const button = (
      <button
        className={nav ? "site-nav__action" : "text-link account-signout"}
        type="button"
        onClick={async () => {
          await getSupabaseBrowserClient().auth.signOut();
          onSignedOut?.();
          router.push("/connexion");
          router.refresh();
        }}
      >
        Se déconnecter
      </button>
  );
  return nav ? button : <div className="account-signout-row">{button}</div>;
}
