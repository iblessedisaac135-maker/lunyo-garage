import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Mail,
  MailCheck,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCog,
  Users,
  Wrench,
} from 'lucide-react';
import type { StaffAccount } from '../context/AuthContext';
import { apiFetchJson } from '../shared/apiFetch';

interface WorkshopJobCard {
  id: number;
  customer_id: number;
  customer_name: string | null;
  customer_code: string | null;
  customer_phone: string | null;
  vehicle_id: number | null;
  vehicle_plate: string | null;
  vehicle_make_model: string | null;
  service_request_id: number | null;
  appointment_id: number | null;
  assigned_mechanic_user_id: number | null;
  assigned_mechanic_name: string | null;
  job_code: string;
  title: string;
  diagnosis_notes: string | null;
  work_notes: string | null;
  priority: 'Normal' | 'Urgent' | 'Critical' | string;
  estimated_cost_ugx: number | null;
  status: 'Open' | 'In Progress' | 'Completed' | 'Delivered' | string;
  created_at_eat_display: string | null;
  updated_at_eat_iso: string;
  updated_at_eat_display: string;
}

interface WorkshopStaffMember {
  user_id: number;
  staff_code: string;
  admin_code?: string | null;
  full_name: string;
  email: string;
  phone_e164: string;
  role: 'mechanic' | 'manager' | 'admin' | 'super_admin' | 'staff';
  status: 'active' | 'inactive' | 'suspended';
  job_title: string;
  specialization: string | null;
  department?: string | null;
  created_at_eat_display: string;
  last_login_at_eat_display?: string | null;
}

interface WorkshopServiceRequest {
  id: number;
  customer_id: number;
  customer_name: string;
  customer_code: string;
  vehicle_id: number | null;
  vehicle_plate: string | null;
  service_type: string;
  description: string;
  status: string;
  created_at_eat_display: string;
}

interface WorkshopAppointment {
  id: number;
  customer_id: number;
  customer_name: string;
  customer_code: string;
  vehicle_id: number | null;
  vehicle_plate: string | null;
  preferred_date: string;
  preferred_time: string;
  reason: string;
  status: string;
  created_at_eat_display: string;
}

interface WorkshopInquiry {
  id: number;
  reference_code: string;
  full_name: string;
  phone_e164: string;
  email: string | null;
  vehicle_summary: string | null;
  service_category: string;
  preferred_date: string | null;
  preferred_time: string | null;
  notes: string;
  status: 'New' | 'Contacted' | 'Converted' | 'Archived' | string;
  created_at_eat_display: string;
  updated_at_eat_display: string;
}

interface CustomerDirectoryEntry {
  id: number;
  account_code: string;
  full_name: string;
  phone_e164: string;
  email: string;
  home_area: string | null;
  created_at_eat_display: string;
  vehicles: Array<{
    id: number;
    plate_number: string;
    make_model: string;
    vehicle_year: number | null;
  }>;
}

interface JobCardUpdateEntry {
  id: number;
  repair_job_id: number;
  previous_status: string | null;
  new_status: string;
  progress_note: string;
  recorded_at_eat_display: string;
  actor_name: string | null;
  actor_role: string | null;
}

interface AdminAuditLogEntry {
  id: number;
  actor_user_id: number | null;
  target_customer_id: number | null;
  action: string;
  details: string;
  occurred_at_eat_display: string;
}

interface WorkshopPortalProps {
  token: string;
  staffUser: StaffAccount;
  onSignedOut: () => void | Promise<void>;
  onSessionExpired?: () => void;
  onStaffCredentialsUpdated?: (updates: { email?: string; token?: string }) => void;
}

type WorkshopTab = 'jobs' | 'requests' | 'inquiries' | 'customers' | 'staff' | 'audit' | 'account';

