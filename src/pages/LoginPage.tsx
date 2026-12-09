import { KeyRound, Lock, MapPin, ShieldCheck, Timer } from 'lucide-react';
import { CustomerSignInForm } from '../components/CustomerSignInForm';
import { PageHeader } from '../components/PageHeader';
import { GARAGE_INFO } from '../data/garageData';

export function LoginPage() {
  return (
    <>
      <PageHeader
        eyebrow="Entebbe Central Garage · Customer Portal"
        title="Customer Sign In"
        description="Sign in securely to view your profile, registered vehicles, service requests, appointments, and repair records at Entebbe Central Garage."
        currentPageLabel="Customer Sign In"
      />

      <section className="bg-[#09090B] py-14 lg:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
            {/* Left Security Context Column */}
            <div className="space-y-6 lg:col-span-5">
              <div className="rounded-lg border border-white/10 bg-[#121216] p-6 sm:p-7">
                <p className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
                  Protected Customer Access
                </p>
                <h2 className="font-display mt-2 text-2xl font-bold text-[#F5F3EE]">
                  Secure Account Sign In
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#D6D3CD]">
                  Every sign-in is verified on the server against encrypted credentials and paired
                  with strict record isolation.
                </p>

                <ul className="mt-6 space-y-5 border-t border-white/10 pt-6 text-sm">
                  <li className="flex items-start gap-3">
                    <KeyRound
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold text-[#F5F3EE]">
                        Encrypted Server Verification
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#A8A29E]">
                        Passwords are never stored or transmitted in plain view and are checked on
                        the server using salted cryptographic hashing.
                      </p>
                    </div>
                  </li>

                  <li className="flex items-start gap-3">
                    <Timer
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold text-[#F5F3EE]">
                        Brute-Force Attempt Limiting
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#A8A29E]">
                        Repeated failed sign-in attempts are automatically throttled on the server to
                        protect customer accounts.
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
                        Private Customer Isolation
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#A8A29E]">
                        Customer accounts can only read and update their own records and remain
                        strictly separated from staff and workshop management functions.
                      </p>
                    </div>
                  </li>

                  <li className="flex items-start gap-3">
                    <Lock
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold text-[#F5F3EE]">
                        Immediate Session Revocation on Sign-Out
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#A8A29E]">
                        Signing out removes your session token on the server and clears local session
                        memory so private pages remain inaccessible afterwards.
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
                    <p className="font-semibold text-[#F5F3EE]">{GARAGE_INFO.businessName}</p>
                    <p className="mt-1 text-xs leading-relaxed text-[#A8A29E]">
                      {GARAGE_INFO.verifiedLocation}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Sign-In Card */}
            <div className="lg:col-span-7">
              <CustomerSignInForm />
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
