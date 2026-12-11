import { CustomerPortal } from '../components/CustomerPortal';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../context/AuthContext';

export function DashboardPage() {
  const { session, signOut, updateSessionCustomer, forceClearExpiredSession } = useAuth();

  // Route guard in AuthProvider prevents unauthenticated rendering and redirects to /login or /workshop
  if (!session?.customer) {
    return null;
  }

  return (
    <>
      <PageHeader
        eyebrow="Entebbe Central Garage · Private Account"
        title="Customer Dashboard"
        description="Manage your profile, registered vehicles, service requests, appointments, and repair records in one private workspace."
        currentPageLabel="Customer Dashboard"
      />

      <section className="bg-[#09090B] py-14 lg:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <CustomerPortal
            token={session.token}
            initialCustomer={session.customer}
            onSignedOut={signOut}
            onSessionExpired={forceClearExpiredSession}
            onProfileSynced={updateSessionCustomer}
          />
        </div>
      </section>
    </>
  );
}
