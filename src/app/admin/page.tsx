import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { getAdminAccess } from "@/lib/admin-access";
import { jukeboxTestModeEnabled } from "@/lib/jukebox-test-mode";
import { assistanceAllowsWrites } from "@/lib/admin-assistance";
import { AdminRecoveryRequests } from "./admin-recovery-requests";
import { pendingRecoveries, recoveryDirectory } from "@/lib/password-recovery";
import { AdminClubEmail } from "@/components/admin-club-email";
import { AdminMemberList } from "./admin-member-list";
import styles from "./admin.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Administration — DOL ZIKLUB",
  robots: { index: false, follow: false },
};

type VerifiedAccess = Extract<Awaited<ReturnType<typeof getAdminAccess>>, { status: "admin" }>;

async function MemberDirectory({ access }: { access: VerifiedAccess }) {
  const { client, actorId } = access;
  const [{ data: profiles, error }, { data: assistance, error: assistanceError }, recovery] = await Promise.all([
    client.from("member_profiles").select("id, username, display_name, role"),
    client.rpc("member_assistance_available"),
    assistanceAllowsWrites(client).then(allowed => allowed ? recoveryDirectory(actorId) : null),
  ]);
  if (error || !profiles?.some((profile) => profile.id === actorId && profile.role === "admin")) {
    return <p role="alert">Le répertoire n’a pas pu être chargé. Recharge la page pour réessayer.</p>;
  }
  const { data: avatars } = await client.from("member_public_profiles")
    .select("id, avatar_path")
    .in("id", profiles.map((profile) => profile.id));
  const avatarPaths = new Map((avatars ?? []).map((avatar) => [avatar.id, avatar.avatar_path]));
  const targets = new Set<string>(assistance?.allowed === true ? assistance.targets : []);

  return <AdminMemberList assistanceError={Boolean(assistanceError)} recoveryReady={recovery !== null} members={profiles.map((profile) => {
    const avatarPath = avatarPaths.get(profile.id);
    return {
      username: profile.username,
      name: profile.display_name,
      role: profile.role,
      canAssist: targets.has(profile.username),
      recoveryAddress: recovery && Object.hasOwn(recovery, profile.username) ? recovery[profile.username] : null,
      avatarUrl: avatarPath ? client.storage.from("member-avatars").getPublicUrl(avatarPath).data.publicUrl : null,
    };
  })} />;
}

async function RecoveryRequests({ access }: { access: VerifiedAccess }) {
  if (!await assistanceAllowsWrites(access.client)) return null;
  const entries = await pendingRecoveries(access.actorId);
  if (!entries) return null;
  return <section className={styles.panel} aria-labelledby="password-recovery-heading">
    <h2 id="password-recovery-heading">Demandes de récupération</h2>
    <AdminRecoveryRequests initial={entries} />
  </section>;
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ assistance?: string }> }) {
  const access = await getAdminAccess({ allowAssistance: true });
  if (access.status === "signed-out") redirect("/connexion");
  if (access.status === "forbidden") notFound();
  if (access.status !== "admin") {
    return <main className="page"><h1>Accès indisponible</h1><p role="alert">La vérification de ton accès a échoué. Recharge la page pour réessayer.</p></main>;
  }

  return <main className={`page ${styles.page}`}>
    <header className={styles.heading}>
      <p className="eyebrow">ESPACE PRIVÉ</p>
      <h1>Administration <em>du club.</em></h1>
      <Link className="button" href="/tableur?preparer=1">Préparer les tirages</Link>
    </header>
    <section className={styles.panel} aria-labelledby="member-assistance-title">
      <h2 id="member-assistance-title">Assistance compte membre</h2>
      <p className={styles.notice}>La consultation en lecture seule demande une connexion récente et dure 15 minutes par défaut. Le motif et la consultation sont journalisés.</p>
      {(await searchParams).assistance === "unavailable" ? <p role="status">La session d’assistance est terminée ou indisponible.</p> : null}
      <Suspense fallback={<p role="status">Chargement des membres…</p>}>
        <MemberDirectory access={access} />
      </Suspense>
    </section>
    <Suspense fallback={null}><RecoveryRequests access={access} /></Suspense>
    <section className={styles.panel} aria-labelledby="admin-jukebox">
      <h2 id="admin-jukebox">Le Jukebox</h2>
      <p className={styles.notice}>Consulte la programmation, les archives et les envois. Gère les propositions et les verdicts signalés.</p>
      <div className="hero__actions flex-wrap">
        <Link className="button" href="/admin/jukebox">Gérer le Jukebox</Link>
        {jukeboxTestModeEnabled && <Link className="button button--dark" href="/admin/jukebox/test">Mode test du Jukebox</Link>}
      </div>
    </section>
    <AdminClubEmail />
  </main>;
}
