import { AccountPanel } from "@/components/auth/account-panel";
import { BadgeCollection } from "@/components/auth/badge-collection";
import { AccountSignOut } from "@/components/auth/account-signout";
import { ProfileDisplayPreferences } from "@/components/dol-cursor";
import { ProfilePersonalization } from "@/components/auth/profile-personalization";
import { ClubEmailPreferences } from "@/components/auth/club-email-preferences";

export const metadata = { title: "Mon compte — DOL ZIKLUB" };

export default function AccountPage() {
  return (
    <main className="page auth-page account-settings-page">
      <AccountPanel />
      <ProfilePersonalization />
      <BadgeCollection />
      <AccountSignOut />
      <div id="notifications-email">
        <ClubEmailPreferences />
      </div>
      <ProfileDisplayPreferences />
    </main>
  );
}
