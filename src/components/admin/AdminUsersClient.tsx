"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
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
import { ConfirmDialog, ModalDialog, UserAvatar } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import { BIO_MAX_LENGTH } from "@/lib/auth/profile-access";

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
  const [rowBusyIds, setRowBusyIds] = useState<Set<string>>(() => new Set());
  const rowBusyIdsRef = useRef<Set<string>>(new Set());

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

  const deferredSearch = useDeferredValue(search);

  const filteredUsers = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.teacherCode && u.teacherCode.toLowerCase().includes(q)),
    );
  }, [users, deferredSearch]);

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
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, role }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.user) {
        setError(data?.error ?? t.admin.createUserFailed);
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
      setNotice(`${t.admin.userCreatedFor} ${data.user.email}.`);
      setName("");
      setEmail("");
      setPassword("");
      router.refresh();
    } catch {
      setError(t.admin.createUserFailed);
    } finally {
      setBusy(false);
    }
  }

  async function handleEditSave(e: FormEvent) {
    e.preventDefault();
    if (editBusy || !editTarget) return;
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
      if (!res.ok || !data?.user) {
        setEditError(data?.error ?? t.admin.updateUserFailed);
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
    } catch {
      setEditError(t.admin.updateUserFailed);
    } finally {
      setEditBusy(false);
    }
  }

  async function handleDeleteConfirm() {
    if (deleteBusy || !deleteTarget) return;
    setError(null);
    setDeleteBusy(true);
    try {
      const res = await fetch(`/api/admin/users/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error ?? t.admin.deleteUserFailed);
        setDeleteTarget(null);
        return;
      }
      setUsers((prev) => prev.filter((row) => row.id !== deleteTarget.id));
      setNotice(`${t.admin.userDeletedMsg} ${deleteTarget.email}.`);
      setDeleteTarget(null);
      router.refresh();
    } catch {
      setError(t.admin.deleteUserFailed);
      setDeleteTarget(null);
    } finally {
      setDeleteBusy(false);
    }
  }

  async function toggleActive(u: AdminUserRow) {
    if (rowBusyIdsRef.current.has(u.id)) return;
    rowBusyIdsRef.current.add(u.id);
    setRowBusyIds((prev) => {
      const next = new Set(prev);
      next.add(u.id);
      return next;
    });
    setError(null);
    try {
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
        setError(data?.error ?? t.admin.updateStatusFailed);
      }
    } catch {
      setError(t.admin.updateStatusFailed);
    } finally {
      rowBusyIdsRef.current.delete(u.id);
      setRowBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(u.id);
        return next;
      });
    }
  }

  async function changeRole(u: AdminUserRow, nextRole: string) {
    if (rowBusyIdsRef.current.has(u.id)) return;
    rowBusyIdsRef.current.add(u.id);
    setRowBusyIds((prev) => {
      const next = new Set(prev);
      next.add(u.id);
      return next;
    });
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${u.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: nextRole }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setUsers((prev) =>
          prev.map((row) =>
            row.id === u.id
              ? {
                  ...row,
                  role: nextRole,
                  teacherCode:
                    nextRole === "TEACHER" ? (data?.user?.teacherCode ?? row.teacherCode) : null,
                  assignedTeacherId:
                    nextRole === "STUDENT" ? row.assignedTeacherId : null,
                  classroomId: nextRole === "STUDENT" ? row.classroomId : null,
                  classroomTitle: nextRole === "STUDENT" ? row.classroomTitle : null,
                  classroomIsIelts: nextRole === "STUDENT" ? row.classroomIsIelts : false,
                  ieltsAccessEnabled: nextRole === "STUDENT" ? row.ieltsAccessEnabled : false,
                  targetBand: nextRole === "STUDENT" ? row.targetBand : null,
                }
              : row,
          ),
        );
        router.refresh();
      } else {
        setError(data?.error ?? t.admin.updateRoleFailed);
      }
    } catch {
      setError(t.admin.updateRoleFailed);
    } finally {
      rowBusyIdsRef.current.delete(u.id);
      setRowBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(u.id);
        return next;
      });
    }
  }

  async function regenerateTeacherCode(u: AdminUserRow) {
    if (regenId) return;
    setRegenId(u.id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${u.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerateTeacherCode: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.user) {
        setUsers((prev) =>
          prev.map((row) =>
            row.id === u.id ? { ...row, teacherCode: data.user.teacherCode } : row,
          ),
        );
      } else {
        setError(data?.error ?? t.admin.updateUserFailed);
      }
    } catch {
      setError(t.admin.updateUserFailed);
    } finally {
      setRegenId(null);
    }
  }

  async function handleResetPassword(e: FormEvent) {
    e.preventDefault();
    if (resetBusy || !resetTarget) return;
    setResetError(null);
    setResetBusy(true);
    try {
      const res = await fetch(`/api/admin/users/${resetTarget.id}/password`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setResetError(data?.error ?? t.admin.resetPasswordFailed);
        return;
      }
      setNotice(`${t.admin.passwordUpdatedFor} ${resetTarget.email}.`);
      setResetTarget(null);
      setNewPassword("");
    } catch {
      setResetError(t.admin.resetPasswordFailed);
    } finally {
      setResetBusy(false);
    }
  }

  const isEditingSelf = Boolean(editTarget && editTarget.id === currentAdminId);

  return (
    <div className="space-y-5">
      <Card variation="outlined" padding="1.25rem">
        <form onSubmit={handleCreate}>
          <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0">
            <TextField
              label={t.auth.fullName}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <TextField
              label={t.auth.emailLabel}
              type="email"
              inputMode="email"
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
            <Button type="submit" variation="primary" isLoading={busy}>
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

      <Card variation="outlined" padding="0" className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vibe-border px-4 py-3">
          <span className="font-tabular text-xs font-semibold text-vibe-sub">
            {filteredUsers.length} / {users.length} {t.admin.tabUsers.toLowerCase()}
          </span>
          <div className="relative min-w-0 w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-vibe-dim" />
            <input
              type="text"
              enterKeyHint="search"
              placeholder={t.admin.searchUsersPlaceholder}
              aria-label={t.admin.searchUsersPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="vibe-input vibe-input-sm pl-9"
            />
          </div>
        </div>

        {/* Mobile user cards */}
        <div className="divide-y divide-vibe-border md:hidden">
          {filteredUsers.map((u) => {
            const isSelf = u.id === currentAdminId;
            return (
              <div key={u.id} className="vibe-cv-item space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/profile/${u.id}`} className="flex min-w-0 flex-1 items-center gap-2.5">
                    <UserAvatar
                      name={u.name}
                      avatarFileId={u.avatarFileId}
                      avatarColor={u.avatarColor}
                      size="lg"
                    />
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
                    aria-label={`${t.admin.roleLabel}: ${u.name}`}
                    disabled={isSelf || rowBusyIds.has(u.id)}
                    className="vibe-select vibe-select-sm w-auto font-semibold"
                    value={u.role}
                    onChange={(e) => void changeRole(u, e.target.value)}
                  >
                    <option value="STUDENT">{t.roles.STUDENT}</option>
                    <option value="TEACHER">{t.roles.TEACHER}</option>
                    <option value="ADMIN">{t.roles.ADMIN}</option>
                  </select>

                  {u.teacherCode && (
                    <div className="inline-flex items-center gap-1.5">
                      <code className="inline-block whitespace-nowrap rounded-md border border-vibe-border bg-vibe-canvas px-2 py-1 font-mono font-tabular text-xs font-bold">
                        {u.teacherCode}
                      </code>
                      <button
                        type="button"
                        aria-label={t.classrooms.copyCode}
                        title={t.classrooms.copyCode}
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(u.teacherCode!);
                            setCopiedId(u.id);
                            setTimeout(() => setCopiedId(null), 1500);
                          } catch {
                            // ignore
                          }
                        }}
                        className="vibe-icon-btn vibe-icon-btn-sm"
                      >
                        {copiedId === u.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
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
                    className="vibe-btn-secondary vibe-btn-sm flex-1"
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
                    className="vibe-icon-btn vibe-icon-btn-sm"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                  </button>
                  {!isSelf && (
                    <>
                      <button
                        type="button"
                        disabled={rowBusyIds.has(u.id)}
                        title={u.isActive ? t.admin.disable : t.admin.enable}
                        aria-label={u.isActive ? t.admin.disable : t.admin.enable}
                        onClick={() => void toggleActive(u)}
                        className={`vibe-icon-btn vibe-icon-btn-sm ${
                          u.isActive ? "" : "text-emerald-600 dark:text-emerald-400"
                        }`}
                      >
                        {u.isActive ? <Ban className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
                      </button>
                      <button
                        type="button"
                        title={t.admin.deleteUser}
                        aria-label={t.admin.deleteUser}
                        onClick={() => {
                          setDeleteTarget(u);
                        }}
                        className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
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
                      <UserAvatar
                        name={u.name}
                        avatarFileId={u.avatarFileId}
                        avatarColor={u.avatarColor}
                        size="md"
                      />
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
                      aria-label={`${t.admin.roleLabel}: ${u.name}`}
                      disabled={isSelf || rowBusyIds.has(u.id)}
                      className="vibe-select vibe-select-sm w-auto font-semibold"
                      value={u.role}
                      onChange={(e) => void changeRole(u, e.target.value)}
                    >
                      <option value="STUDENT">{t.roles.STUDENT}</option>
                      <option value="TEACHER">{t.roles.TEACHER}</option>
                      <option value="ADMIN">{t.roles.ADMIN}</option>
                    </select>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {u.teacherCode ? (
                      <div className="inline-flex items-center gap-1 whitespace-nowrap">
                        <code className="inline-block whitespace-nowrap rounded-md border border-vibe-border bg-vibe-canvas px-2 py-0.5 font-mono font-tabular text-xs font-bold tracking-wide">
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
                          className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
                        >
                          {copiedId === u.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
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
                          className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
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
                        className="vibe-btn-secondary vibe-btn-sm"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${regenId === u.id ? "animate-spin" : ""}`}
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
                      className="shrink-0 whitespace-nowrap"
                    >
                      {u.isActive ? t.admin.active : t.admin.disabled}
                    </Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <div className="flex flex-nowrap items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(u)}
                        className="vibe-btn-secondary vibe-btn-sm"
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
                        className="vibe-icon-btn vibe-icon-btn-sm"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                      </button>
                      {!isSelf && (
                        <>
                          <button
                            type="button"
                            disabled={rowBusyIds.has(u.id)}
                            title={u.isActive ? t.admin.disable : t.admin.enable}
                            aria-label={u.isActive ? t.admin.disable : t.admin.enable}
                            onClick={() => void toggleActive(u)}
                            className={`vibe-icon-btn vibe-icon-btn-sm ${
                              u.isActive
                                ? "hover:bg-amber-50 hover:text-amber-700 dark:hover:bg-amber-950/40 dark:hover:text-amber-300"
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
                            }}
                            className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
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
              inputMode="email"
              required
              value={editEmail}
              onChange={(e) => setEditEmail(e.target.value)}
            />
            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 [&>*]:min-w-0">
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
                <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 [&>*]:min-w-0">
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
                <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 [&>*]:min-w-0">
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
            <div className="mt-2 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
              <Button type="button" onClick={() => setEditTarget(null)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={editBusy}>
                {t.admin.saveUser}
              </Button>
            </div>
          </Flex>
        </form>
      </ModalDialog>

      {/* Delete User Confirmation Modal */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
        title={t.admin.deleteUserTitle}
        subtitle={deleteTarget ? `${deleteTarget.name} (${deleteTarget.email})` : ""}
        body={
          deleteTarget?.role === "STUDENT"
            ? t.admin.deleteUserBodyStudent
            : t.admin.deleteUserBodyStaff
        }
        confirmLabel={t.admin.confirmDeleteUser}
        busy={deleteBusy}
      />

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
            <div className="mt-2 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
              <Button type="button" onClick={() => setResetTarget(null)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={resetBusy}>
                {t.admin.updatePassword}
              </Button>
            </div>
          </Flex>
        </form>
      </ModalDialog>
    </div>
  );
}
