import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  Car,
  ClipboardList,
  Lock,
  LogOut,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { apiFetchJson } from '../shared/apiFetch';
import {
  CustomerProfilePanel,
  type PendingEmailChangeInfo,
} from './CustomerProfilePanel';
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

interface ServiceRequestRecord {
  id: number;
  customer_id: number;
  vehicle_id: number | null;
  vehicle_plate: string | null;
  service_type: string;
  description: string;
  status: string;
  created_at_eat_display: string;
}

interface AppointmentRequestRecord {
  id: number;
  customer_id: number;
  vehicle_id: number | null;
  vehicle_plate: string | null;
  preferred_date: string;
  preferred_time: string;
  reason: string;
  status: string;
  created_at_eat_display: string;
}

interface RepairJobRecord {
  id: number;
  customer_id: number;
  vehicle_id: number | null;
  vehicle_plate: string | null;
  job_code: string;
  title: string;
  diagnosis_notes: string | null;
  work_notes?: string | null;
  priority?: string | null;
  estimated_cost_ugx?: number | null;
  assigned_mechanic_name?: string | null;
  status: string;
  updated_at_eat_display: string;
}

interface ServiceHistoryRecord {
  id: number;
  customer_id: number;
  vehicle_id: number | null;
  vehicle_plate: string | null;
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
  onSignedOut: () => void | Promise<void>;
  onSessionExpired?: () => void;
  onProfileSynced?: (customer: CustomerAccount) => void;
}

type DashboardTab = 'profile' | 'vehicles' | 'requests' | 'repairs' | 'security';

