import Link from "next/link";
import { clubMemberAccess } from "@/lib/club-email/server";
import { wrappedCalendar, wrappedEnabled, wrappedFirstEdition, wrappedParisDay } from "@/lib/wrapped-calendar";
import { AccountPanel } from "@/components/auth/account-panel";
import { BadgeCollection } from "@/components/auth/badge-collection";
import { AccountSignOut } from "@/components/auth/account-signout";
import { ProfilePersonalization } from "@/components/auth/profile-personalization";
import { ClubEmailPreferences } from "@/components/auth/club-email-preferences";

export const metadata = { title: "Mon compte — DOL ZIKLUB" };

export default async function AccountPage() {
  const now=new Date(), year=Number(wrappedParisDay(now).slice(0,4));
  const latest=wrappedCalendar(year,now).phase==="open"?year:year-1;
  const archive=wrappedEnabled()&&latest>=wrappedFirstEdition&&await clubMemberAccess().catch(()=>null);
  return (
    <main className="page auth-page account-settings-page">
      <AccountPanel />
      <ProfilePersonalization />
      <BadgeCollection />
      {archive&&<p><Link className="text-link" href={`/wrapped/${latest}`}>Mes éditions DOL WRAPPED</Link></p>}
      <AccountSignOut />
      <div id="notifications-email">
        <ClubEmailPreferences />
      </div>
    </main>
  );
}
