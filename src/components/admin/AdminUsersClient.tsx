"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Alert,
  Badge,
  Button,
  Card,
  Flex,
  PasswordField,
  SelectField,
  SwitchField,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Text,
  TextAreaField,
  TextField,
} from "@aws-amplify/ui-react";
import {
  Ban,
  Check,
  Copy,
  KeyRound,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { ModalDialog } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import { BIO_MAX_LENGTH } from "@/lib/auth/profile-access";
import { getInitials } from "@/lib/utils";

interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  avatarColor?: string;
  avatarFileId?: string | null;
  teacherCode?: string | null;
  assignedTeacherId?: string | null;
  ieltsAccessEnabled?: boolean;
  classroomId?: string | null;
  classroomTitle?: string | null;
  classroomIsIelts?: boolean;
  bio?: string;
  targetBand?: number | null;
  isActive: boolean;
  createdAt: string;
}

interface AdminClassroomOption {
  id: string;
  title: string;
  teacherId: string;
  isIeltsClass: boolean;
  isArchived: boolean;
}

export function AdminUsersClient({
  initialUsers,
  classrooms = [],
  currentAdminId,
}: {
  initialUsers: AdminUserRow[];
  classrooms?: AdminClassroomOption[];
  currentAdminId?: string;
}) {
  const router = useRouter();
  const { t } = useLocale();
  const [users, setUsers] = useState(initialUsers);
  const [search, setSearch] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [regenId, setRegenId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"STUDENT" | "TEACHER" | "ADMIN">("TEACHER");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Edit user modal state
  const [editTarget, setEditTarget] = useState<AdminUserRow | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editRole, setEditRole] = useState<"STUDENT" | "TEACHER" | "ADMIN">("STUDENT");
  const [editActive, setEditActive] = useState(true);
  const [editBio, setEditBio] = useState("");
  const [editTargetBand, setEditTargetBand] = useState("");
  const [editAssignedTeacherId, setEditAssignedTeacherId] = useState("");
  const [editClassroomId, setEditClassroomId] = useState("");
  const [editIeltsAccessEnabled, setEditIeltsAccessEnabled] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editBusy, setEditBusy] = useState(false);

  // Delete user modal state
  const [deleteTarget, setDeleteTarget] = useState<AdminUserRow | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Password reset modal state
  const [resetTarget, setResetTarget] = useState<AdminUserRow | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);

  useEffect(() => {
    setUsers(initialUsers);
  }, [initialUsers]);

  const teacherOptions = useMemo(() => {
    const activeStaff = users.filter(
      (u) => (u.role === "TEACHER" || u.role === "ADMIN") && u.isActive,
    );
    if (
      editTarget?.assignedTeacherId &&
      !activeStaff.some((u) => u.id === editTarget.assignedTeacherId)
    ) {
      const currentAssigned = users.find((u) => u.id === editTarget.assignedTeacherId);
      if (currentAssigned) {
        return [...activeStaff, currentAssigned];
      }
    }
    return activeStaff;
  }, [users, editTarget]);

  const activeClassrooms = useMemo(
    () => classrooms.filter((c) => !c.isArchived),
    [classrooms],
  );

  const selectedClassroom = useMemo(
    () => activeClassrooms.find((c) => c.id === editClassroomId) ?? null,
    [activeClassrooms, editClassroomId],
  );

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.teacherCode && u.teacherCode.toLowerCase().includes(q)),
    );
  }, [users, search]);

  function openEditModal(u: AdminUserRow) {
    setEditTarget(u);
    setEditName(u.name);
    setEditEmail(u.email);
    setEditRole((u.role as "STUDENT" | "TEACHER" | "ADMIN") || "STUDENT");
    setEditActive(u.isActive);
    setEditBio(u.bio ?? "");
    setEditTargetBand(u.targetBand != null ? String(u.targetBand) : "");
    setEditAssignedTeacherId(u.assignedTeacherId ?? "");
    setEditClassroomId(u.classroomId ?? "");
    setEditIeltsAccessEnabled(Boolean(u.ieltsAccessEnabled));
    setEditError(null);
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, role }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? t.admin.createUserFailed);
        return;
      }
      setUsers((prev) => [
        {
          ...data.user,
          bio: "",
          targetBand: null,
          assignedTeacherId: null,
          createdAt: String(data.user.createdAt),
        },
        ...prev,
      ]);
      setNotice(`${t.admin.createAccount}: ${data.user.email}`);
      setName("");
      setEmail("");
      setPassword("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleEditSave(e: FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setEditError(null);
    setEditBusy(true);
    try {
      const isSelf = editTarget.id === currentAdminId;
      const payload: Record<string, unknown> = {
        name: editName.trim(),
        email: editEmail.trim(),
        bio: editBio,
      };
      if (!isSelf) {
        payload.role = editRole;
        payload.isActive = editActive;
      }
      if (editRole === "STUDENT") {
        payload.assignedTeacherId = editAssignedTeacherId || null;
        payload.classroomId = editClassroomId || null;
        payload.ieltsAccessEnabled = editIeltsAccessEnabled;
        payload.targetBand = editTargetBand ? Number(editTargetBand) : null;
      } else {
        payload.assignedTeacherId = null;
        payload.classroomId = null;
        payload.ieltsAccessEnabled = false;
        payload.targetBand = null;
      }

      const res = await fetch(`/api/admin/users/${editTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditError(data.error ?? t.admin.updateUserFailed);
        return;
      }
      setUsers((prev) =>
        prev.map((row) =>
          row.id === editTarget.id
            ? {
                ...row,
                ...data.user,
                createdAt: row.createdAt,
              }
            : row,
        ),
      );
      setNotice(`${t.admin.userUpdatedFor} ${data.user.email}.`);
      setEditTarget(null);
      router.refresh();
    } finally {
      setEditBusy(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    setDeleteError(null);
    setDeleteBusy(true);
    try {
      const res = await fetch(`/api/admin/users/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDeleteError(data.error ?? t.admin.deleteUserFailed);
        return;
      }
      setUsers((prev) => prev.filter((row) => row.id !== deleteTarget.id));
      setNotice(`${t.admin.userDeletedMsg} ${deleteTarget.email}.`);
      setDeleteTarget(null);
      router.refresh();
    } finally {
      setDeleteBusy(false);
    }
  }

  async function toggleActive(u: AdminUserRow) {
    setError(null);
    const res = await fetch(`/api/admin/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !u.isActive }),
    });
    if (res.ok) {
      setUsers((prev) =>
        prev.map((row) => (row.id === u.id ? { ...row, isActive: !row.isActive } : row)),
      );
    } else {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? t.admin.updateStatusFailed);
    }
  }

  async function changeRole(u: AdminUserRow, nextRole: string) {
    setError(null);
    const res = await fetch(`/api/admin/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: nextRole }),
    });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      setUsers((prev) =>
        prev.map((row) =>
          row.id === u.id
            ? {
                ...row,
                role: nextRole,
                teacherCode:
                  nextRole === "TEACHER" ? (data.user?.teacherCode ?? row.teacherCode) : null,
                assignedTeacherId:
                  nextRole === "STUDENT" ? row.assignedTeacherId : null,
                targetBand: nextRole === "STUDENT" ? row.targetBand : null,
              }
            : row,
        ),
      );
    } else {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? t.admin.updateRoleFailed);
    }
  }

  async function regenerateTeacherCode(u: AdminUserRow) {
    setRegenId(u.id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${u.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerateTeacherCode: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.user) {
        setUsers((prev) =>
          prev.map((row) =>
            row.id === u.id ? { ...row, teacherCode: data.user.teacherCode } : row,
          ),
        );
      }
    } finally {
      setRegenId(null);
    }
  }

  async function handleResetPassword(e: FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    setResetError(null);
    setResetBusy(true);
    try {
      const res = await fetch(`/api/admin/users/${resetTarget.id}/password`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setResetError(data.error ?? t.admin.resetPasswordFailed);
        return;
      }
      setNotice(`${t.admin.passwordUpdatedFor} ${resetTarget.email}.`);
      setResetTarget(null);
      setNewPassword("");
    } finally {
      setResetBusy(false);
    }
  }

  const isEditingSelf = Boolean(editTarget && editTarget.id === currentAdminId);

  return (
    <div className="space-y-5">
      <Card variation="outlined" padding="1.25rem">
        <form onSubmit={handleCreate}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <TextField
              label={t.auth.fullName}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <TextField
              label={t.auth.emailLabel}
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <TextField
              label={t.admin.tempPassword}
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <SelectField
              label={t.admin.roleLabel}
              value={role}
              onChange={(e) => setRole(e.target.value as "STUDENT" | "TEACHER" | "ADMIN")}
            >
              <option value="TEACHER">{t.roles.TEACHER}</option>
              <option value="STUDENT">{t.roles.STUDENT}</option>
              <option value="ADMIN">{t.roles.ADMIN}</option>
            </SelectField>
          </div>
          {error && (
            <Alert variation="error" marginTop="0.75rem">
              {error}
            </Alert>
          )}
          <Flex justifyContent="flex-end" marginTop="0.75rem">
            <Button type="submit" variation="primary" size="small" isLoading={busy}>
              <UserPlus className="mr-1.5 h-4 w-4" /> {t.admin.createAccount}
            </Button>
          </Flex>
        </form>
      </Card>

      {notice && (
        <Alert variation="success" isDismissible onDismiss={() => setNotice(null)}>
          {notice}
        </Alert>
      )}

      <Card variation="outlined" padding="0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vibe-border px-4 py-3">
          <span className="text-xs font-semibold text-vibe-sub">
            {filteredUsers.length} / {users.length} {t.admin.tabUsers.toLowerCase()}
          </span>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-vibe-dim" />
            <input
              type="text"
              placeholder={t.admin.searchUsersPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-h-[36px] w-full rounded-lg border border-vibe-border bg-vibe-canvas py-1.5 pl-8 pr-3 text-xs text-vibe-ink focus:border-[var(--vibe-primary,#1D4E89)] focus:outline-none sm:min-h-0"
            />
          </div>
        </div>

        {/* Mobile user cards */}
        <div className="divide-y divide-vibe-border md:hidden">
          {filteredUsers.map((u) => {
            const isSelf = u.id === currentAdminId;
            return (
              <div key={u.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/profile/${u.id}`} className="flex min-w-0 flex-1 items-center gap-2.5">
                    {u.avatarFileId ? (
                      <img
                        src={`/api/files/${u.avatarFileId}`}
                        alt={u.name}
                        className="h-9 w-9 shrink-0 rounded-full border border-vibe-border object-cover"
                      />
                    ) : (
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                        style={{ backgroundColor: u.avatarColor ?? "#1D4E89" }}
                      >
                        {getInitials(u.name)}
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-vibe-ink">{u.name}</span>
                        {u.role === "STUDENT" && u.classroomTitle && (
                          <Badge size="small">{u.classroomTitle}</Badge>
                        )}
                        {u.role === "STUDENT" &&
                          (u.ieltsAccessEnabled || u.classroomIsIelts) && (
                            <Badge size="small" variation="info">
                              IELTS
                            </Badge>
                          )}
                      </div>
                      <div className="truncate text-xs text-vibe-dim">{u.email}</div>
                    </div>
                  </Link>
                  <Badge size="small" variation={u.isActive ? "success" : "error"} className="shrink-0">
                    {u.isActive ? t.admin.active : t.admin.disabled}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    disabled={isSelf}
                    className="min-h-[36px] rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 py-1 text-xs font-bold text-vibe-ink disabled:opacity-60"
                    value={u.role}
                    onChange={(e) => changeRole(u, e.target.value)}
                  >
                    <option value="STUDENT">{t.roles.STUDENT}</option>
                    <option value="TEACHER">{t.roles.TEACHER}</option>
                    <option value="ADMIN">{t.roles.ADMIN}</option>
                  </select>

                  {u.teacherCode && (
                    <div className="inline-flex items-center gap-1">
                      <code className="rounded-md border border-vibe-border bg-vibe-canvas px-2 py-1 font-mono text-xs font-bold">
                        {u.teacherCode}
                      </code>
                      <button
                        type="button"
                        aria-label={t.classrooms.copyCode}
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(u.teacherCode!);
                            setCopiedId(u.id);
                            setTimeout(() => setCopiedId(null), 1500);
                          } catch {
                            // ignore
                          }
                        }}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-vibe-border bg-vibe-canvas text-vibe-sub"
                      >
                        {copiedId === u.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEditModal(u)}
                    className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-vibe-border bg-vibe-canvas px-3 text-xs font-semibold text-vibe-ink"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    {t.admin.editUser}
                  </button>
                  <button
                    type="button"
                    title={t.admin.resetPassword}
                    aria-label={t.admin.resetPassword}
                    onClick={() => {
                      setResetTarget(u);
                      setNewPassword("");
                      setResetError(null);
                    }}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-vibe-border bg-vibe-canvas text-vibe-sub"
                  >
                    <KeyRound className="h-4 w-4" />
                  </button>
                  {!isSelf && (
                    <>
                      <button
                        type="button"
                        title={u.isActive ? t.admin.disable : t.admin.enable}
                        aria-label={u.isActive ? t.admin.disable : t.admin.enable}
                        onClick={() => toggleActive(u)}
                        className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border border-vibe-border bg-vibe-canvas ${
                          u.isActive ? "text-vibe-sub" : "text-emerald-600 dark:text-emerald-400"
                        }`}
                      >
                        {u.isActive ? <Ban className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
                      </button>
                      <button
                        type="button"
                        title={t.admin.deleteUser}
                        aria-label={t.admin.deleteUser}
                        onClick={() => {
                          setDeleteTarget(u);
                          setDeleteError(null);
                        }}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-vibe-border bg-vibe-canvas text-red-600 dark:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="hidden overflow-x-auto md:block">
        <Table highlightOnHover className="min-w-[740px]">
          <TableHead>
            <TableRow>
              <TableCell as="th" className="whitespace-nowrap">{t.admin.colName}</TableCell>
              <TableCell as="th" className="whitespace-nowrap">{t.admin.roleLabel}</TableCell>
              <TableCell as="th" className="whitespace-nowrap">{t.admin.teacherCodeCol}</TableCell>
              <TableCell as="th" className="whitespace-nowrap">{t.admin.colStatus}</TableCell>
              <TableCell as="th" className="whitespace-nowrap text-right">{t.admin.colActions}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filteredUsers.map((u) => {
              const isSelf = u.id === currentAdminId;
              return (
                <TableRow key={u.id}>
                  <TableCell>
                    <Link
                      href={`/profile/${u.id}`}
                      className="flex min-w-0 items-center gap-3 group"
                    >
                      {u.avatarFileId ? (
                        <img
                          src={`/api/files/${u.avatarFileId}`}
                          alt={u.name}
                          className="h-8 w-8 shrink-0 rounded-full border border-vibe-border object-cover"
                        />
                      ) : (
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                          style={{ backgroundColor: u.avatarColor ?? "#1D4E89" }}
                        >
                          {getInitials(u.name)}
                        </span>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-vibe-ink group-hover:underline">
                            {u.name}
                          </span>
                          {u.role === "STUDENT" && u.classroomTitle && (
                            <Badge size="small">{u.classroomTitle}</Badge>
                          )}
                          {u.role === "STUDENT" &&
                            (u.ieltsAccessEnabled || u.classroomIsIelts) && (
                              <Badge size="small" variation="info">
                                IELTS
                              </Badge>
                            )}
                        </div>
                        <div className="truncate text-xs text-vibe-dim">{u.email}</div>
                      </div>
                    </Link>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <select
                      disabled={isSelf}
                      className="min-h-[36px] rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 py-1 text-xs font-bold text-vibe-ink disabled:opacity-60 sm:min-h-0"
                      value={u.role}
                      onChange={(e) => changeRole(u, e.target.value)}
                    >
                      <option value="STUDENT">{t.roles.STUDENT}</option>
                      <option value="TEACHER">{t.roles.TEACHER}</option>
                      <option value="ADMIN">{t.roles.ADMIN}</option>
                    </select>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {u.teacherCode ? (
                      <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <code className="whitespace-nowrap rounded-md border border-vibe-border bg-vibe-canvas px-2 py-0.5 font-mono text-xs font-bold tracking-wide">
                          {u.teacherCode}
                        </code>
                        <button
                          type="button"
                          title={t.classrooms.copyCode}
                          aria-label={t.classrooms.copyCode}
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(u.teacherCode!);
                              setCopiedId(u.id);
                              setTimeout(() => setCopiedId(null), 1500);
                            } catch {
                              // Clipboard unavailable in insecure context
                            }
                          }}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-vibe-sub transition hover:bg-vibe-muted hover:text-vibe-ink"
                        >
                          {copiedId === u.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          title={t.admin.regenerateTeacherCode}
                          aria-label={t.admin.regenerateTeacherCode}
                          disabled={regenId === u.id}
                          onClick={() => regenerateTeacherCode(u)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-vibe-sub transition hover:bg-vibe-muted hover:text-vibe-ink"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${regenId === u.id ? "animate-spin" : ""}`}
                          />
                        </button>
                      </div>
                    ) : u.role === "TEACHER" ? (
                      <button
                        type="button"
                        disabled={regenId === u.id}
                        onClick={() => regenerateTeacherCode(u)}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-vibe-border bg-vibe-canvas px-2 text-xs font-semibold text-vibe-sub transition hover:bg-vibe-muted hover:text-vibe-ink"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${regenId === u.id ? "animate-spin" : ""}`}
                        />
                        {t.admin.regenerateTeacherCode}
                      </button>
                    ) : (
                      <span className="text-xs text-vibe-dim">—</span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Badge
                      size="small"
                      variation={u.isActive ? "success" : "error"}
                      className="whitespace-nowrap"
                    >
                      {u.isActive ? t.admin.active : t.admin.disabled}
                    </Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(u)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 text-xs font-semibold text-vibe-ink transition hover:border-[var(--vibe-primary,#1D4E89)] hover:text-[var(--vibe-primary,#1D4E89)] dark:hover:text-[#93C5FD]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>{t.admin.editUser}</span>
                      </button>
                      <button
                        type="button"
                        title={t.admin.resetPassword}
                        aria-label={t.admin.resetPassword}
                        onClick={() => {
                          setResetTarget(u);
                          setNewPassword("");
                          setResetError(null);
                        }}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-vibe-border bg-vibe-canvas text-vibe-sub transition hover:bg-vibe-muted hover:text-vibe-ink"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                      </button>
                      {!isSelf && (
                        <>
                          <button
                            type="button"
                            title={u.isActive ? t.admin.disable : t.admin.enable}
                            aria-label={u.isActive ? t.admin.disable : t.admin.enable}
                            onClick={() => toggleActive(u)}
                            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border border-vibe-border bg-vibe-canvas transition ${
                              u.isActive
                                ? "text-vibe-sub hover:bg-amber-50 hover:text-amber-700 dark:hover:bg-amber-950/40 dark:hover:text-amber-300"
                                : "text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                            }`}
                          >
                            {u.isActive ? (
                              <Ban className="h-3.5 w-3.5" />
                            ) : (
                              <UserCheck className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            title={t.admin.deleteUser}
                            aria-label={t.admin.deleteUser}
                            onClick={() => {
                              setDeleteTarget(u);
                              setDeleteError(null);
                            }}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-vibe-border bg-vibe-canvas text-vibe-sub transition hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:hover:border-red-900 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        </div>
      </Card>

      {/* Edit User Modal */}
      <ModalDialog
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={t.admin.editUserTitle}
        subtitle={editTarget ? editTarget.email : ""}
      >
        <form onSubmit={handleEditSave}>
          <Flex direction="column" gap="0.9rem">
            {editError && <Alert variation="error">{editError}</Alert>}
            <TextField
              label={t.auth.fullName}
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
            />
            <TextField
              label={t.auth.emailLabel}
              type="email"
              required
              value={editEmail}
              onChange={(e) => setEditEmail(e.target.value)}
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <SelectField
                label={t.admin.roleLabel}
                isDisabled={isEditingSelf}
                value={editRole}
                onChange={(e) =>
                  setEditRole(e.target.value as "STUDENT" | "TEACHER" | "ADMIN")
                }
              >
                <option value="STUDENT">{t.roles.STUDENT}</option>
                <option value="TEACHER">{t.roles.TEACHER}</option>
                <option value="ADMIN">{t.roles.ADMIN}</option>
              </SelectField>
              <div className="flex items-end pb-1">
                <SwitchField
                  label={editActive ? t.admin.active : t.admin.disabled}
                  labelPosition="end"
                  isDisabled={isEditingSelf}
                  isChecked={editActive}
                  onChange={(e) => setEditActive(e.target.checked)}
                />
              </div>
            </div>
            {editRole === "STUDENT" && (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <SelectField
                    label={t.admin.studentClassroomField}
                    value={editClassroomId}
                    onChange={(e) => {
                      const nextClsId = e.target.value;
                      setEditClassroomId(nextClsId);
                      const cls = activeClassrooms.find((c) => c.id === nextClsId);
                      if (cls) {
                        setEditAssignedTeacherId(cls.teacherId);
                      }
                    }}
                  >
                    <option value="">{t.admin.noClassroomOneOnOne}</option>
                    {activeClassrooms.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.isIeltsClass ? `${cls.title} (IELTS)` : cls.title}
                      </option>
                    ))}
                  </SelectField>
                  <SelectField
                    label={t.admin.assignedTeacherField}
                    value={editAssignedTeacherId}
                    onChange={(e) => setEditAssignedTeacherId(e.target.value)}
                  >
                    <option value="">{t.admin.noAssignedTeacher}</option>
                    {teacherOptions.map((teacher) => (
                      <option key={teacher.id} value={teacher.id}>
                        {teacher.name}
                        {teacher.role === "ADMIN" ? ` (${t.roles.ADMIN})` : ""}
                        {!teacher.isActive ? ` (${t.admin.disabled})` : ""}
                      </option>
                    ))}
                  </SelectField>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <SelectField
                    label={t.profile.targetBandLabel}
                    value={editTargetBand}
                    onChange={(e) => setEditTargetBand(e.target.value)}
                  >
                    <option value="">{t.profile.targetBandPlaceholder}</option>
                    {[4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9].map((b) => (
                      <option key={b} value={String(b)}>
                        {t.reports.bandPrefix} {b.toFixed(1)}
                      </option>
                    ))}
                  </SelectField>
                  <div className="flex flex-col justify-end rounded-xl border border-vibe-border bg-vibe-canvas px-3 py-2">
                    <SwitchField
                      label={t.admin.enableIeltsOneOnOneLabel}
                      labelPosition="end"
                      isChecked={editIeltsAccessEnabled}
                      onChange={(e) => setEditIeltsAccessEnabled(e.target.checked)}
                    />
                    <span className="mt-1 text-[11px] text-vibe-dim">
                      {selectedClassroom?.isIeltsClass
                        ? t.admin.ieltsIncludedByClassHint
                        : t.admin.enableIeltsOneOnOneHint}
                    </span>
                  </div>
                </div>
              </>
            )}
            <TextAreaField
              label={t.profile.bioLabel}
              rows={3}
              maxLength={BIO_MAX_LENGTH}
              value={editBio}
              onChange={(e) => setEditBio(e.target.value)}
            />
            <Flex justifyContent="flex-end" wrap="wrap" gap="0.625rem" marginTop="0.25rem">
              <Button type="button" onClick={() => setEditTarget(null)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={editBusy}>
                {t.admin.saveUser}
              </Button>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>

      {/* Delete User Confirmation Modal */}
      <ModalDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleteBusy) setDeleteTarget(null);
        }}
        title={t.admin.deleteUserTitle}
        subtitle={deleteTarget ? `${deleteTarget.name} (${deleteTarget.email})` : ""}
      >
        <Flex direction="column" gap="1rem">
          {deleteError && <Alert variation="error">{deleteError}</Alert>}
          <Text fontSize="0.875rem" variation="secondary">
            {deleteTarget?.role === "STUDENT"
              ? t.admin.deleteUserBodyStudent
              : t.admin.deleteUserBodyStaff}
          </Text>
          <Flex justifyContent="flex-end" wrap="wrap" gap="0.625rem">
            <Button
              type="button"
              isDisabled={deleteBusy}
              onClick={() => setDeleteTarget(null)}
            >
              {t.common.cancel}
            </Button>
            <Button
              type="button"
              variation="destructive"
              isLoading={deleteBusy}
              onClick={handleDeleteConfirm}
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" /> {t.admin.confirmDeleteUser}
            </Button>
          </Flex>
        </Flex>
      </ModalDialog>

      {/* Reset Password Modal */}
      <ModalDialog
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={t.admin.resetPasswordTitle}
        subtitle={resetTarget ? `${resetTarget.name} (${resetTarget.email})` : ""}
      >
        <form onSubmit={handleResetPassword}>
          <Flex direction="column" gap="1rem">
            {resetError && <Alert variation="error">{resetError}</Alert>}
            <PasswordField
              label={t.admin.newPassword}
              required
              minLength={8}
              descriptiveText={t.admin.newPasswordHint}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <Text fontSize="0.75rem" variation="tertiary">
              {t.admin.shareTempPasswordNote}
            </Text>
            <Flex justifyContent="flex-end" wrap="wrap" gap="0.625rem">
              <Button type="button" onClick={() => setResetTarget(null)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={resetBusy}>
                {t.admin.updatePassword}
              </Button>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>
    </div>
  );
}