export function CustomerPortal({
  token,
  initialCustomer,
  onSignedOut,
  onSessionExpired,
  onProfileSynced,
}: CustomerPortalProps) {
  const [activeTab, setActiveTab] = useState<DashboardTab>('profile');
  const [customer, setCustomer] = useState<CustomerAccount>(initialCustomer);
  const [vehicles, setVehicles] = useState<VehicleRecord[]>([]);
  const [serviceRequests, setServiceRequests] = useState<ServiceRequestRecord[]>([]);
  const [appointmentRequests, setAppointmentRequests] = useState<AppointmentRequestRecord[]>([]);
  const [repairJobs, setRepairJobs] = useState<RepairJobRecord[]>([]);
  const [serviceHistory, setServiceHistory] = useState<ServiceHistoryRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [emailVerificationConfigured, setEmailVerificationConfigured] = useState(false);
  const [pendingEmailChange, setPendingEmailChange] = useState<PendingEmailChangeInfo | null>(
    null,
  );
  const [hasUnsavedProfileChanges, setHasUnsavedProfileChanges] = useState(false);
  const [pendingTabSwitch, setPendingTabSwitch] = useState<DashboardTab | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Vehicle form
  const [plateNumber, setPlateNumber] = useState('');
  const [makeModel, setMakeModel] = useState('');
  const [vehicleYear, setVehicleYear] = useState('');
  const [vehicleNotes, setVehicleNotes] = useState('');
  const [vehicleSaving, setVehicleSaving] = useState(false);
  const [vehicleError, setVehicleError] = useState<string | null>(null);

  // Service request form
  const [srVehicleId, setSrVehicleId] = useState('');
  const [srServiceType, setSrServiceType] = useState('');
  const [srDescription, setSrDescription] = useState('');
  const [srSaving, setSrSaving] = useState(false);
  const [srError, setSrError] = useState<string | null>(null);

  // Appointment request form
  const [apVehicleId, setApVehicleId] = useState('');
  const [apDate, setApDate] = useState('');
  const [apTime, setApTime] = useState('09:00 EAT');
  const [apReason, setApReason] = useState('');
  const [apSaving, setApSaving] = useState(false);
  const [apError, setApError] = useState<string | null>(null);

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
      const result = await apiFetchJson<{
        customer?: CustomerAccount;
        emailVerificationConfigured?: boolean;
        pendingEmailChange?: PendingEmailChangeInfo | null;
        vehicles?: VehicleRecord[];
        serviceRequests?: ServiceRequestRecord[];
        appointmentRequests?: AppointmentRequestRecord[];
        repairJobs?: RepairJobRecord[];
        serviceHistory?: ServiceHistoryRecord[];
        auditLogs?: AuditLogRecord[];
        error?: string;
      }>(`/api/customers/${initialCustomer.id}`, {
        retryOnTransient: true,
        timeoutMs: 24_000,
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      const data = result.data;
      if (!result.ok) {
        if (result.status === 401) {
          if (onSessionExpired) {
            onSessionExpired();
          } else {
            await onSignedOut();
          }
          return;
        }
        setLoadError(result.errorMessage || 'Could not load your account records.');
        return;
      }

      if (data.customer) {
        setCustomer(data.customer);
        onProfileSynced?.(data.customer);
      }
      setEmailVerificationConfigured(Boolean(data.emailVerificationConfigured));
      setPendingEmailChange(data.pendingEmailChange ?? null);
      setVehicles(Array.isArray(data.vehicles) ? data.vehicles : []);
      setServiceRequests(Array.isArray(data.serviceRequests) ? data.serviceRequests : []);
      setAppointmentRequests(
        Array.isArray(data.appointmentRequests) ? data.appointmentRequests : [],
      );
      setRepairJobs(Array.isArray(data.repairJobs) ? data.repairJobs : []);
      setServiceHistory(Array.isArray(data.serviceHistory) ? data.serviceHistory : []);
      setAuditLogs(Array.isArray(data.auditLogs) ? data.auditLogs : []);
    } finally {
      setLoading(false);
    }
  }, [initialCustomer.id, onProfileSynced, onSessionExpired, onSignedOut, token]);

  useEffect(() => {
    loadPortal();
  }, [loadPortal]);

  const handleProfileSaved = useCallback(
    async (updatedCustomer: CustomerAccount) => {
      setCustomer(updatedCustomer);
      onProfileSynced?.(updatedCustomer);
      setHasUnsavedProfileChanges(false);
      await loadPortal();
    },
    [loadPortal, onProfileSynced],
  );

  const handleTabSelect = (nextTab: DashboardTab) => {
    if (nextTab === activeTab) return;
    if (activeTab === 'profile' && hasUnsavedProfileChanges) {
      setPendingTabSwitch(nextTab);
      return;
    }
    setPendingTabSwitch(null);
    setActiveTab(nextTab);
  };

  const handleAddVehicle = async (e: FormEvent) => {
    e.preventDefault();
    setVehicleSaving(true);
    setVehicleError(null);

    try {
      const result = await apiFetchJson<{
        fieldErrors?: Record<string, string>;
        error?: string;
      }>(`/api/customers/${customer.id}/vehicles`, {
        method: 'POST',
        retryOnDbWakeup: true,
        timeoutMs: 26_000,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          plate_number: plateNumber,
          make_model: makeModel,
          vehicle_year: vehicleYear ? Number(vehicleYear) : null,
          notes: vehicleNotes,
        }),
      });
      const data = result.data;

      if (!result.ok) {
        setVehicleError(
          data?.fieldErrors?.plate_number ||
            data?.fieldErrors?.make_model ||
            data?.fieldErrors?.vehicle_year ||
            result.errorMessage ||
            'Could not save vehicle.',
        );
        return;
      }

      setPlateNumber('');
      setMakeModel('');
      setVehicleYear('');
      setVehicleNotes('');
      await loadPortal();
    } finally {
      setVehicleSaving(false);
    }
  };

  const handleRemoveVehicle = async (vehicleId: number) => {
    setVehicleError(null);
    const result = await apiFetchJson<{ error?: string }>(`/api/vehicles/${vehicleId}`, {
      method: 'DELETE',
      retryOnDbWakeup: true,
      timeoutMs: 24_000,
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (result.ok) {
      await loadPortal();
      return;
    }
    if (result.status === 401) {
      if (onSessionExpired) {
        onSessionExpired();
      } else {
        await onSignedOut();
      }
      return;
    }
    setVehicleError(result.errorMessage || 'Could not remove this vehicle. Please try again.');
  };

  const handleCreateServiceRequest = async (e: FormEvent) => {
    e.preventDefault();
    setSrSaving(true);
    setSrError(null);

    try {
      const result = await apiFetchJson<{
        fieldErrors?: Record<string, string>;
        error?: string;
      }>(`/api/customers/${customer.id}/service-requests`, {
        method: 'POST',
        retryOnDbWakeup: true,
        timeoutMs: 26_000,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          vehicle_id: srVehicleId ? Number(srVehicleId) : null,
          service_type: srServiceType,
          description: srDescription,
        }),
      });
      const data = result.data;
      if (!result.ok) {
        setSrError(
          data?.fieldErrors?.service_type ||
            data?.fieldErrors?.description ||
            data?.fieldErrors?.vehicle_id ||
            result.errorMessage ||
            'Could not submit service request.',
        );
        return;
      }

      setSrVehicleId('');
      setSrServiceType('');
      setSrDescription('');
      await loadPortal();
    } finally {
      setSrSaving(false);
    }
  };

  const handleRemoveServiceRequest = async (requestId: number) => {
    setSrError(null);
    const result = await apiFetchJson<{ error?: string }>(`/api/service-requests/${requestId}`, {
      method: 'DELETE',
      retryOnDbWakeup: true,
      timeoutMs: 24_000,
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (result.ok) {
      await loadPortal();
      return;
    }
    if (result.status === 401) {
      if (onSessionExpired) {
        onSessionExpired();
      } else {
        await onSignedOut();
      }
      return;
    }
    setSrError(result.errorMessage || 'Could not cancel this service request. Please try again.');
  };

  const handleCreateAppointment = async (e: FormEvent) => {
    e.preventDefault();
    setApSaving(true);
    setApError(null);

    try {
      const result = await apiFetchJson<{
        fieldErrors?: Record<string, string>;
        error?: string;
      }>(`/api/customers/${customer.id}/appointments`, {
        method: 'POST',
        retryOnDbWakeup: true,
        timeoutMs: 26_000,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          vehicle_id: apVehicleId ? Number(apVehicleId) : null,
          preferred_date: apDate,
          preferred_time: apTime,
          reason: apReason,
        }),
      });
      const data = result.data;
      if (!result.ok) {
        setApError(
          data?.fieldErrors?.preferred_date ||
            data?.fieldErrors?.preferred_time ||
            data?.fieldErrors?.reason ||
            data?.fieldErrors?.vehicle_id ||
            result.errorMessage ||
            'Could not save appointment request.',
        );
        return;
      }

      setApVehicleId('');
      setApDate('');
      setApTime('09:00 EAT');
      setApReason('');
      await loadPortal();
    } finally {
      setApSaving(false);
    }
  };

  const handleRemoveAppointment = async (appointmentId: number) => {
    setApError(null);
    const result = await apiFetchJson<{ error?: string }>(`/api/appointments/${appointmentId}`, {
      method: 'DELETE',
      retryOnDbWakeup: true,
      timeoutMs: 24_000,
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (result.ok) {
      await loadPortal();
      return;
    }
    if (result.status === 401) {
      if (onSessionExpired) {
        onSessionExpired();
      } else {
        await onSignedOut();
      }
      return;
    }
    setApError(result.errorMessage || 'Could not cancel this appointment. Please try again.');
  };

  const handleVerifyPrivacyGuard = async () => {
    setPrivacyChecking(true);
    setPrivacyCheckResult(null);
    const otherCustomerId = customer.id + 1;
    try {
      const result = await apiFetchJson<{ error?: string }>(
        `/api/customers/${otherCustomerId}`,
        {
          retryOnTransient: true,
          timeoutMs: 24_000,
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        },
      );
      if (result.networkError) {
        setPrivacyCheckResult({
          status: 0,
          message: result.errorMessage || 'Could not reach server to run privacy check.',
        });
        return;
      }
      setPrivacyCheckResult({
        status: result.status,
        message:
          result.errorMessage || 'Server denied access to another customer account.',
      });
      await loadPortal();
    } finally {
      setPrivacyChecking(false);
    }
  };

  const handleSignOut = async () => {
    await onSignedOut();
  };

  return (
    <div className="space-y-8">
      {/* Account Identity Header */}
      <div className="flex flex-col justify-between gap-6 rounded-lg border border-[#D4AF37]/35 bg-[#121216] p-6 sm:flex-row sm:items-center sm:p-8">
        <div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
            <span>{customer.accountCode}</span>
            <span aria-hidden="true">·</span>
            <span>Role: {customer.role}</span>
            <span aria-hidden="true">·</span>
            <span>Status: {customer.status}</span>
          </div>
          <h2 className="font-display mt-2 text-2xl font-bold text-[#F5F3EE] sm:text-3xl">
            Welcome, {customer.fullName}
          </h2>
          <p className="mt-1.5 font-mono text-xs tabular-nums text-[#A8A29E]">
            {customer.phoneE164} · {customer.email}
            {customer.homeArea ? ` · ${customer.homeArea}` : ''}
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

      {/* Dashboard Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Customer Dashboard Sections"
        className="inline-flex w-full flex-wrap items-center gap-1.5 rounded-lg border border-white/10 bg-[#121216] p-1.5 sm:w-fit"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'profile'}
          onClick={() => handleTabSelect('profile')}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-md px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors sm:text-sm cursor-pointer ${
            activeTab === 'profile'
              ? 'bg-[#D4AF37] text-[#09090B]'
              : 'text-[#D6D3CD] hover:text-[#F5F3EE]'
          }`}
        >
          <UserCheck className="h-4 w-4" aria-hidden="true" />
          <span>My Profile</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'vehicles'}
          onClick={() => handleTabSelect('vehicles')}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-md px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors sm:text-sm cursor-pointer ${
            activeTab === 'vehicles'
              ? 'bg-[#D4AF37] text-[#09090B]'
              : 'text-[#D6D3CD] hover:text-[#F5F3EE]'
          }`}
        >
          <Car className="h-4 w-4" aria-hidden="true" />
          <span>My Vehicles ({vehicles.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'requests'}
          onClick={() => handleTabSelect('requests')}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-md px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors sm:text-sm cursor-pointer ${
            activeTab === 'requests'
              ? 'bg-[#D4AF37] text-[#09090B]'
              : 'text-[#D6D3CD] hover:text-[#F5F3EE]'
          }`}
        >
          <ClipboardList className="h-4 w-4" aria-hidden="true" />
          <span>
            Requests &amp; Bookings ({serviceRequests.length + appointmentRequests.length})
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'repairs'}
          onClick={() => handleTabSelect('repairs')}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-md px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors sm:text-sm cursor-pointer ${
            activeTab === 'repairs'
              ? 'bg-[#D4AF37] text-[#09090B]'
              : 'text-[#D6D3CD] hover:text-[#F5F3EE]'
          }`}
        >
          <Wrench className="h-4 w-4" aria-hidden="true" />
          <span>Repairs &amp; History ({repairJobs.length + serviceHistory.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'security'}
          onClick={() => handleTabSelect('security')}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-md px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors sm:text-sm cursor-pointer ${
            activeTab === 'security'
              ? 'bg-[#D4AF37] text-[#09090B]'
              : 'text-[#D6D3CD] hover:text-[#F5F3EE]'
          }`}
        >
          <Lock className="h-4 w-4" aria-hidden="true" />
          <span>Privacy &amp; Activity</span>
        </button>
      </div>

      {pendingTabSwitch && (
        <div
          role="alertdialog"
          aria-labelledby="tab-discard-title"
          className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#D4AF37]/45 bg-[#121216] p-4 sm:p-5"
        >
          <div>
            <p id="tab-discard-title" className="text-sm font-semibold text-[#F5F3EE]">
              Unsaved changes in My Profile
            </p>
            <p className="mt-0.5 text-xs text-[#A8A29E]">
              Switching tabs will discard your unsaved edits without changing your saved profile.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => setPendingTabSwitch(null)}
              className="min-h-[38px] rounded-md border border-white/20 px-4 py-1.5 text-xs font-semibold text-[#F5F3EE] transition-colors hover:border-[#D4AF37]/60 hover:text-[#D4AF37] cursor-pointer"
            >
              Keep Editing
            </button>
            <button
              type="button"
              onClick={() => {
                const target = pendingTabSwitch;
                setPendingTabSwitch(null);
                setHasUnsavedProfileChanges(false);
                setActiveTab(target);
              }}
              className="min-h-[38px] rounded-md bg-[#D4AF37] px-4 py-1.5 text-xs font-semibold text-[#09090B] transition-colors hover:bg-[#E5C158] cursor-pointer"
            >
              Discard &amp; Switch Tab
            </button>
          </div>
        </div>
      )}

      {loadError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-md border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
          <span>{loadError}</span>
        </div>
      )}

      {activeTab === 'profile' && (
        <CustomerProfilePanel
          token={token}
          customer={customer}
          emailVerificationConfigured={emailVerificationConfigured}
          pendingEmailChange={pendingEmailChange}
          onProfileSaved={handleProfileSaved}
          onEmailChangeUpdated={loadPortal}
          onUnsavedStateChange={setHasUnsavedProfileChanges}
        />
      )}

      {activeTab === 'vehicles' && (
        <div className="rounded-lg border border-white/10 bg-[#121216] p-6 sm:p-7">
          <div className="flex items-center gap-2.5 border-b border-white/10 pb-4">
            <Car className="h-5 w-5 text-[#D4AF37]" aria-hidden="true" />
            <h3 className="font-display text-xl font-bold text-[#F5F3EE]">
              My Registered Vehicles
            </h3>
          </div>

          <form
            onSubmit={handleAddVehicle}
            className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-12"
          >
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
                No vehicles registered yet. Add your car above so Entebbe Central Garage
                technicians can link
                inspection notes directly to your private account.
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
      )}

      {activeTab === 'requests' && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* My Service Requests */}
          <div className="rounded-lg border border-white/10 bg-[#121216] p-6 lg:col-span-6">
            <div className="flex items-center gap-2.5 border-b border-white/10 pb-4">
              <ClipboardList className="h-5 w-5 text-[#D4AF37]" aria-hidden="true" />
              <h3 className="font-display text-xl font-bold text-[#F5F3EE]">
                My Service Requests
              </h3>
            </div>

            <form onSubmit={handleCreateServiceRequest} className="mt-5 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="sr-vehicle" className="sr-only">
                    Vehicle
                  </label>
                  <select
                    id="sr-vehicle"
                    value={srVehicleId}
                    onChange={(e) => setSrVehicleId(e.target.value)}
                    className="w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2.5 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  >
                    <option value="">General / Unlisted Vehicle</option>
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.plate_number} · {v.make_model}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="sr-type" className="sr-only">
                    Service Type
                  </label>
                  <input
                    id="sr-type"
                    type="text"
                    placeholder="Service (e.g. Brake Service)"
                    value={srServiceType}
                    onChange={(e) => setSrServiceType(e.target.value)}
                    className="w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2.5 text-sm text-[#F5F3EE] placeholder-[#6B675E] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="sr-desc" className="sr-only">
                  Description
                </label>
                <textarea
                  id="sr-desc"
                  rows={2}
                  placeholder="Describe symptoms or requested maintenance..."
                  value={srDescription}
                  onChange={(e) => setSrDescription(e.target.value)}
                  className="w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2.5 text-sm text-[#F5F3EE] placeholder-[#6B675E] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={srSaving}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-md bg-[#D4AF37] px-4 py-2.5 text-xs font-semibold text-[#09090B] transition-colors hover:bg-[#E5C158] cursor-pointer"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{srSaving ? 'Submitting...' : 'Submit Service Request'}</span>
              </button>
            </form>

            {srError && (
              <p role="alert" className="mt-2.5 text-xs text-rose-400">
                {srError}
              </p>
            )}

            <div className="mt-5">
              {serviceRequests.length === 0 ? (
                <p className="text-sm text-[#A8A29E]">
                  No service requests submitted under your account yet.
                </p>
              ) : (
                <ul className="divide-y divide-white/10 border-t border-white/10">
                  {serviceRequests.map((reqItem) => (
                    <li
                      key={reqItem.id}
                      className="flex items-start justify-between gap-3 py-3 text-sm"
                    >
                      <div>
                        <p className="font-semibold text-[#F5F3EE]">
                          {reqItem.service_type} ·{' '}
                          <span
                            className={
                              reqItem.status === 'Approved'
                                ? 'text-emerald-300'
                                : reqItem.status === 'Cancelled'
                                  ? 'text-rose-300'
                                  : 'text-amber-300'
                            }
                          >
                            {reqItem.status}
                          </span>
                        </p>
                        {reqItem.vehicle_plate && (
                          <p className="mt-0.5 font-mono text-xs text-[#A8A29E]">
                            Vehicle: {reqItem.vehicle_plate}
                          </p>
                        )}
                        <p className="mt-1 text-xs text-[#D6D3CD]">{reqItem.description}</p>
                        <p className="mt-1 font-mono text-xs text-[#A8A29E]">
                          {reqItem.created_at_eat_display}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveServiceRequest(reqItem.id)}
                        aria-label={`Cancel service request ${reqItem.id}`}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded text-[#A8A29E] transition-colors hover:bg-rose-500/10 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* My Appointment Requests */}
          <div className="rounded-lg border border-white/10 bg-[#121216] p-6 lg:col-span-6">
            <div className="flex items-center gap-2.5 border-b border-white/10 pb-4">
              <CalendarClock className="h-5 w-5 text-[#D4AF37]" aria-hidden="true" />
              <h3 className="font-display text-xl font-bold text-[#F5F3EE]">
                My Appointment Requests
              </h3>
            </div>

            <form onSubmit={handleCreateAppointment} className="mt-5 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-1">
                  <label htmlFor="ap-date" className="sr-only">
                    Preferred Date
                  </label>
                  <input
                    id="ap-date"
                    type="date"
                    value={apDate}
                    onChange={(e) => setApDate(e.target.value)}
                    className="w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2.5 font-mono text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label htmlFor="ap-time" className="sr-only">
                    Preferred Time
                  </label>
                  <input
                    id="ap-time"
                    type="text"
                    placeholder="e.g. 09:00 EAT"
                    value={apTime}
                    onChange={(e) => setApTime(e.target.value)}
                    className="w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2.5 text-sm text-[#F5F3EE] placeholder-[#6B675E] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label htmlFor="ap-vehicle" className="sr-only">
                    Vehicle
                  </label>
                  <select
                    id="ap-vehicle"
                    value={apVehicleId}
                    onChange={(e) => setApVehicleId(e.target.value)}
                    className="w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2.5 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  >
                    <option value="">Any Vehicle</option>
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.plate_number}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="ap-reason" className="sr-only">
                  Appointment Reason
                </label>
                <input
                  id="ap-reason"
                  type="text"
                  placeholder="Reason (e.g. Full Engine Inspection)"
                  value={apReason}
                  onChange={(e) => setApReason(e.target.value)}
                  className="w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2.5 text-sm text-[#F5F3EE] placeholder-[#6B675E] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={apSaving}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-md bg-[#D4AF37] px-4 py-2.5 text-xs font-semibold text-[#09090B] transition-colors hover:bg-[#E5C158] cursor-pointer"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{apSaving ? 'Booking...' : 'Request Appointment'}</span>
              </button>
            </form>

            {apError && (
              <p role="alert" className="mt-2.5 text-xs text-rose-400">
                {apError}
              </p>
            )}

            <div className="mt-5">
              {appointmentRequests.length === 0 ? (
                <p className="text-sm text-[#A8A29E]">
                  No appointment requests logged under your account yet.
                </p>
              ) : (
                <ul className="divide-y divide-white/10 border-t border-white/10">
                  {appointmentRequests.map((ap) => (
                    <li
                      key={ap.id}
                      className="flex items-start justify-between gap-3 py-3 text-sm"
                    >
                      <div>
                        <p className="font-semibold text-[#F5F3EE]">
                          <span className="font-mono">{ap.preferred_date}</span> ·{' '}
                          <span>{ap.preferred_time}</span> ·{' '}
                          <span
                            className={
                              ap.status === 'Confirmed'
                                ? 'text-emerald-300'
                                : ap.status === 'Cancelled'
                                  ? 'text-rose-300'
                                  : 'text-amber-300'
                            }
                          >
                            {ap.status}
                          </span>
                        </p>
                        {ap.vehicle_plate && (
                          <p className="mt-0.5 font-mono text-xs text-[#A8A29E]">
                            Vehicle: {ap.vehicle_plate}
                          </p>
                        )}
                        <p className="mt-1 text-xs text-[#D6D3CD]">{ap.reason}</p>
                        <p className="mt-1 font-mono text-xs text-[#A8A29E]">
                          {ap.created_at_eat_display}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveAppointment(ap.id)}
                        aria-label={`Cancel appointment ${ap.id}`}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded text-[#A8A29E] transition-colors hover:bg-rose-500/10 hover:text-rose-400 cursor-pointer"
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
      )}

      {activeTab === 'repairs' && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Repair Jobs */}
          <div className="rounded-lg border border-white/10 bg-[#121216] p-6 lg:col-span-6">
            <div className="flex items-center gap-2.5 border-b border-white/10 pb-4">
              <Wrench className="h-5 w-5 text-[#D4AF37]" aria-hidden="true" />
              <h3 className="font-display text-xl font-bold text-[#F5F3EE]">
                My Repair &amp; Job Records
              </h3>
            </div>
            {repairJobs.length === 0 ? (
              <p className="mt-5 text-sm leading-relaxed text-[#A8A29E]">
                Active workshop jobs assigned to your vehicles will appear here. Only repair jobs
                owned by {customer.accountCode} are accessible from your session.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-white/10">
                {repairJobs.map((job) => {
                  const stageIndex =
                    job.status === 'Delivered'
                      ? 3
                      : job.status === 'Completed'
                        ? 2
                        : job.status === 'In Progress'
                          ? 1
                          : 0;
                  const statusLabel =
                    job.status === 'Completed' ? 'Completed · Ready for Pickup' : job.status;
                  const statusTone =
                    job.status === 'Completed'
                      ? 'text-emerald-300'
                      : job.status === 'Delivered'
                        ? 'text-[#D4AF37]'
                        : job.status === 'In Progress'
                          ? 'text-sky-300'
                          : 'text-amber-300';
                  const statusSummary =
                    job.status === 'Completed'
                      ? 'Great news — repairs are complete and your vehicle is ready for pickup at Entebbe Central Garage.'
                      : job.status === 'Delivered'
                        ? 'Completed and handed over. Your record is safely stored in Service History.'
                        : job.status === 'In Progress'
                          ? 'Our technicians are actively working on your vehicle.'
                          : 'Checked in at our workshop desk and queued for technician inspection.';
                  const stages = ['Received', 'In Progress', 'Ready for Pickup', 'Delivered'];

                  return (
                    <li key={job.id} className="space-y-3 py-4 text-sm">
                      <div>
                        <p className="font-semibold text-[#F5F3EE]">
                          <span className="font-mono text-[#D4AF37]">{job.job_code}</span> ·{' '}
                          {job.title} · <span className={statusTone}>{statusLabel}</span>
                        </p>
                        <p
                          className={`mt-1 text-xs leading-relaxed ${
                            job.status === 'Completed' ? 'font-medium text-emerald-200' : 'text-[#D6D3CD]'
                          }`}
                        >
                          {statusSummary}
                        </p>
                      </div>

                      {/* 4-Step Customer Progress Tracker */}
                      <div className="grid grid-cols-4 gap-1.5" aria-label={`Repair progress: ${statusLabel}`}>
                        {stages.map((label, idx) => {
                          const reached = idx <= stageIndex;
                          const barClass = !reached
                            ? 'bg-white/10'
                            : stageIndex === 2
                              ? 'bg-emerald-400'
                              : stageIndex === 3
                                ? 'bg-[#D4AF37]'
                                : stageIndex === 1
                                  ? 'bg-sky-400'
                                  : 'bg-amber-400';
                          return (
                            <div key={label} className="space-y-1">
                              <div className={`h-1.5 rounded-full ${barClass}`} />
                              <p
                                className={`text-[10px] font-medium leading-tight ${
                                  reached ? 'text-[#F5F3EE]' : 'text-[#6B675E]'
                                }`}
                              >
                                {label}
                              </p>
                            </div>
                          );
                        })}
                      </div>

                      <p className="font-mono text-xs text-[#A8A29E]">
                        {[
                          job.vehicle_plate ? `Vehicle: ${job.vehicle_plate}` : null,
                          job.assigned_mechanic_name
                            ? `Technician: ${job.assigned_mechanic_name}`
                            : null,
                          job.priority && job.priority !== 'Normal'
                            ? `Priority: ${job.priority}`
                            : null,
                          typeof job.estimated_cost_ugx === 'number'
                            ? `Est. UGX ${job.estimated_cost_ugx.toLocaleString('en-UG')}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      {job.diagnosis_notes && (
                        <p className="text-xs text-[#D6D3CD]">
                          <span className="font-semibold text-[#F5F3EE]">Diagnosis:</span>{' '}
                          {job.diagnosis_notes}
                        </p>
                      )}
                      {job.work_notes && (
                        <p className="text-xs text-[#D6D3CD]">
                          <span className="font-semibold text-[#F5F3EE]">Work Log:</span>{' '}
                          {job.work_notes}
                        </p>
                      )}
                      <p className="font-mono text-xs text-[#A8A29E]">
                        Updated {job.updated_at_eat_display}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Completed Service History */}
          <div className="rounded-lg border border-white/10 bg-[#121216] p-6 lg:col-span-6">
            <div className="flex items-center gap-2.5 border-b border-white/10 pb-4">
              <ClipboardList className="h-5 w-5 text-[#D4AF37]" aria-hidden="true" />
              <h3 className="font-display text-xl font-bold text-[#F5F3EE]">
                My Service History
              </h3>
            </div>
            {serviceHistory.length === 0 ? (
              <p className="mt-5 text-sm leading-relaxed text-[#A8A29E]">
                Completed inspection and repair logs for your vehicles will appear here once
                recorded at Entebbe Central Garage.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-white/10">
                {serviceHistory.map((item) => (
                  <li key={item.id} className="py-3 text-sm">
                    <p className="font-semibold text-[#F5F3EE]">
                      {item.service_type} · <span className="text-[#D4AF37]">{item.status}</span>
                    </p>
                    {item.vehicle_plate && (
                      <p className="mt-0.5 font-mono text-xs text-[#A8A29E]">
                        Vehicle: {item.vehicle_plate}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-[#D6D3CD]">{item.summary}</p>
                    <p className="mt-1 font-mono text-xs text-[#A8A29E]">
                      {item.recorded_at_eat_display}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {activeTab === 'security' && (
        <div className="rounded-lg border border-[#D4AF37]/25 bg-[#121216] p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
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
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded border border-[#D4AF37]/40 px-4 py-2 text-xs font-semibold text-[#D4AF37] transition-colors hover:bg-[#D4AF37]/10 cursor-pointer"
            >
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{privacyChecking ? 'Testing...' : 'Verify Account Lock'}</span>
            </button>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-[#A8A29E]">
            Every request to view or edit customer data, vehicles, service requests, appointments,
            repair jobs, or service history is verified on the server against your signed-in account
            ID (#{customer.id}). Trying to view or edit another customer&apos;s ID is blocked with
            HTTP 403 Forbidden.
          </p>

          {privacyCheckResult && (
            <div className="mt-4 flex items-start gap-2.5 rounded-md border border-[#D4AF37]/30 bg-[#0A0A0D] p-4 text-xs text-[#F5F3EE]">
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

          <div className="mt-6">
            <h4 className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
              Recent Account Activity (EAT)
            </h4>
            <ul className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1 text-xs">
              {auditLogs.map((log) => (
                <li
                  key={log.id}
                  className="rounded border border-white/10 bg-[#0A0A0D] px-3.5 py-2.5"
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
      )}
    </div>
  );
}
