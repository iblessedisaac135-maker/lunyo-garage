import { Clock, KeyRound, MapPin, Phone, ShieldCheck } from 'lucide-react';
import { CustomerPortal } from '../components/CustomerPortal';
import { CustomerSignUpForm } from '../components/CustomerSignUpForm';
import { PageHeader } from '../components/PageHeader';
import { WorkshopPortal } from '../components/WorkshopPortal';
import { useAuth } from '../context/AuthContext';

export function RegisterPage() {
  const {
    session,
    establishSession,
    signOut,
    updateSessionCustomer,
    updateStaffSessionCredentials,
    forceClearExpiredSession,
  } = useAuth();

  return (
    <>
      <PageHeader
        eyebrow="Entebbe Central Garage · Customer Registration"
        title="Customer Account & Private Portal"
        description="Create your Entebbe Central Garage customer account near Kambarage / Nyerere Barracks in Lunyo, Entebbe, Uganda. Your contact details, vehicles, and repair history stay locked strictly to your personal account."
        currentPageLabel="Customer Sign-Up"
      />

      <section className="bg-[#09090B] py-14 lg:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          {session?.customer ? (
            <CustomerPortal
              token={session.token}
              initialCustomer={session.customer}
              onSignedOut={signOut}
              onSessionExpired={forceClearExpiredSession}
              onProfileSynced={updateSessionCustomer}
            />
          ) : session?.staffUser ? (
            <WorkshopPortal
              token={session.token}
              staffUser={session.staffUser}
              onSignedOut={signOut}
              onSessionExpired={forceClearExpiredSession}
              onStaffCredentialsUpdated={updateStaffSessionCredentials}
            />
          ) : (
            <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
              {/* Left Executive Context Column */}
              <div className="space-y-6 lg:col-span-5">
                <div className="rounded-lg border border-white/10 bg-[#121216] p-6 sm:p-7">
                  <p className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
                    Entebbe Central Garage · Entebbe, Uganda
                  </p>
                  <h2 className="font-display mt-2 text-2xl font-bold text-[#F5F3EE]">
                    Private Customer Registration
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-[#D6D3CD]">
                    Sign up once to keep your vehicles, service requests, appointments, and repair
                    history organized under your own verified phone number and email address.
                  </p>

                  <ul className="mt-6 space-y-5 border-t border-white/10 pt-6 text-sm">
                    <li className="flex items-start gap-3">
                      <Phone
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="font-semibold text-[#F5F3EE]">
                          Ugandan &amp; International Phone Matching
                        </p>
                        <p className="mt-0.5 text-xs leading-relaxed text-[#A8A29E]">
                          Whether you enter <span className="font-mono">0772123456</span>,{' '}
                          <span className="font-mono">+256772123456</span>, or an international
                          number like <span className="font-mono">+447700900123</span>, formats
                          normalize to one account to prevent duplicates.
                        </p>
                      </div>
                    </li>

                    <li className="flex items-start gap-3">
                      <KeyRound
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="font-semibold text-[#F5F3EE]">
                          Encrypted Password &amp; Customer Role Lock
                        </p>
                        <p className="mt-0.5 text-xs leading-relaxed text-[#A8A29E]">
                          Passwords are checked for strength and hashed securely on the server.
                          Every new sign-up is locked strictly as a Customer account.
                        </p>
                      </div>
                    </li>

                    <li className="flex items-start gap-3">
                      <ShieldCheck
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="font-semibold text-[#F5F3EE]">
                          Strict Account Privacy Isolation
                        </p>
                        <p className="mt-0.5 text-xs leading-relaxed text-[#A8A29E]">
                          Every profile, vehicle, and repair record is locked to your account ID so
                          only you can view or update your own details.
                        </p>
                      </div>
                    </li>

                    <li className="flex items-start gap-3">
                      <Clock
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="font-semibold text-[#F5F3EE]">
                          East Africa Time (EAT) Recording
                        </p>
                        <p className="mt-0.5 text-xs leading-relaxed text-[#A8A29E]">
                          Sign-ups and account updates are timestamped accurately in Uganda time
                          (EAT, UTC+3).
                        </p>
                      </div>
                    </li>
                  </ul>
                </div>

                <div className="rounded-lg border border-white/10 bg-[#121216] p-6">
                  <div className="flex items-start gap-3">
                    <MapPin
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]"
                      aria-hidden="true"
                    />
                    <div className="text-sm">
                      <p className="font-semibold text-[#F5F3EE]">
                        Entebbe Central Garage Location
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[#A8A29E]">
                        Lunyo, Entebbe, Uganda (near Kambarage / Nyerere Barracks)
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Sign-Up / Sign-In Form Card */}
              <div className="lg:col-span-7">
                <CustomerSignUpForm
                  onAuthenticated={(token, customer) => establishSession(token, customer)}
                />
              </div>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
