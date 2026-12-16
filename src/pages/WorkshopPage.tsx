import { PageHeader } from '../components/PageHeader';
import { WorkshopPortal } from '../components/WorkshopPortal';
import { useAuth } from '../context/AuthContext';

export function WorkshopPage() {
  const { session, forceClearExpiredSession, signOut, updateStaffSessionCredentials } = useAuth();

  if (!session?.staffUser) {
    return null;
  }

  return (
    <>
      <PageHeader
        eyebrow="Entebbe Central Garage · Workshop Operations"
        title="Workshop Management Portal"
        description="Role-protected operations workbench for workshop administrators, managers, and assigned mechanics."
        currentPageLabel="Workshop Portal"
      />

      <section className="bg-[#09090B] py-12 lg:py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <WorkshopPortal
            token={session.token}
            staffUser={session.staffUser}
            onSignedOut={signOut}
            onSessionExpired={forceClearExpiredSession}
            onStaffCredentialsUpdated={updateStaffSessionCredentials}
          />
        </div>
      </section>
    </>
  );
}
