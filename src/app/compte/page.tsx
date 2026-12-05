import { AccountPanel } from "@/components/auth/account-panel";
import { BadgeCollection } from "@/components/auth/badge-collection";
import { AccountSignOut } from "@/components/auth/account-signout";
import { DolCursorSettings } from "@/components/dol-cursor";
import { RatingAccessibilitySettings } from "@/components/rating-accessibility";
import { ProfilePersonalization } from "@/components/auth/profile-personalization";
import { ClubEmailPreferences } from "@/components/auth/club-email-preferences";

export const metadata = { title: "Mon compte — DOL ZIKLUB" };

export default function AccountPage() {
  return (
    <main className="page auth-page account-settings-page">
      <AccountPanel />
      <ProfilePersonalization />
      <DolCursorSettings />
      <RatingAccessibilitySettings />
      <BadgeCollection />
      <AccountSignOut />
      <div id="notifications-email">
        <ClubEmailPreferences />
      </div>
    </main>
  );
}