export function WorkshopPortal({
  token,
  staffUser,
  onSignedOut,
  onSessionExpired,
  onStaffCredentialsUpdated,
}: WorkshopPortalProps) {
  const isMechanicOnly = staffUser.role === 'mechanic';
  const isSuperAdmin = staffUser.role === 'super_admin';
  const isAdmin = staffUser.role === 'admin' || staffUser.role === 'super_admin';
  const canManageWorkshop =
    staffUser.role === 'manager' ||
    staffUser.role === 'admin' ||
    staffUser.role === 'super_admin' ||
    staffUser.role === 'staff';

  const [activeTab, setActiveTab] = useState<WorkshopTab>('jobs');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Workshop datasets
  const [repairJobs, setRepairJobs] = useState<WorkshopJobCard[]>([]);
  const [staffList, setStaffList] = useState<WorkshopStaffMember[]>([]);
  const [mechanics, setMechanics] = useState<WorkshopStaffMember[]>([]);
  const [serviceRequests, setServiceRequests] = useState<WorkshopServiceRequest[]>([]);
  const [appointments, setAppointments] = useState<WorkshopAppointment[]>([]);
  const [inquiries, setInquiries] = useState<WorkshopInquiry[]>([]);
  const [customers, setCustomers] = useState<CustomerDirectoryEntry[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogEntry[]>([]);
  const [auditSearch, setAuditSearch] = useState('');

  // Job card filtering & selection
  const [jobSearch, setJobSearch] = useState('');
  const [jobStatusFilter, setJobStatusFilter] = useState('ALL');
  const [selectedJobId, setSelectedJobId] = useState<number | null>(null);
  const [jobUpdates, setJobUpdates] = useState<JobCardUpdateEntry[]>([]);
  const [updatesLoading, setUpdatesLoading] = useState(false);

  // Selected job edit state
  const [editStatus, setEditStatus] = useState('Open');
  const [editPriority, setEditPriority] = useState('Normal');
  const [editEstimatedCost, setEditEstimatedCost] = useState('');
  const [editDiagnosis, setEditDiagnosis] = useState('');
  const [editWorkNotes, setEditWorkNotes] = useState('');
  const [editProgressNote, setEditProgressNote] = useState('');
  const [editAssignedMechanicId, setEditAssignedMechanicId] = useState('');
  const [savingJobEdit, setSavingJobEdit] = useState(false);
  const [savingAssignment, setSavingAssignment] = useState(false);

  // New job card creation form (Manager / Admin)
  const [showCreateJobForm, setShowCreateJobForm] = useState(false);
  const [newJobCustomerId, setNewJobCustomerId] = useState('');
  const [newJobVehicleId, setNewJobVehicleId] = useState('');
  const [newJobRequestId, setNewJobRequestId] = useState('');
  const [newJobAppointmentId, setNewJobAppointmentId] = useState('');
  const [newJobMechanicId, setNewJobMechanicId] = useState('');
  const [newJobTitle, setNewJobTitle] = useState('');
  const [newJobPriority, setNewJobPriority] = useState<'Normal' | 'Urgent' | 'Critical'>('Normal');
  const [newJobCostUgx, setNewJobCostUgx] = useState('');
  const [newJobDiagnosis, setNewJobDiagnosis] = useState('');
  const [creatingJob, setCreatingJob] = useState(false);

  // Customer directory search
  const [customerSearch, setCustomerSearch] = useState('');

  // Admin staff creation form
  const [staffFullName, setStaffFullName] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffRole, setStaffRole] = useState<'mechanic' | 'manager' | 'admin' | 'super_admin'>('mechanic');
  const [staffJobTitle, setStaffJobTitle] = useState('');
  const [staffSpecialization, setStaffSpecialization] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [creatingStaff, setCreatingStaff] = useState(false);
  const [staffEdits, setStaffEdits] = useState<
    Record<number, { role: string; status: string }>
  >({});

  // Own Account Security state (Change Password & Change Email)
  const [ownCurrentPassword, setOwnCurrentPassword] = useState('');
  const [ownNewPassword, setOwnNewPassword] = useState('');
  const [ownConfirmPassword, setOwnConfirmPassword] = useState('');
  const [showOwnPasswords, setShowOwnPasswords] = useState(false);
  const [changingOwnPassword, setChangingOwnPassword] = useState(false);

  const [ownNewEmail, setOwnNewEmail] = useState('');
  const [ownEmailPassword, setOwnEmailPassword] = useState('');
  const [changingOwnEmail, setChangingOwnEmail] = useState(false);

  const authHeaders = useCallback(
    (extra?: Record<string, string>): HeadersInit => ({
      ...(extra ?? {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    }),
    [token],
  );

  const loadWorkshop = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const result = await apiFetchJson<{
        repairJobs?: WorkshopJobCard[];
        staff?: WorkshopStaffMember[];
        mechanics?: WorkshopStaffMember[];
        serviceRequests?: WorkshopServiceRequest[];
        appointments?: WorkshopAppointment[];
        inquiries?: WorkshopInquiry[];
        customers?: CustomerDirectoryEntry[];
        error?: string;
      }>('/api/workshop/overview', {
        retryOnTransient: true,
        timeoutMs: 24_000,
        headers: authHeaders(),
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
        setLoadError(result.errorMessage || 'Could not load workshop operations data.');
        return;
      }

      const loadedJobs: WorkshopJobCard[] = Array.isArray(data.repairJobs) ? data.repairJobs : [];
      setRepairJobs(loadedJobs);
      const loadedStaff: WorkshopStaffMember[] = Array.isArray(data.staff) ? data.staff : [];
      setStaffList(loadedStaff);
      setMechanics(Array.isArray(data.mechanics) ? data.mechanics : []);
      setServiceRequests(Array.isArray(data.serviceRequests) ? data.serviceRequests : []);
      setAppointments(Array.isArray(data.appointments) ? data.appointments : []);
      setInquiries(Array.isArray(data.inquiries) ? data.inquiries : []);
      setCustomers(Array.isArray(data.customers) ? data.customers : []);

      const nextStaffEdits: Record<number, { role: string; status: string }> = {};
      for (const member of loadedStaff) {
        nextStaffEdits[member.user_id] = { role: member.role, status: member.status };
      }
      setStaffEdits(nextStaffEdits);

      setSelectedJobId((prev) => {
        if (prev && loadedJobs.some((j) => j.id === prev)) return prev;
        return loadedJobs.length > 0 ? loadedJobs[0].id : null;
      });

      if (staffUser.role === 'admin' || staffUser.role === 'super_admin') {
        const auditRes = await apiFetchJson<{ auditLogs?: AdminAuditLogEntry[] }>(
          '/api/admin/audit-logs',
          {
            retryOnTransient: true,
            timeoutMs: 24_000,
            headers: authHeaders(),
          },
        );
        if (auditRes.ok) {
          setAuditLogs(
            Array.isArray(auditRes.data.auditLogs) ? auditRes.data.auditLogs : [],
          );
        }
      }
    } finally {
      setLoading(false);
    }
  }, [authHeaders, onSessionExpired, onSignedOut, staffUser.role]);

  useEffect(() => {
    void loadWorkshop();
  }, [loadWorkshop]);

  const selectedJob = useMemo(
    () => repairJobs.find((j) => j.id === selectedJobId) ?? null,
    [repairJobs, selectedJobId],
  );

  // Sync editor inputs whenever selected job changes
  useEffect(() => {
    if (!selectedJob) {
      setJobUpdates([]);
      return;
    }

    setEditStatus(selectedJob.status || 'Open');
    setEditPriority(selectedJob.priority || 'Normal');
    setEditEstimatedCost(
      selectedJob.estimated_cost_ugx !== null && selectedJob.estimated_cost_ugx !== undefined
        ? String(selectedJob.estimated_cost_ugx)
        : '',
    );
    setEditDiagnosis(selectedJob.diagnosis_notes || '');
    setEditWorkNotes(selectedJob.work_notes || '');
    setEditProgressNote('');
    setEditAssignedMechanicId(
      selectedJob.assigned_mechanic_user_id ? String(selectedJob.assigned_mechanic_user_id) : '',
    );

    let active = true;
    setUpdatesLoading(true);
    apiFetchJson<{ updates?: JobCardUpdateEntry[] }>(
      `/api/workshop/jobs/${selectedJob.id}/updates`,
      {
        retryOnTransient: true,
        timeoutMs: 24_000,
        headers: authHeaders(),
      },
    )
      .then((result) => {
        if (active && result.ok && Array.isArray(result.data.updates)) {
          setJobUpdates(result.data.updates);
        } else if (active && !result.ok) {
          setJobUpdates([]);
        }
      })
      .finally(() => {
        if (active) setUpdatesLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedJob, authHeaders]);

  const filteredJobs = useMemo(() => {
    const q = jobSearch.trim().toLowerCase();
    return repairJobs.filter((job) => {
      if (jobStatusFilter !== 'ALL' && job.status !== jobStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        job.job_code.toLowerCase().includes(q) ||
        job.title.toLowerCase().includes(q) ||
        (job.customer_name || '').toLowerCase().includes(q) ||
        (job.vehicle_plate || '').toLowerCase().includes(q) ||
        (job.assigned_mechanic_name || '').toLowerCase().includes(q)
      );
    });
  }, [repairJobs, jobSearch, jobStatusFilter]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.full_name.toLowerCase().includes(q) ||
        c.account_code.toLowerCase().includes(q) ||
        c.phone_e164.toLowerCase().includes(q) ||
        c.vehicles.some((v) => v.plate_number.toLowerCase().includes(q)),
    );
  }, [customers, customerSearch]);

  const selectedCreateCustomer = useMemo(
    () => customers.find((c) => String(c.id) === newJobCustomerId) ?? null,
    [customers, newJobCustomerId],
  );

  const openPreFilledJobForm = (opts: {
    customerId: number;
    vehicleId?: number | null;
    serviceRequestId?: number;
    appointmentId?: number;
    title?: string;
    diagnosisNotes?: string;
  }) => {
    setNewJobCustomerId(String(opts.customerId));
    setNewJobVehicleId(opts.vehicleId ? String(opts.vehicleId) : '');
    setNewJobRequestId(opts.serviceRequestId ? String(opts.serviceRequestId) : '');
    setNewJobAppointmentId(opts.appointmentId ? String(opts.appointmentId) : '');
    setNewJobTitle(opts.title || '');
    setNewJobDiagnosis(opts.diagnosisNotes || '');
    setNewJobPriority('Normal');
    setNewJobCostUgx('');
    setNewJobMechanicId('');
    setShowCreateJobForm(true);
    setActiveTab('jobs');
  };

  const handleCreateJobCard = async (e: FormEvent) => {
    e.preventDefault();
    setActionNotice(null);
    setCreatingJob(true);

    try {
      const result = await apiFetchJson<{
        repairJob?: WorkshopJobCard;
        message?: string;
        error?: string;
      }>('/api/workshop/jobs', {
        method: 'POST',
        retryOnDbWakeup: true,
        timeoutMs: 26_000,
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          customer_id: Number(newJobCustomerId),
          vehicle_id: newJobVehicleId ? Number(newJobVehicleId) : null,
          service_request_id: newJobRequestId ? Number(newJobRequestId) : null,
          appointment_id: newJobAppointmentId ? Number(newJobAppointmentId) : null,
          assigned_mechanic_user_id: newJobMechanicId ? Number(newJobMechanicId) : null,
          title: newJobTitle,
          priority: newJobPriority,
          estimated_cost_ugx: newJobCostUgx.trim() ? Number(newJobCostUgx.trim()) : null,
          diagnosis_notes: newJobDiagnosis,
        }),
      });
      const data = result.data;
      if (!result.ok) {
        setActionNotice({
          type: 'error',
          message: result.errorMessage || 'Could not open repair job card.',
        });
        return;
      }

      setShowCreateJobForm(false);
      setNewJobCustomerId('');
      setNewJobVehicleId('');
      setNewJobRequestId('');
      setNewJobAppointmentId('');
      setNewJobMechanicId('');
      setNewJobTitle('');
      setNewJobCostUgx('');
      setNewJobDiagnosis('');
      if (data?.repairJob?.id) {
        setSelectedJobId(Number(data.repairJob.id));
      }
      setActionNotice({
        type: 'success',
        message: data?.message || 'Repair job card created successfully.',
      });
      await loadWorkshop();
    } finally {
      setCreatingJob(false);
    }
  };

  const handleAssignMechanic = async () => {
    if (!selectedJob) return;
    setSavingAssignment(true);
    setActionNotice(null);
    try {
      const result = await apiFetchJson<{ message?: string; error?: string }>(
        `/api/workshop/jobs/${selectedJob.id}/assign`,
        {
          method: 'PATCH',
          retryOnDbWakeup: true,
          timeoutMs: 26_000,
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            assigned_mechanic_user_id: editAssignedMechanicId
              ? Number(editAssignedMechanicId)
              : null,
          }),
        },
      );
      const data = result.data;
      if (!result.ok) {
        setActionNotice({
          type: 'error',
          message: result.errorMessage || 'Could not update mechanic assignment.',
        });
        return;
      }
      setActionNotice({
        type: 'success',
        message: data?.message || 'Mechanic assignment updated.',
      });
      await loadWorkshop();
    } finally {
      setSavingAssignment(false);
    }
  };

  const handleUpdateJobCard = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedJob) return;
    setSavingJobEdit(true);
    setActionNotice(null);

    try {
      const payload: Record<string, unknown> = {
        status: editStatus,
        diagnosis_notes: editDiagnosis,
        work_notes: editWorkNotes,
        progress_note: editProgressNote,
      };
      if (canManageWorkshop) {
        payload.priority = editPriority;
        payload.estimated_cost_ugx = editEstimatedCost.trim()
          ? Number(editEstimatedCost.trim())
          : null;
      }

      const result = await apiFetchJson<{ message?: string; error?: string }>(
        `/api/workshop/jobs/${selectedJob.id}`,
        {
          method: 'PATCH',
          retryOnDbWakeup: true,
          timeoutMs: 26_000,
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(payload),
        },
      );
      const data = result.data;
      if (!result.ok) {
        setActionNotice({
          type: 'error',
          message: result.errorMessage || 'Could not update repair job card.',
        });
        return;
      }

      setActionNotice({
        type: 'success',
        message: data?.message || 'Job card updated.',
      });
      setEditProgressNote('');
      await loadWorkshop();
    } finally {
      setSavingJobEdit(false);
    }
  };

  const handleQuickJobStatus = async (
    nextStatus: 'Open' | 'In Progress' | 'Completed' | 'Delivered',
  ) => {
    if (!selectedJob || selectedJob.status === nextStatus || savingJobEdit) return;
    setSavingJobEdit(true);
    setActionNotice(null);

    try {
      const result = await apiFetchJson<{ message?: string; error?: string }>(
        `/api/workshop/jobs/${selectedJob.id}`,
        {
          method: 'PATCH',
          retryOnDbWakeup: true,
          timeoutMs: 26_000,
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ status: nextStatus }),
        },
      );
      const data = result.data;
      if (!result.ok) {
        setActionNotice({
          type: 'error',
          message: result.errorMessage || 'Could not update repair status.',
        });
        return;
      }

      setEditStatus(nextStatus);
      setActionNotice({
        type: 'success',
        message: data?.message || `Job card updated to ${nextStatus}.`,
      });
      await loadWorkshop();
    } finally {
      setSavingJobEdit(false);
    }
  };

  const getJobStatusTextClass = (status: string) => {
    if (status === 'Completed') return 'text-emerald-300';
    if (status === 'Delivered') return 'text-[#D4AF37]';
    if (status === 'In Progress') return 'text-sky-300';
    return 'text-amber-300';
  };

  const formatJobStatusLabel = (status: string) => {
    if (status === 'Completed') return 'Completed · Ready';
    return status;
  };

  const getIntakeStatusClass = (status: string) => {
    if (status === 'Confirmed' || status === 'Approved') return 'text-emerald-300';
    if (status === 'Cancelled') return 'text-rose-300';
    return 'text-amber-300';
  };

  const handleStatusChange = async (
    endpoint: string,
    status: string,
    successFallback: string,
  ) => {
    setActionNotice(null);
    const result = await apiFetchJson<{ message?: string; error?: string }>(endpoint, {
      method: 'PATCH',
      retryOnDbWakeup: true,
      timeoutMs: 26_000,
      headers: authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ status }),
    });
    const data = result.data;
    if (!result.ok) {
      setActionNotice({
        type: 'error',
        message: result.errorMessage || 'Unable to update status.',
      });
      return;
    }
    setActionNotice({
      type: 'success',
      message: data?.message || successFallback,
    });
    await loadWorkshop();
  };

  const handleCreateStaff = async (e: FormEvent) => {
    e.preventDefault();
    setCreatingStaff(true);
    setActionNotice(null);

    try {
      const result = await apiFetchJson<{
        fieldErrors?: Record<string, string>;
        message?: string;
        error?: string;
      }>('/api/admin/staff', {
        method: 'POST',
        retryOnDbWakeup: true,
        timeoutMs: 26_000,
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          full_name: staffFullName,
          phone: staffPhone,
          email: staffEmail,
          role: staffRole,
          job_title: staffJobTitle,
          specialization: staffSpecialization,
          password: staffPassword,
        }),
      });
      const data = result.data;
      if (!result.ok) {
        const firstFieldErr =
          data?.fieldErrors && typeof data.fieldErrors === 'object'
            ? Object.values(data.fieldErrors).find((v) => typeof v === 'string')
            : null;
        setActionNotice({
          type: 'error',
          message:
            (firstFieldErr as string) || result.errorMessage || 'Could not create staff account.',
        });
        return;
      }

      setStaffFullName('');
      setStaffPhone('');
      setStaffEmail('');
      setStaffJobTitle('');
      setStaffSpecialization('');
      setStaffPassword('');
      setActionNotice({
        type: 'success',
        message: data?.message || 'Staff account created.',
      });
      await loadWorkshop();
    } finally {
      setCreatingStaff(false);
    }
  };

  const handleSaveStaffEdit = async (staffUserId: number) => {
    const draft = staffEdits[staffUserId];
    if (!draft) return;
    setActionNotice(null);

    const result = await apiFetchJson<{ message?: string; error?: string }>(
      `/api/admin/staff/${staffUserId}`,
      {
        method: 'PATCH',
        retryOnDbWakeup: true,
        timeoutMs: 26_000,
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          role: draft.role,
          status: draft.status,
        }),
      },
    );
    const data = result.data;
    if (!result.ok) {
      setActionNotice({
        type: 'error',
        message: result.errorMessage || 'Could not update staff permissions.',
      });
      return;
    }
    setActionNotice({
      type: 'success',
      message: data?.message || 'Staff permissions updated.',
    });
    await loadWorkshop();
  };

  const handleChangeOwnPassword = async (e: FormEvent) => {
    e.preventDefault();
    setActionNotice(null);
    setChangingOwnPassword(true);

    try {
      const result = await apiFetchJson<{
        token?: string;
        fieldErrors?: Record<string, string>;
        message?: string;
        error?: string;
      }>('/api/workshop/account/change-password', {
        method: 'POST',
        retryOnDbWakeup: true,
        timeoutMs: 26_000,
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          current_password: ownCurrentPassword,
          new_password: ownNewPassword,
          confirm_password: ownConfirmPassword,
        }),
      });
      const data = result.data;
      if (!result.ok) {
        if (result.status === 401 && !data?.fieldErrors?.current_password) {
          onSessionExpired?.();
          return;
        }
        const firstErr =
          data?.fieldErrors && typeof data.fieldErrors === 'object'
            ? Object.values(data.fieldErrors).find((v) => typeof v === 'string')
            : null;
        setActionNotice({
          type: 'error',
          message:
            (firstErr as string) || result.errorMessage || 'Could not update your password.',
        });
        return;
      }

      if (typeof data?.token === 'string' && data.token) {
        onStaffCredentialsUpdated?.({ token: data.token });
      }
      setOwnCurrentPassword('');
      setOwnNewPassword('');
      setOwnConfirmPassword('');
      setActionNotice({
        type: 'success',
        message: data?.message || 'Your password has been updated securely.',
      });
    } finally {
      setChangingOwnPassword(false);
    }
  };

  const handleChangeOwnEmail = async (e: FormEvent) => {
    e.preventDefault();
    setActionNotice(null);
    setChangingOwnEmail(true);

    try {
      const result = await apiFetchJson<{
        email?: string;
        fieldErrors?: Record<string, string>;
        message?: string;
        error?: string;
      }>('/api/workshop/account/email', {
        method: 'PATCH',
        retryOnDbWakeup: true,
        timeoutMs: 26_000,
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          new_email: ownNewEmail,
          current_password: ownEmailPassword,
        }),
      });
      const data = result.data;
      if (!result.ok) {
        if (result.status === 401 && !data?.fieldErrors?.current_password) {
          onSessionExpired?.();
          return;
        }
        const firstErr =
          data?.fieldErrors && typeof data.fieldErrors === 'object'
            ? Object.values(data.fieldErrors).find((v) => typeof v === 'string')
            : null;
        setActionNotice({
          type: 'error',
          message:
            (firstErr as string) ||
            result.errorMessage ||
            'Could not update your email address.',
        });
        return;
      }

      if (typeof data?.email === 'string' && data.email) {
        onStaffCredentialsUpdated?.({ email: data.email });
      }
      setOwnNewEmail('');
      setOwnEmailPassword('');
      setActionNotice({
        type: 'success',
        message: data?.message || 'Your sign-in email has been updated.',
      });
      await loadWorkshop();
    } finally {
      setChangingOwnEmail(false);
    }
  };

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-lg border border-white/10 bg-[#121216] p-8 text-center text-sm text-[#D6D3CD]"
      >
        Loading Entebbe Central Garage workshop workspace...
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-6 text-sm text-rose-200">
        <p className="font-semibold">Unable to Load Workshop Data</p>
        <p className="mt-1">{loadError}</p>
        <button
          type="button"
          onClick={() => void loadWorkshop()}
          className="mt-4 rounded-md border border-rose-400/50 px-4 py-2 text-xs font-semibold text-rose-100 hover:bg-rose-500/20 cursor-pointer"
        >
          Retry Connection
        </button>
      </div>
    );
  }

  const openJobsCount = repairJobs.filter((j) => j.status === 'Open').length;
  const inProgressCount = repairJobs.filter((j) => j.status === 'In Progress').length;
  const completedCount = repairJobs.filter(
    (j) => j.status === 'Completed' || j.status === 'Delivered',
  ).length;
  const pendingRequestsCount =
    serviceRequests.filter((r) => r.status === 'Submitted').length +
    appointments.filter((a) => a.status === 'Pending').length;
  const newInquiriesCount = inquiries.filter((i) => i.status === 'New').length;

  const roleHeading =
    staffUser.role === 'super_admin'
      ? 'Super Administrator'
      : staffUser.role === 'admin'
        ? 'Administrator Control'
        : staffUser.role === 'manager' || staffUser.role === 'staff'
          ? 'Workshop Manager'
          : 'Mechanic Workbench';

  const tabs: Array<{ id: WorkshopTab; label: string }> = [
    { id: 'jobs', label: isMechanicOnly ? 'My Assigned Jobs' : 'Job Cards' },
    ...(canManageWorkshop
      ? [
          { id: 'requests' as const, label: 'Requests & Bookings' },
          { id: 'inquiries' as const, label: 'Public Inquiries' },
          { id: 'customers' as const, label: 'Customers & Vehicles' },
          { id: 'staff' as const, label: 'Staff & Mechanics' },
        ]
      : []),
    ...(isAdmin ? [{ id: 'audit' as const, label: 'Audit Logs' }] : []),
    { id: 'account' as const, label: 'Account Security' },
  ];

  return (
    <div className="space-y-6">
      {/* Identity & Top Actions */}
      <div className="flex flex-col justify-between gap-4 rounded-lg border border-[#D4AF37]/30 bg-[#121216] p-6 sm:flex-row sm:items-center">
        <div>
          <p className="font-mono text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
            {roleHeading} · {staffUser.staffCode || `STAFF-${staffUser.userId}`}
          </p>
          <h2 className="font-display mt-1 text-2xl font-bold text-[#F5F3EE]">
            {staffUser.fullName}
          </h2>
          <p className="mt-1 text-xs text-[#A8A29E]">
            {staffUser.jobTitle || staffUser.role} · {staffUser.email} · {staffUser.phoneE164}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => void loadWorkshop()}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-md border border-white/15 px-4 py-2 text-xs font-semibold text-[#F5F3EE] whitespace-nowrap hover:border-[#D4AF37] hover:text-[#D4AF37] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => void onSignedOut()}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-md border border-[#D4AF37]/40 px-4 py-2 text-xs font-semibold text-[#F5F3EE] whitespace-nowrap hover:border-[#D4AF37] hover:text-[#D4AF37] cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* KPI Metrics Row */}
      <div
        className={`grid grid-cols-2 gap-4 ${isMechanicOnly ? 'lg:grid-cols-4' : 'sm:grid-cols-3 lg:grid-cols-5'}`}
      >
        <div className="rounded-lg border border-white/10 bg-[#121216] p-5">
          <p className="text-xs font-medium text-[#A8A29E]">Open Job Cards</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-amber-300">
            {openJobsCount}
          </p>
        </div>
        <div className="rounded-lg border border-white/10 bg-[#121216] p-5">
          <p className="text-xs font-medium text-[#A8A29E]">In Progress</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-sky-300">
            {inProgressCount}
          </p>
        </div>
        <div className="rounded-lg border border-white/10 bg-[#121216] p-5">
          <p className="text-xs font-medium text-[#A8A29E]">Completed / Ready</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-emerald-300">
            {completedCount}
          </p>
        </div>
        {!isMechanicOnly && (
          <div className="rounded-lg border border-white/10 bg-[#121216] p-5">
            <p className="text-xs font-medium text-[#A8A29E]">Pending Intake</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#F5F3EE]">
              {pendingRequestsCount}
            </p>
          </div>
        )}
        <div className="rounded-lg border border-white/10 bg-[#121216] p-5">
          <p className="text-xs font-medium text-[#A8A29E]">
            {isMechanicOnly ? 'Total Assigned' : 'New Inquiries / Customers'}
          </p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#F5F3EE]">
            {isMechanicOnly
              ? repairJobs.length
              : `${newInquiriesCount} · ${customers.length}`}
          </p>
        </div>
      </div>

      {/* Feedback Notice */}
      {actionNotice && (
        <div
          role={actionNotice.type === 'error' ? 'alert' : 'status'}
          aria-live={actionNotice.type === 'error' ? 'assertive' : 'polite'}
          className={`flex items-start justify-between gap-3 rounded-md border p-4 text-sm ${
            actionNotice.type === 'success'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {actionNotice.type === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            )}
            <span>{actionNotice.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-xs underline underline-offset-4 opacity-80 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Flat Underline Tab Bar */}
      <div
        role="tablist"
        aria-label="Workshop portal sections"
        className="flex items-center gap-6 overflow-x-auto border-b border-white/10 pb-px"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`border-b-2 pb-3 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isActive
                  ? 'border-[#D4AF37] text-[#D4AF37]'
                  : 'border-transparent text-[#A8A29E] hover:text-[#F5F3EE]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: JOB CARDS */}
      {activeTab === 'jobs' && (
        <div className="space-y-6">
          {/* Search + Filters + Create Job Button */}
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-1 flex-wrap items-center gap-3">
              <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#A8A29E]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={jobSearch}
                  onChange={(e) => setJobSearch(e.target.value)}
                  placeholder="Search job code, plate, customer..."
                  className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#121216] py-2 pr-3 pl-9 text-sm text-[#F5F3EE] placeholder-[#6B675E] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <select
                aria-label="Filter job status"
                value={jobStatusFilter}
                onChange={(e) => setJobStatusFilter(e.target.value)}
                className="min-h-[42px] rounded-md border border-white/15 bg-[#121216] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="ALL">All Statuses</option>
                <option value="Open">Open</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
                <option value="Delivered">Delivered</option>
              </select>
            </div>

            {canManageWorkshop && (
              <button
                type="button"
                onClick={() => setShowCreateJobForm((prev) => !prev)}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] whitespace-nowrap shrink-0 hover:bg-[#E5C158] cursor-pointer"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{showCreateJobForm ? 'Close Job Form' : 'Open New Job Card'}</span>
              </button>
            )}
          </div>

          {/* Create New Job Card Form (Manager / Admin) */}
          {canManageWorkshop && showCreateJobForm && (
            <form
              onSubmit={handleCreateJobCard}
              className="space-y-4 rounded-lg border border-[#D4AF37]/30 bg-[#121216] p-6"
            >
              <h3 className="font-display text-lg font-bold text-[#F5F3EE]">
                Open Workshop Repair Job Card
              </h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                    Customer Account *
                  </label>
                  <select
                    required
                    value={newJobCustomerId}
                    onChange={(e) => {
                      setNewJobCustomerId(e.target.value);
                      setNewJobVehicleId('');
                    }}
                    className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  >
                    <option value="">Select customer</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.full_name} ({c.account_code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                    Customer Vehicle
                  </label>
                  <select
                    value={newJobVehicleId}
                    onChange={(e) => setNewJobVehicleId(e.target.value)}
                    disabled={!selectedCreateCustomer}
                    className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] disabled:opacity-50 focus:border-[#D4AF37] focus:outline-none"
                  >
                    <option value="">No specific vehicle</option>
                    {selectedCreateCustomer?.vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.plate_number} · {v.make_model}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                    Assign Mechanic
                  </label>
                  <select
                    value={newJobMechanicId}
                    onChange={(e) => setNewJobMechanicId(e.target.value)}
                    className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  >
                    <option value="">Unassigned (assign later)</option>
                    {mechanics.map((m) => (
                      <option key={m.user_id} value={m.user_id}>
                        {m.full_name} ({m.specialization || m.job_title})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="sm:col-span-1">
                  <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                    Job Card Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={newJobTitle}
                    onChange={(e) => setNewJobTitle(e.target.value)}
                    placeholder="e.g. Front Brake & Timing Service"
                    className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] placeholder-[#6B675E] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                    Priority
                  </label>
                  <select
                    value={newJobPriority}
                    onChange={(e) =>
                      setNewJobPriority(e.target.value as 'Normal' | 'Urgent' | 'Critical')
                    }
                    className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  >
                    <option value="Normal">Normal</option>
                    <option value="Urgent">Urgent</option>
                    <option value="Critical">Critical</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                    Estimated Cost (UGX)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    value={newJobCostUgx}
                    onChange={(e) => setNewJobCostUgx(e.target.value)}
                    placeholder="e.g. 350000"
                    className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 font-mono text-sm text-[#F5F3EE] placeholder-[#6B675E] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                  Intake Diagnosis / Inspection Notes
                </label>
                <textarea
                  rows={2}
                  value={newJobDiagnosis}
                  onChange={(e) => setNewJobDiagnosis(e.target.value)}
                  placeholder="Initial symptoms, inspection findings, or customer complaint..."
                  className="w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] placeholder-[#6B675E] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowCreateJobForm(false)}
                  className="min-h-[40px] rounded-md border border-white/15 px-4 py-2 text-xs font-semibold text-[#D6D3CD] hover:border-white/30 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingJob}
                  className="min-h-[40px] rounded-md bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-60 cursor-pointer"
                >
                  {creatingJob ? 'Creating Job Card...' : 'Save Job Card'}
                </button>
              </div>
            </form>
          )}

          {/* Split Job List + Selected Job Inspector */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Job Card List */}
            <div className="rounded-lg border border-white/10 bg-[#121216] p-5 lg:col-span-5">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h3 className="font-display text-lg font-bold text-[#F5F3EE]">
                  {isMechanicOnly ? 'Assigned Job Queue' : 'Workshop Job Cards'}
                </h3>
                <span className="font-mono text-xs tabular-nums text-[#A8A29E]">
                  {filteredJobs.length} shown
                </span>
              </div>

              {filteredJobs.length === 0 ? (
                <p className="mt-5 text-sm leading-relaxed text-[#A8A29E]">
                  {isMechanicOnly
                    ? 'No repair job cards are currently assigned to your mechanic account.'
                    : 'No repair job cards match the current filter.'}
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-white/10">
                  {filteredJobs.map((job) => {
                    const isSelected = job.id === selectedJobId;
                    return (
                      <li key={job.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedJobId(job.id)}
                          className={`w-full rounded-md px-3 py-3 text-left transition-colors cursor-pointer ${
                            isSelected ? 'bg-[#D4AF37]/12' : 'hover:bg-white/5'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-bold tabular-nums text-[#D4AF37]">
                              {job.job_code} · {job.priority}
                            </span>
                            <span
                              className={`font-mono text-xs font-semibold ${getJobStatusTextClass(job.status)}`}
                            >
                              {formatJobStatusLabel(job.status)}
                            </span>
                          </div>
                          <p className="mt-1 text-sm font-semibold text-[#F5F3EE]">{job.title}</p>
                          <p className="mt-1 text-xs text-[#A8A29E]">
                            {job.customer_name || 'Customer'}
                            {job.vehicle_plate ? ` · ${job.vehicle_plate}` : ''}
                            {job.assigned_mechanic_name
                              ? ` · Mech: ${job.assigned_mechanic_name}`
                              : ' · Unassigned'}
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Selected Job Inspector & Update Form */}
            <div className="rounded-lg border border-white/10 bg-[#121216] p-6 lg:col-span-7">
              {!selectedJob ? (
                <div className="flex min-h-[240px] flex-col items-center justify-center text-center text-sm text-[#A8A29E]">
                  <Wrench className="h-7 w-7 text-[#D4AF37]/60" aria-hidden="true" />
                  <p className="mt-3">Select a job card to view inspection notes and log progress.</p>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="border-b border-white/10 pb-4">
                    <p className="font-mono text-xs font-semibold text-[#D4AF37]">
                      {selectedJob.job_code} ·{' '}
                      <span className={getJobStatusTextClass(selectedJob.status)}>
                        {formatJobStatusLabel(selectedJob.status)}
                      </span>{' '}
                      · Priority: {selectedJob.priority}
                    </p>
                    <h3 className="font-display mt-1 text-xl font-bold text-[#F5F3EE]">
                      {selectedJob.title}
                    </h3>
                    <p className="mt-1 text-xs text-[#D6D3CD]">
                      Client: {selectedJob.customer_name} ({selectedJob.customer_code} ·{' '}
                      {selectedJob.customer_phone})
                      {selectedJob.vehicle_plate
                        ? ` · Vehicle: ${selectedJob.vehicle_plate} (${selectedJob.vehicle_make_model || ''})`
                        : ''}
                    </p>
                  </div>

                  {/* One-Tap Repair Status Bar */}
                  <div className="rounded-md border border-white/10 bg-[#09090B] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#D6D3CD]">
                        Quick Status Update (Updates Customer View Instantly)
                      </p>
                      <span className="text-[11px] text-[#A8A29E]">
                        Completed cars sync to Service History
                      </span>
                    </div>
                    <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {(
                        [
                          { value: 'Open', label: 'Open' },
                          { value: 'In Progress', label: 'In Progress' },
                          { value: 'Completed', label: 'Mark Completed' },
                          { value: 'Delivered', label: 'Mark Delivered' },
                        ] as const
                      ).map((step) => {
                        const isActive = selectedJob.status === step.value;
                        const activeStyle =
                          step.value === 'Completed'
                            ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-200'
                            : step.value === 'Delivered'
                              ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#D4AF37]'
                              : step.value === 'In Progress'
                                ? 'border-sky-400/70 bg-sky-500/15 text-sky-200'
                                : 'border-amber-400/70 bg-amber-500/15 text-amber-200';
                        return (
                          <button
                            key={step.value}
                            type="button"
                            disabled={savingJobEdit || isActive}
                            onClick={() => void handleQuickJobStatus(step.value)}
                            className={`min-h-[38px] rounded-md border px-2.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                              isActive
                                ? activeStyle
                                : 'border-white/15 bg-[#121216] text-[#D6D3CD] hover:border-[#D4AF37] hover:text-[#F5F3EE] cursor-pointer disabled:opacity-50'
                            }`}
                          >
                            {isActive
                              ? `✓ ${step.value === 'Completed' ? 'Completed' : step.value === 'Delivered' ? 'Delivered' : step.label}`
                              : step.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Mechanic Assignment Box (Manager / Admin Only) */}
                  {canManageWorkshop && (
                    <div className="rounded-md border border-white/10 bg-[#09090B] p-4">
                      <label className="block text-xs font-semibold text-[#D6D3CD]">
                        Assigned Workshop Mechanic
                      </label>
                      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                        <select
                          value={editAssignedMechanicId}
                          onChange={(e) => setEditAssignedMechanicId(e.target.value)}
                          className="min-h-[40px] flex-1 rounded-md border border-white/15 bg-[#121216] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                        >
                          <option value="">Unassigned</option>
                          {mechanics.map((m) => (
                            <option key={m.user_id} value={m.user_id}>
                              {m.full_name} ({m.specialization || m.job_title})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={savingAssignment}
                          onClick={() => void handleAssignMechanic()}
                          className="min-h-[40px] rounded-md border border-[#D4AF37]/50 px-4 py-2 text-xs font-semibold text-[#D4AF37] whitespace-nowrap hover:bg-[#D4AF37] hover:text-[#09090B] disabled:opacity-60 cursor-pointer"
                        >
                          {savingAssignment ? 'Saving...' : 'Save Assignment'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Job Update Form */}
                  <form onSubmit={handleUpdateJobCard} className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                          Repair Status
                        </label>
                        <select
                          value={editStatus}
                          onChange={(e) => setEditStatus(e.target.value)}
                          className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                        >
                          <option value="Open">Open</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Completed">Completed</option>
                          <option value="Delivered">Delivered</option>
                        </select>
                      </div>

                      {canManageWorkshop && (
                        <>
                          <div>
                            <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                              Priority
                            </label>
                            <select
                              value={editPriority}
                              onChange={(e) => setEditPriority(e.target.value)}
                              className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                            >
                              <option value="Normal">Normal</option>
                              <option value="Urgent">Urgent</option>
                              <option value="Critical">Critical</option>
                            </select>
                          </div>

                          <div>
                            <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                              Estimated Cost (UGX)
                            </label>
                            <input
                              type="number"
                              min={0}
                              step={1000}
                              value={editEstimatedCost}
                              onChange={(e) => setEditEstimatedCost(e.target.value)}
                              className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 font-mono text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                            />
                          </div>
                        </>
                      )}
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                        Diagnosis Findings
                      </label>
                      <textarea
                        rows={2}
                        value={editDiagnosis}
                        onChange={(e) => setEditDiagnosis(e.target.value)}
                        className="w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                        Work Performed &amp; Parts Replaced
                      </label>
                      <textarea
                        rows={2}
                        value={editWorkNotes}
                        onChange={(e) => setEditWorkNotes(e.target.value)}
                        placeholder="Record repairs done, parts fitted, or test-drive verification..."
                        className="w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] placeholder-[#6B675E] focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                        Progress Log Entry (Optional note for timeline)
                      </label>
                      <input
                        type="text"
                        value={editProgressNote}
                        onChange={(e) => setEditProgressNote(e.target.value)}
                        placeholder="e.g. Completed radiator pressure test; awaiting road check."
                        className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] placeholder-[#6B675E] focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={savingJobEdit}
                      className="min-h-[44px] w-full rounded-md bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-60 cursor-pointer"
                    >
                      {savingJobEdit ? 'Saving Progress...' : 'Save Job Card Update'}
                    </button>
                  </form>

                  {/* Timeline */}
                  <div className="border-t border-white/10 pt-4">
                    <h4 className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
                      Job Progress History
                    </h4>
                    {updatesLoading ? (
                      <p className="mt-2 text-xs text-[#A8A29E]">Loading progress history...</p>
                    ) : jobUpdates.length === 0 ? (
                      <p className="mt-2 text-xs text-[#A8A29E]">No progress entries yet.</p>
                    ) : (
                      <ul className="mt-3 max-h-56 space-y-2 overflow-y-auto pr-1 text-xs">
                        {jobUpdates.map((entry) => (
                          <li
                            key={entry.id}
                            className="rounded border border-white/10 bg-[#09090B] px-3 py-2"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono font-semibold text-[#F5F3EE]">
                                {entry.previous_status
                                  ? `${entry.previous_status} → ${entry.new_status}`
                                  : entry.new_status}
                              </span>
                              <span className="font-mono tabular-nums text-[#A8A29E]">
                                {entry.recorded_at_eat_display}
                              </span>
                            </div>
                            <p className="mt-1 text-[#D6D3CD]">{entry.progress_note}</p>
                            {entry.actor_name && (
                              <p className="mt-0.5 text-[#A8A29E]">
                                Updated by {entry.actor_name} ({entry.actor_role})
                              </p>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SERVICE REQUESTS & APPOINTMENTS (Manager / Admin) */}
      {activeTab === 'requests' && canManageWorkshop && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-lg border border-white/10 bg-[#121216] p-6">
            <div className="flex items-center gap-2 border-b border-white/10 pb-3">
              <ClipboardList className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
              <h3 className="font-display text-lg font-bold text-[#F5F3EE]">
                Customer Service Requests
              </h3>
            </div>
            {serviceRequests.length === 0 ? (
              <p className="mt-4 text-sm text-[#A8A29E]">No customer service requests logged yet.</p>
            ) : (
              <ul className="mt-4 divide-y divide-white/10">
                {serviceRequests.map((reqItem) => (
                  <li key={reqItem.id} className="space-y-2 py-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-[#F5F3EE]">
                        {reqItem.service_type} ·{' '}
                        <span className={getIntakeStatusClass(reqItem.status)}>
                          {reqItem.status}
                        </span>
                      </p>
                      <span className="font-mono text-xs tabular-nums text-[#A8A29E]">
                        {reqItem.created_at_eat_display}
                      </span>
                    </div>
                    <p className="text-xs text-[#A8A29E]">
                      {reqItem.customer_name} ({reqItem.customer_code})
                      {reqItem.vehicle_plate ? ` · ${reqItem.vehicle_plate}` : ''}
                    </p>
                    <p className="text-xs text-[#D6D3CD]">{reqItem.description}</p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <select
                        aria-label={`Status for service request ${reqItem.id}`}
                        value={reqItem.status}
                        onChange={(e) =>
                          void handleStatusChange(
                            `/api/workshop/service-requests/${reqItem.id}/status`,
                            e.target.value,
                            'Service request status updated.',
                          )
                        }
                        className="rounded border border-white/15 bg-[#09090B] px-2.5 py-1.5 text-xs text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                      >
                        <option value="Submitted">Submitted</option>
                        <option value="Reviewed">Reviewed</option>
                        <option value="Approved">Approved</option>
                        <option value="Cancelled">Cancelled</option>
                      </select>
                      {(reqItem.status === 'Submitted' || reqItem.status === 'Reviewed') && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleStatusChange(
                              `/api/workshop/service-requests/${reqItem.id}/status`,
                              'Approved',
                              'Service request approved.',
                            )
                          }
                          className="rounded border border-emerald-400/50 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/15 cursor-pointer"
                        >
                          Mark Approved
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          openPreFilledJobForm({
                            customerId: reqItem.customer_id,
                            vehicleId: reqItem.vehicle_id,
                            serviceRequestId: reqItem.id,
                            title: reqItem.service_type,
                            diagnosisNotes: reqItem.description,
                          })
                        }
                        className="rounded border border-[#D4AF37]/40 px-3 py-1.5 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#09090B] cursor-pointer"
                      >
                        Open Job Card
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-lg border border-white/10 bg-[#121216] p-6">
            <div className="flex items-center gap-2 border-b border-white/10 pb-3">
              <CalendarClock className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
              <h3 className="font-display text-lg font-bold text-[#F5F3EE]">
                Appointment Bookings
              </h3>
            </div>
            {appointments.length === 0 ? (
              <p className="mt-4 text-sm text-[#A8A29E]">No appointment bookings logged yet.</p>
            ) : (
              <ul className="mt-4 divide-y divide-white/10">
                {appointments.map((appt) => (
                  <li key={appt.id} className="space-y-2 py-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-[#F5F3EE]">
                        <span className="font-mono">{appt.preferred_date}</span> ·{' '}
                        {appt.preferred_time} ·{' '}
                        <span className={getIntakeStatusClass(appt.status)}>{appt.status}</span>
                      </p>
                    </div>
                    <p className="text-xs text-[#A8A29E]">
                      {appt.customer_name} ({appt.customer_code})
                      {appt.vehicle_plate ? ` · ${appt.vehicle_plate}` : ''}
                    </p>
                    <p className="text-xs text-[#D6D3CD]">{appt.reason}</p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <select
                        aria-label={`Status for appointment ${appt.id}`}
                        value={appt.status}
                        onChange={(e) =>
                          void handleStatusChange(
                            `/api/workshop/appointments/${appt.id}/status`,
                            e.target.value,
                            'Appointment status updated.',
                          )
                        }
                        className="rounded border border-white/15 bg-[#09090B] px-2.5 py-1.5 text-xs text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                      >
                        <option value="Pending">Pending</option>
                        <option value="Confirmed">Confirmed</option>
                        <option value="Rescheduled">Rescheduled</option>
                        <option value="Cancelled">Cancelled</option>
                      </select>
                      {(appt.status === 'Pending' || appt.status === 'Rescheduled') && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleStatusChange(
                              `/api/workshop/appointments/${appt.id}/status`,
                              'Confirmed',
                              'Appointment confirmed.',
                            )
                          }
                          className="rounded border border-emerald-400/50 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/15 cursor-pointer"
                        >
                          Mark Confirmed
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          openPreFilledJobForm({
                            customerId: appt.customer_id,
                            vehicleId: appt.vehicle_id,
                            appointmentId: appt.id,
                            title: appt.reason,
                            diagnosisNotes: `Booked for ${appt.preferred_date} (${appt.preferred_time}).`,
                          })
                        }
                        className="rounded border border-[#D4AF37]/40 px-3 py-1.5 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#09090B] cursor-pointer"
                      >
                        Open Job Card
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: PUBLIC CONTACT INQUIRIES */}
      {activeTab === 'inquiries' && canManageWorkshop && (
        <div className="rounded-lg border border-white/10 bg-[#121216] p-6">
          <div className="flex items-center gap-2 border-b border-white/10 pb-3">
            <MailCheck className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
            <h3 className="font-display text-lg font-bold text-[#F5F3EE]">
              Public Contact Inquiries
            </h3>
          </div>
          {inquiries.length === 0 ? (
            <p className="mt-4 text-sm text-[#A8A29E]">
              No public service inquiries submitted via the Contact page yet.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-white/10">
              {inquiries.map((inq) => (
                <li
                  key={inq.id}
                  className="flex flex-col justify-between gap-3 py-4 text-sm sm:flex-row sm:items-start"
                >
                  <div className="space-y-1">
                    <p className="font-semibold text-[#F5F3EE]">
                      <span className="font-mono text-[#D4AF37]">{inq.reference_code}</span> ·{' '}
                      {inq.full_name} · {inq.service_category}
                    </p>
                    <p className="font-mono text-xs text-[#A8A29E]">
                      {inq.phone_e164}
                      {inq.email ? ` · ${inq.email}` : ''}
                      {inq.vehicle_summary ? ` · Vehicle: ${inq.vehicle_summary}` : ''}
                      {inq.preferred_date ? ` · Preferred: ${inq.preferred_date}` : ''}
                    </p>
                    <p className="text-xs text-[#D6D3CD]">{inq.notes}</p>
                    <p className="font-mono text-xs text-[#A8A29E]">{inq.created_at_eat_display}</p>
                  </div>

                  <select
                    aria-label={`Status for inquiry ${inq.reference_code}`}
                    value={inq.status}
                    onChange={(e) =>
                      void handleStatusChange(
                        `/api/workshop/inquiries/${inq.id}/status`,
                        e.target.value,
                        'Inquiry status updated.',
                      )
                    }
                    className="min-h-[38px] rounded border border-white/15 bg-[#09090B] px-3 py-1.5 text-xs font-semibold text-[#F5F3EE] shrink-0 focus:border-[#D4AF37] focus:outline-none"
                  >
                    <option value="New">New</option>
                    <option value="Contacted">Contacted</option>
                    <option value="Converted">Converted</option>
                    <option value="Archived">Archived</option>
                  </select>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* TAB 4: CUSTOMERS & VEHICLES DIRECTORY */}
      {activeTab === 'customers' && canManageWorkshop && (
        <div className="space-y-4 rounded-lg border border-white/10 bg-[#121216] p-6">
          <div className="flex flex-col justify-between gap-3 border-b border-white/10 pb-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
              <h3 className="font-display text-lg font-bold text-[#F5F3EE]">
                Customer &amp; Vehicle Directory
              </h3>
            </div>
            <div className="relative w-full sm:max-w-xs">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#A8A29E]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Search customer, code, plate..."
                className="min-h-[40px] w-full rounded-md border border-white/15 bg-[#09090B] py-2 pr-3 pl-9 text-sm text-[#F5F3EE] placeholder-[#6B675E] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
          </div>

          {filteredCustomers.length === 0 ? (
            <p className="text-sm text-[#A8A29E]">No matching customer accounts found.</p>
          ) : (
            <ul className="divide-y divide-white/10">
              {filteredCustomers.map((cust) => (
                <li
                  key={cust.id}
                  className="flex flex-col justify-between gap-3 py-4 text-sm sm:flex-row sm:items-start"
                >
                  <div className="space-y-1">
                    <p className="font-semibold text-[#F5F3EE]">
                      {cust.full_name} ·{' '}
                      <span className="font-mono text-[#D4AF37]">{cust.account_code}</span>
                    </p>
                    <p className="font-mono text-xs text-[#A8A29E]">
                      {cust.phone_e164} · {cust.email}
                      {cust.home_area ? ` · ${cust.home_area}` : ''}
                    </p>
                    {cust.vehicles.length > 0 ? (
                      <p className="font-mono text-xs text-[#D6D3CD]">
                        Vehicles:{' '}
                        {cust.vehicles
                          .map(
                            (v) =>
                              `${v.plate_number} (${v.make_model}${v.vehicle_year ? ` ${v.vehicle_year}` : ''})`,
                          )
                          .join(' · ')}
                      </p>
                    ) : (
                      <p className="text-xs text-[#A8A29E]">No registered vehicles yet.</p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      openPreFilledJobForm({
                        customerId: cust.id,
                        vehicleId: cust.vehicles[0]?.id ?? null,
                      })
                    }
                    className="min-h-[38px] rounded border border-[#D4AF37]/40 px-3.5 py-1.5 text-xs font-semibold text-[#D4AF37] whitespace-nowrap shrink-0 hover:bg-[#D4AF37] hover:text-[#09090B] cursor-pointer"
                  >
                    Open Job Card
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* TAB 5: STAFF & MECHANIC MANAGEMENT */}
      {activeTab === 'staff' && canManageWorkshop && (
        <div className="space-y-6">
          {isAdmin && (
            <form
              onSubmit={handleCreateStaff}
              className="space-y-4 rounded-lg border border-[#D4AF37]/30 bg-[#121216] p-6"
            >
              <div className="flex items-center gap-2">
                <UserCog className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
                <h3 className="font-display text-lg font-bold text-[#F5F3EE]">
                  Provision Workshop Staff or Mechanic Account
                </h3>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={staffFullName}
                    onChange={(e) => setStaffFullName(e.target.value)}
                    placeholder="e.g. Peter Ssempijja"
                    className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                    Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={staffPhone}
                    onChange={(e) => setStaffPhone(e.target.value)}
                    placeholder="+256772..."
                    className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 font-mono text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={staffEmail}
                    onChange={(e) => setStaffEmail(e.target.value)}
                    placeholder="staff@entebbecentralgarage.ug"
                    className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                    Access Role *
                  </label>
                  <select
                    value={staffRole}
                    onChange={(e) =>
                      setStaffRole(
                        e.target.value as 'mechanic' | 'manager' | 'admin' | 'super_admin',
                      )
                    }
                    className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  >
                    <option value="mechanic">Mechanic</option>
                    <option value="manager">Manager</option>
                    {isSuperAdmin && <option value="admin">Administrator</option>}
                    {isSuperAdmin && <option value="super_admin">Super Administrator</option>}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                    Job Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={staffJobTitle}
                    onChange={(e) => setStaffJobTitle(e.target.value)}
                    placeholder="e.g. Senior Diagnostic Mechanic"
                    className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                    Specialization
                  </label>
                  <input
                    type="text"
                    value={staffSpecialization}
                    onChange={(e) => setStaffSpecialization(e.target.value)}
                    placeholder="e.g. Engine & ECU"
                    className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                    Temporary Password *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={staffPassword}
                    onChange={(e) => setStaffPassword(e.target.value)}
                    placeholder="Min 8 chars: upper, lower, digit & symbol"
                    className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={creatingStaff}
                className="min-h-[42px] rounded-md bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-60 cursor-pointer"
              >
                {creatingStaff ? 'Creating Account...' : 'Create Workshop Account'}
              </button>
            </form>
          )}

          <div className="rounded-lg border border-white/10 bg-[#121216] p-6">
            <h3 className="font-display border-b border-white/10 pb-3 text-lg font-bold text-[#F5F3EE]">
              Workshop Staff &amp; Mechanics Directory
            </h3>
            {staffList.length === 0 ? (
              <p className="mt-4 text-sm text-[#A8A29E]">No staff accounts registered.</p>
            ) : (
              <ul className="mt-4 divide-y divide-white/10">
                {staffList.map((member) => {
                  const editState = staffEdits[member.user_id] ?? {
                    role: member.role,
                    status: member.status,
                  };
                  const isSelf = member.user_id === staffUser.userId;

                  return (
                    <li
                      key={member.user_id}
                      className="flex flex-col justify-between gap-3 py-4 text-sm sm:flex-row sm:items-center"
                    >
                      <div>
                        <p className="font-semibold text-[#F5F3EE]">
                          <span className="font-mono text-[#D4AF37]">{member.staff_code}</span> ·{' '}
                          {member.full_name} · {member.job_title}
                        </p>
                        <p className="mt-0.5 font-mono text-xs text-[#A8A29E]">
                          {member.role} · {member.status} · {member.email} · {member.phone_e164}
                          {member.specialization ? ` · ${member.specialization}` : ''}
                          {member.last_login_at_eat_display
                            ? ` · Last login: ${member.last_login_at_eat_display}`
                            : ''}
                        </p>
                      </div>

                      {isAdmin && (isSuperAdmin || (member.role !== 'admin' && member.role !== 'super_admin')) && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <select
                            aria-label={`Role for ${member.full_name}`}
                            value={editState.role}
                            disabled={isSelf}
                            onChange={(e) =>
                              setStaffEdits((prev) => ({
                                ...prev,
                                [member.user_id]: { ...editState, role: e.target.value },
                              }))
                            }
                            className="rounded border border-white/15 bg-[#09090B] px-2.5 py-1.5 text-xs text-[#F5F3EE] disabled:opacity-50"
                          >
                            <option value="mechanic">mechanic</option>
                            <option value="manager">manager</option>
                            {isSuperAdmin && <option value="admin">admin</option>}
                            {isSuperAdmin && <option value="super_admin">super_admin</option>}
                          </select>

                          <select
                            aria-label={`Status for ${member.full_name}`}
                            value={editState.status}
                            disabled={isSelf}
                            onChange={(e) =>
                              setStaffEdits((prev) => ({
                                ...prev,
                                [member.user_id]: { ...editState, status: e.target.value },
                              }))
                            }
                            className="rounded border border-white/15 bg-[#09090B] px-2.5 py-1.5 text-xs text-[#F5F3EE] disabled:opacity-50"
                          >
                            <option value="active">active</option>
                            <option value="inactive">inactive</option>
                            <option value="suspended">suspended</option>
                          </select>

                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() => void handleSaveStaffEdit(member.user_id)}
                              className="rounded border border-[#D4AF37]/40 px-3 py-1.5 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#09090B] cursor-pointer"
                            >
                              Save
                            </button>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: SECURITY AUDIT LOGS (Admin Only) */}
      {activeTab === 'audit' && isAdmin && (() => {
        const needle = auditSearch.trim().toLowerCase();
        const filteredAuditLogs = needle
          ? auditLogs.filter(
              (log) =>
                log.action.toLowerCase().includes(needle) ||
                log.details.toLowerCase().includes(needle) ||
                log.occurred_at_eat_display.toLowerCase().includes(needle),
            )
          : auditLogs;

        const escapeCsvCell = (raw: string | number | null): string => {
          const text = raw === null || raw === undefined ? '' : String(raw);
          const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
          return `"${safe.replaceAll('"', '""')}"`;
        };

        const handleExportAuditCsv = () => {
          const headers = ['ID', 'Occurred (EAT)', 'Action', 'Actor User ID', 'Customer ID', 'Details'];
          const rows = filteredAuditLogs.map((log) =>
            [
              escapeCsvCell(log.id),
              escapeCsvCell(log.occurred_at_eat_display),
              escapeCsvCell(log.action),
              escapeCsvCell(log.actor_user_id),
              escapeCsvCell(log.target_customer_id),
              escapeCsvCell(log.details),
            ].join(','),
          );
          const csv = [headers.join(','), ...rows].join('\r\n');
          const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `ecg-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          URL.revokeObjectURL(url);
        };

        return (
          <div className="rounded-lg border border-white/10 bg-[#121216] p-6">
            <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-4 sm:flex-row sm:items-center">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
                <h3 className="font-display text-lg font-bold text-[#F5F3EE]">
                  System Security &amp; Operations Audit Log
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#A8A29E]"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={auditSearch}
                    onChange={(e) => setAuditSearch(e.target.value)}
                    placeholder="Filter action or details..."
                    aria-label="Filter audit logs"
                    className="min-h-[38px] w-full rounded-md border border-white/15 bg-[#09090B] py-1.5 pr-3 pl-8 text-xs text-[#F5F3EE] placeholder-[#6B675E] focus:border-[#D4AF37] focus:outline-none sm:w-56"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleExportAuditCsv}
                  disabled={filteredAuditLogs.length === 0}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[#D4AF37]/40 px-3.5 py-1.5 text-xs font-semibold text-[#F5F3EE] transition-colors hover:border-[#D4AF37] hover:text-[#D4AF37] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
                  <span>Export CSV ({filteredAuditLogs.length})</span>
                </button>
              </div>
            </div>
            {filteredAuditLogs.length === 0 ? (
              <p className="mt-4 text-sm text-[#A8A29E]">
                {auditLogs.length === 0
                  ? 'No audit log entries recorded yet.'
                  : 'No audit log entries match your filter.'}
              </p>
            ) : (
              <ul className="mt-4 max-h-[540px] space-y-2 overflow-y-auto pr-1 text-xs">
                {filteredAuditLogs.map((log) => (
                  <li
                    key={log.id}
                    className="rounded border border-white/10 bg-[#09090B] px-3.5 py-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-[#D4AF37]">
                        {log.action}
                      </span>
                      <span className="font-mono tabular-nums text-[#A8A29E]">
                        {log.occurred_at_eat_display}
                      </span>
                    </div>
                    <p className="mt-1 text-[#D6D3CD]">{log.details}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })()}

      {/* TAB 7: MY ACCOUNT SECURITY (Change Own Password & Email) */}
      {activeTab === 'account' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-lg border border-[#D4AF37]/30 bg-[#121216] p-6">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
                <h3 className="font-display text-lg font-bold text-[#F5F3EE]">
                  Change Account Password
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowOwnPasswords((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs text-[#A8A29E] hover:text-[#D4AF37] cursor-pointer"
              >
                {showOwnPasswords ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Hide</span>
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Show</span>
                  </>
                )}
              </button>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#A8A29E]">
              Use a unique strong password never used on Gmail, social media, or other accounts
              (8+ characters with uppercase, lowercase, number, and symbol). Changing your password
              signs out all old browser sessions automatically.
            </p>

            <form onSubmit={handleChangeOwnPassword} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#D6D3CD]">
                  Current Password
                </label>
                <input
                  type={showOwnPasswords ? 'text' : 'password'}
                  required
                  value={ownCurrentPassword}
                  onChange={(e) => setOwnCurrentPassword(e.target.value)}
                  className="w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  placeholder="Enter your current password"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#D6D3CD]">
                  New Unique Password
                </label>
                <input
                  type={showOwnPasswords ? 'text' : 'password'}
                  required
                  value={ownNewPassword}
                  onChange={(e) => setOwnNewPassword(e.target.value)}
                  className="w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  placeholder="Strong unique password (e.g. Ecg#Admin2026!)"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#D6D3CD]">
                  Confirm New Password
                </label>
                <input
                  type={showOwnPasswords ? 'text' : 'password'}
                  required
                  value={ownConfirmPassword}
                  onChange={(e) => setOwnConfirmPassword(e.target.value)}
                  className="w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  placeholder="Re-enter your new password"
                />
              </div>
              <button
                type="submit"
                disabled={changingOwnPassword}
                className="inline-flex min-h-[42px] w-full items-center justify-center rounded-md bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-60 cursor-pointer"
              >
                {changingOwnPassword ? 'Updating Password...' : 'Update Password Securely'}
              </button>
            </form>
          </div>

          <div className="rounded-lg border border-white/10 bg-[#121216] p-6">
            <div className="flex items-center gap-2 border-b border-white/10 pb-3">
              <Mail className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
              <h3 className="font-display text-lg font-bold text-[#F5F3EE]">
                Update Sign-In Email Address
              </h3>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#A8A29E]">
              Current sign-in email:{' '}
              <span className="font-mono font-semibold text-[#F5F3EE]">{staffUser.email}</span>.
              Updating it changes your login email across your user, staff, and administrator
              records immediately.
            </p>

            <form onSubmit={handleChangeOwnEmail} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#D6D3CD]">
                  New Email Address
                </label>
                <input
                  type="email"
                  required
                  value={ownNewEmail}
                  onChange={(e) => setOwnNewEmail(e.target.value)}
                  className="w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  placeholder="admin@entebbecentralgarage.com"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#D6D3CD]">
                  Confirm with Current Password
                </label>
                <input
                  type="password"
                  required
                  value={ownEmailPassword}
                  onChange={(e) => setOwnEmailPassword(e.target.value)}
                  className="w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  placeholder="Enter your current password to confirm"
                />
              </div>
              <button
                type="submit"
                disabled={changingOwnEmail}
                className="inline-flex min-h-[42px] w-full items-center justify-center rounded-md border border-[#D4AF37]/50 bg-transparent px-4 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-[#09090B] disabled:opacity-60 cursor-pointer"
              >
                {changingOwnEmail ? 'Saving New Email...' : 'Update Sign-In Email'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
