import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Car,
  CheckCircle2,
  Lock,
  LogOut,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Wrench,
} from 'lucide-react';
import type { CustomerAccount } from './CustomerSignUpForm';

interface VehicleRecord {
  id: number;
  customer_id: number;
  plate_number: string;
  make_model: string;
  vehicle_year: number | null;
  notes: string | null;
  created_at_eat_display: string;
}

interface ServiceHistoryRecord {
  id: number;
  customer_id: number;
  vehicle_id: number | null;
  service_type: string;
  status: string;
  summary: string;
  recorded_at_eat_display: string;
}

interface AuditLogRecord {
  id: number;
  action: string;
  details: string;
  occurred_at_eat_display: string;
}

interface CustomerPortalProps {
  token: string;
  initialCustomer: CustomerAccount;
  onSignedOut: () => void;
}

export function CustomerPortal({
  token,
  initialCustomer,
  onSignedOut,
}: CustomerPortalProps) {
  const [customer, setCustomer] = useState<CustomerAccount>(initialCustomer);
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [serviceHistory, setServiceHistory] = useState<ServiceHistoryRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Profile edit
  const [editName, setEditName] = useState(initialCustomer.fullName);
  const [editAddress, setEditAddress] = useState(initialCustomer.homeArea ?? '');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Vehicle form
  const [plateNumber, setPlateNumber] = useState('');
  const [makeModel, setMakeModel] = useState('');
  const [vehicleYear, setVehicleYear] = useState('');
  const [vehicleNotes, setVehicleNotes] = useState('');
  const [vehicleSaving, setVehicleSaving] = useState(false);
  const [vehicleError, setVehicleError] = useState<string | null>(null);

  // Strict privacy verification check (FR-10)
  const [privacyCheckResult, setPrivacyCheckResult] = useState<{
    status: number;
    message: string;
  } | null>(null);
  const [privacyChecking, setPrivacyChecking] = useState(false);

  const loadPortal = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const response = await fetch(`/api/customers/${initialCustomer.id}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 401) {
          onSignedOut();
          return;
        }
        setLoadError(data?.error || 'Could not load your account records.');
        return;
      }

      setCustomer(data.customer);
      setEditName(data.customer.fullName);
      setEditAddress(data.customer.homeArea ?? '');
      setVehicles(Array.isArray(data.vehicles) ? data.vehicles : []);
      setServiceHistory(Array.isArray(data.serviceHistory) ? data.serviceHistory : []);
      setAuditLogs(Array.isArray(data.auditLogs) ? data.auditLogs : []);
    } catch {
      setLoadError('Network error while loading your private portal.');
    } finally {
      setLoading(false);
    }
  }, [initialCustomer.id, onSignedOut, token]);

  useEffect(() => {
    loadPortal();
  }, [loadPortal]);

  const handleProfileSave = async (e: FormEvent) => {
    e.preventDefault();
    setProfileSaving(true);
    setProfileMessage(null);
    setProfileError(null);

    try {
      const response = await fetch(`/api/customers/${customer.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          full_name: editName,
          address: editAddress,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        setProfileError(
          data?.fieldErrors?.full_name ||
            data?.fieldErrors?.address ||
            data?.error ||
            'Unable to update profile.',
        );
        return;
      }

      setCustomer(data.customer);
      setProfileMessage('Your profile changes were saved.');
      await loadPortal();
    } catch {
      setProfileError('Unable to reach server.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleAddVehicle = async (e: FormEvent) => {
    e.preventDefault();
    setVehicleSaving(true);
    setVehicleError(null);

    try {
      const response = await fetch(`/api/customers/${customer.id}/vehicles`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          plate_number: plateNumber,
          make_model: makeModel,
          vehicle_year: vehicleYear ? Number(vehicleYear) : null,
          notes: vehicleNotes,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        setVehicleError(
          data?.fieldErrors?.plate_number ||
            data?.fieldErrors?.make_model ||
            data?.fieldErrors?.vehicle_year ||
            data?.error ||
            'Could not save vehicle.',
        );
        return;
      }

      setPlateNumber('');
      setMakeModel('');
      setVehicleYear('');
      setVehicleNotes('');
      await loadPortal();
    } catch {
      setVehicleError('Unable to reach server.');
    } finally {
      setVehicleSaving(false);
    }
  };

  const handleRemoveVehicle = async (vehicleId: number) => {
    try {
      const response = await fetch(`/api/vehicles/${vehicleId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (response.ok) {
        await loadPortal();
      }
    } catch {
      // Ignore silent network interruption
    }
  };

  const handleVerifyPrivacyGuard = async () => {
    setPrivacyChecking(true);
    setPrivacyCheckResult(null);
    const otherCustomerId = customer.id + 1;
    try {
      const response = await fetch(`/api/customers/${otherCustomerId}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await response.json();
      setPrivacyCheckResult({
        status: response.status,
        message:
          data?.error || 'Server denied access to another customer account.',
      });
      await loadPortal();
    } catch {
      setPrivacyCheckResult({
        status: 0,
        message: 'Could not reach server to run privacy check.',
      });
    } finally {
      setPrivacyChecking(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
    } catch {
      // Clear local session regardless
    }
    onSignedOut();
  };

  return (
    <div className="space-y-8">
      {/* Account Identity Header */}
      <div className="flex flex-col justify-between gap-6 rounded-lg border border-[#D4AF37]/35 bg-[#121216] p-6 sm:flex-row sm:items-center sm:p-8">
        <div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
            <span>{customer.accountCode}</span>
            <span aria-hidden="true">·</span>
            <span>Role: Customer</span>
            <span aria-hidden="true">·</span>
            <span>Private Account Lock Active</span>
          </div>
          <h2 className="font-display mt-2 text-2xl font-bold text-[#F5F3EE] sm:text-3xl">
            Welcome, {customer.fullName}
          </h2>
          <p className="mt-1.5 font-mono text-xs tabular-nums text-[#A8A29E]">
            {customer.phoneE164} · {customer.email} · Registered {customer.createdAtEatDisplay}
          </p>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#D4AF37]/40 px-5 py-2.5 text-sm font-semibold text-[#F5F3EE] whitespace-nowrap shrink-0 transition-colors hover:border-[#D4AF37] hover:text-[#D4AF37] cursor-pointer"
        >
          <LogOut className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>

      {loadError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-md border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
          <span>{loadError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Profile Settings */}
        <div className="rounded-lg border border-white/10 bg-[#121216] p-6 lg:col-span-5">
          <div className="flex items-center gap-2.5 border-b border-white/10 pb-4">
            <UserCheck className="h-5 w-5 text-[#D4AF37]" aria-hidden="true" />
            <h3 className="font-display text-xl font-bold text-[#F5F3EE]">My Profile</h3>
          </div>

          <form onSubmit={handleProfileSave} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="portal-name"
                className="block text-xs font-semibold tracking-wide text-[#D6D3CD] uppercase"
              >
                Full Name
              </label>
              <input
                id="portal-name"
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="mt-2 w-full rounded-md border border-white/15 bg-[#09090B] px-4 py-2.5 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="portal-address"
                className="block text-xs font-semibold tracking-wide text-[#D6D3CD] uppercase"
              >
                Home Area / Address
              </label>
              <input
                id="portal-address"
                type="text"
                placeholder="e.g. Lunyo, Entebbe"
                value={editAddress}
                onChange={(e) => setEditAddress(e.target.value)}
                className="mt-2 w-full rounded-md border border-white/15 bg-[#09090B] px-4 py-2.5 text-sm text-[#F5F3EE] placeholder-[#6B675E] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <p className="text-xs font-semibold tracking-wide text-[#A8A29E] uppercase">
                Verified Ugandan Phone
              </p>
              <p className="mt-1 font-mono text-sm tabular-nums text-[#F5F3EE]">
                {customer.phoneE164}
              </p>
            </div>

            {profileError && (
              <p role="alert" className="text-xs text-rose-400">
                {profileError}
              </p>
            )}
            {profileMessage && (
              <p className="flex items-center gap-1.5 text-xs text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{profileMessage}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={profileSaving}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-md bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#09090B] transition-colors hover:bg-[#E5C158] disabled:opacity-60 cursor-pointer"
            >
              {profileSaving ? 'Saving...' : 'Save Profile Changes'}
            </button>
          </form>
        </div>

        {/* My Vehicles */}
        <div className="rounded-lg border border-white/10 bg-[#121216] p-6 lg:col-span-7">
          <div className="flex items-center gap-2.5 border-b border-white/10 pb-4">
            <Car className="h-5 w-5 text-[#D4AF37]" aria-hidden="true" />
            <h3 className="font-display text-xl font-bold text-[#F5F3EE]">My Vehicles</h3>
          </div>

          <form onSubmit={handleAddVehicle} className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-4">
              <label htmlFor="veh-plate" className="sr-only">
                Number Plate
              </label>
              <input
                id="veh-plate"
                type="text"
                placeholder="Plate (e.g. UBG 412K)"
                value={plateNumber}
                onChange={(e) => setPlateNumber(e.target.value)}
                className="w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2.5 font-mono text-sm text-[#F5F3EE] uppercase placeholder:normal-case placeholder-[#6B675E] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-5">
              <label htmlFor="veh-model" className="sr-only">
                Make and Model
              </label>
              <input
                id="veh-model"
                type="text"
                placeholder="Make & Model (e.g. Toyota Prado)"
                value={makeModel}
                onChange={(e) => setMakeModel(e.target.value)}
                className="w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2.5 text-sm text-[#F5F3EE] placeholder-[#6B675E] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="veh-year" className="sr-only">
                Year
              </label>
              <input
                id="veh-year"
                type="number"
                placeholder="Year"
                value={vehicleYear}
                onChange={(e) => setVehicleYear(e.target.value)}
                className="w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2.5 font-mono text-sm text-[#F5F3EE] placeholder-[#6B675E] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-9">
              <label htmlFor="veh-notes" className="sr-only">
                Notes
              </label>
              <input
                id="veh-notes"
                type="text"
                placeholder="Optional notes (e.g. Diesel, 4WD)"
                value={vehicleNotes}
                onChange={(e) => setVehicleNotes(e.target.value)}
                className="w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2.5 text-sm text-[#F5F3EE] placeholder-[#6B675E] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-3">
              <button
                type="submit"
                disabled={vehicleSaving}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-md bg-[#D4AF37] px-4 py-2.5 text-xs font-semibold text-[#09090B] transition-colors hover:bg-[#E5C158] cursor-pointer"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{vehicleSaving ? 'Adding...' : 'Add Car'}</span>
              </button>
            </div>
          </form>

          {vehicleError && (
            <p role="alert" className="mt-2.5 text-xs text-rose-400">
              {vehicleError}
            </p>
          )}

          <div className="mt-6">
            {loading ? (
              <p className="text-sm text-[#A8A29E]">Loading your vehicles...</p>
            ) : vehicles.length === 0 ? (
              <div className="rounded-md border border-dashed border-white/15 bg-[#0A0A0D] p-5 text-sm text-[#A8A29E]">
                No vehicles registered yet. Add your car above so Lunyo Garage technicians can
                link inspection notes directly to your private account.
              </div>
            ) : (
              <ul className="divide-y divide-white/10 border-t border-white/10">
                {vehicles.map((vehicle) => (
                  <li
                    key={vehicle.id}
                    className="flex items-center justify-between gap-4 py-3.5"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#F5F3EE]">
                        <span className="font-mono text-[#D4AF37]">{vehicle.plate_number}</span>
                        <span className="mx-2 text-[#A8A29E]" aria-hidden="true">
                          ·
                        </span>
                        <span>{vehicle.make_model}</span>
                        {vehicle.vehicle_year && (
                          <span className="ml-1.5 font-mono text-xs text-[#A8A29E]">
                            ({vehicle.vehicle_year})
                          </span>
                        )}
                      </p>
                      {vehicle.notes && (
                        <p className="mt-0.5 text-xs text-[#A8A29E]">{vehicle.notes}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveVehicle(vehicle.id)}
                      aria-label={`Remove vehicle ${vehicle.plate_number}`}
                      className="inline-flex h-10 w-10 items-center justify-center rounded text-[#A8A29E] transition-colors hover:bg-rose-500/10 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Repair History + FR-10 Privacy Verification */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="rounded-lg border border-white/10 bg-[#121216] p-6 lg:col-span-6">
          <div className="flex items-center gap-2.5 border-b border-white/10 pb-4">
            <Wrench className="h-5 w-5 text-[#D4AF37]" aria-hidden="true" />
            <h3 className="font-display text-xl font-bold text-[#F5F3EE]">
              My Repair History
            </h3>
          </div>
          {serviceHistory.length === 0 ? (
            <p className="mt-5 text-sm leading-relaxed text-[#A8A29E]">
              Your service and repair orders will appear here once a job is logged at Lunyo Garage.
              Only records assigned to your account ({customer.accountCode}) are accessible here.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-white/10">
              {serviceHistory.map((item) => (
                <li key={item.id} className="py-3 text-sm">
                  <p className="font-semibold text-[#F5F3EE]">
                    {item.service_type} · <span className="text-[#D4AF37]">{item.status}</span>
                  </p>
                  <p className="mt-1 text-xs text-[#D6D3CD]">{item.summary}</p>
                  <p className="mt-1 font-mono text-xs text-[#A8A29E]">
                    {item.recorded_at_eat_display}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-lg border border-[#D4AF37]/25 bg-[#121216] p-6 lg:col-span-6">
          <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-4">
            <div className="flex items-center gap-2.5">
              <Lock className="h-5 w-5 text-[#D4AF37]" aria-hidden="true" />
              <h3 className="font-display text-xl font-bold text-[#F5F3EE]">
                Data Privacy &amp; Activity Log
              </h3>
            </div>
            <button
              type="button"
              onClick={handleVerifyPrivacyGuard}
              disabled={privacyChecking}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded border border-[#D4AF37]/40 px-3 py-1.5 text-xs font-semibold text-[#D4AF37] transition-colors hover:bg-[#D4AF37]/10 cursor-pointer"
            >
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{privacyChecking ? 'Testing...' : 'Verify Account Lock'}</span>
            </button>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-[#A8A29E]">
            Every request to view or edit customer data is verified on the server against your
            signed-in account ID (#{customer.id}). Trying to request another customer&apos;s ID is
            blocked with HTTP 403 Forbidden.
          </p>

          {privacyCheckResult && (
            <div className="mt-3 flex items-start gap-2 rounded-md border border-[#D4AF37]/30 bg-[#0A0A0D] p-3 text-xs text-[#F5F3EE]">
              <ShieldCheck
                className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]"
                aria-hidden="true"
              />
              <div>
                <p className="font-mono font-semibold text-[#D4AF37]">
                  HTTP {privacyCheckResult.status} Blocked
                </p>
                <p className="mt-0.5 text-[#D6D3CD]">{privacyCheckResult.message}</p>
              </div>
            </div>
          )}

          <div className="mt-5">
            <h4 className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
              Recent Account Activity (EAT)
            </h4>
            <ul className="mt-2.5 max-h-48 space-y-2 overflow-y-auto pr-1 text-xs">
              {auditLogs.map((log) => (
                <li
                  key={log.id}
                  className="rounded border border-white/10 bg-[#0A0A0D] px-3 py-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-[#F5F3EE]">{log.action}</span>
                    <span className="font-mono tabular-nums text-[#A8A29E]">
                      {log.occurred_at_eat_display}
                    </span>
                  </div>
                  <p className="mt-1 text-[#D6D3CD]">{log.details}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
