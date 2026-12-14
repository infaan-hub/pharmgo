"use client";

// Staff account management (admin): create, assign pharmacies, seat caps,
// lock/unlock, deactivate, delete.

import * as React from "react";
import { apiDelete, apiGet, apiPatch, apiPost, errorMessage } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { PageHeader } from "@/components/ui/page-header";
import { SkeletonText } from "@/components/ui/skeleton";
import { Table, TableHead, Th, Td, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { PlusIcon } from "@/components/ui/icons";
import { roleLabel, roleDescription } from "@/lib/auth/roles";
import { useToast } from "@/components/ui/toast";
import type { Paginated, Pharmacy, StaffUser } from "@/types/api";

export default function UsersPage() {
  const toast = useToast();
  const [users, setUsers] = React.useState<StaffUser[]>([]);
  const [pharmacies, setPharmacies] = React.useState<Pharmacy[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [roleFilter, setRoleFilter] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [showCreate, setShowCreate] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  const openCreateWithRole = (role: string) => {
    setForm((prev) => ({ ...prev, role }));
    setFormError(null);
    setShowCreate(true);
  };

  const [form, setForm] = React.useState({
    full_name: "",
    username: "",
    email: "",
    phone: "",
    password: "",
    role: "dispenser",
    pharmacy_id: "",
  });
  const [creating, setCreating] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (roleFilter) qs.set("role", roleFilter);
      if (search.trim()) qs.set("search", search.trim());
      qs.set("page_size", "100");
      const [userData, pharmacyRows] = await Promise.all([
        apiGet<Paginated<StaffUser>>(`/api/users/?${qs.toString()}`, { bypassCache: true }),
        apiGet<Pharmacy[]>("/api/admin/pharmacies/", { bypassCache: true }).catch(
          () => [] as Pharmacy[],
        ),
      ]);
      setUsers(userData.results ?? []);
      setPharmacies(Array.isArray(pharmacyRows) ? pharmacyRows : []);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [roleFilter, search]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const set = (patch: Partial<typeof form>) =>
    setForm((prev) => ({ ...prev, ...patch }));

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setCreating(true);
    try {
      await apiPost("/api/users/", {
        full_name: form.full_name.trim(),
        username: form.username.trim().toLowerCase(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,
        role: form.role,
        pharmacy_id:
          form.role === "manager" || form.role === "dispenser"
            ? form.pharmacy_id || undefined
            : undefined,
      });
      toast("Staff account created.");
      setForm({
        full_name: "",
        username: "",
        email: "",
        phone: "",
        password: "",
        role: "dispenser",
        pharmacy_id: "",
      });
      setShowCreate(false);
      await load();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const patchUser = async (id: string, patch: Record<string, unknown>, message: string) => {
    try {
      await apiPatch(`/api/users/${id}/`, patch);
      toast(message);
      await load();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  const removeUser = async (id: string, username: string) => {
    if (!window.confirm(`Delete account @${username}? This cannot be undone.`)) return;
    try {
      await apiDelete(`/api/users/${id}/`);
      toast("Account deleted.");
      await load();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  const needsPharmacy = form.role === "manager" || form.role === "dispenser";

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <PageHeader
        title="Users & Permissions"
        description="Register Pharmacy Manager, Dispenser, and other accounts with login passwords, or remove accounts. Managers/dispensers must belong to one pharmacy (max 2 managers, 3 dispensers per pharmacy)."
        actions={
          <>
            {!showCreate ? (
              <>
                <Button size="sm" onClick={() => openCreateWithRole("manager")}>
                  + Register Manager
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => openCreateWithRole("dispenser")}
                >
                  + Register Dispenser
                </Button>
              </>
            ) : null}
            <Button
              size="sm"
              variant={showCreate ? "secondary" : "ghost"}
              onClick={() => {
                setFormError(null);
                setShowCreate((v) => !v);
              }}
            >
              {showCreate ? "Cancel" : "+ Other Role"}
            </Button>
            <Select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="w-44" aria-label="Role filter">
              <option value="">All roles</option>
              <option value="admin">Admin</option>
              <option value="manager">Pharmacy Manager</option>
              <option value="dispenser">Dispenser</option>
              <option value="viewer">Viewer</option>
            </Select>
          </>
        }
      />

      {formError ? (
        <div className="rounded-lg border border-danger/25 bg-danger-soft px-4 py-2.5 text-sm text-danger">
          {formError}
        </div>
      ) : null}

      {showCreate ? (
        <Card>
          <CardHeader title={`Register ${roleLabel(form.role)} Account`} subtitle={roleDescription(form.role)} />
          <CardContent className="space-y-4">
            <form onSubmit={create} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Full name" labelTone="muted">
              <Input value={form.full_name} onChange={(e) => set({ full_name: e.target.value })} required placeholder="Fatma Ali" />
            </Field>
            <Field label="Username" labelTone="muted">
              <Input value={form.username} onChange={(e) => set({ username: e.target.value })} required placeholder="fatma.manager" />
            </Field>
            <Field label="Email" labelTone="muted">
              <Input type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} required placeholder="fatma@pharmacy.tz" />
            </Field>
            <Field label="Phone" labelTone="muted">
              <Input value={form.phone} onChange={(e) => set({ phone: e.target.value })} required placeholder="07XX XXX XXX" />
            </Field>
            <Field label="Temporary password" labelTone="muted">
              <Input type="password" value={form.password} onChange={(e) => set({ password: e.target.value })} required autoComplete="new-password" />
            </Field>
            <Field label="Role" labelTone="muted">
              <Select value={form.role} onChange={(e) => set({ role: e.target.value })}>
                <option value="dispenser">Dispenser (counter cashier)</option>
                <option value="manager">Pharmacy Manager</option>
                <option value="viewer">Viewer (read-only, cannot sign in)</option>
              </Select>
            </Field>
            {needsPharmacy ? (
              <Field label="Assigned pharmacy" labelTone="muted">
                <Select value={form.pharmacy_id} onChange={(e) => set({ pharmacy_id: e.target.value })} required>
                  <option value="">Select a pharmacy…</option>
                  {pharmacies.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.seats
                        ? ` (managers ${p.seats.managers}/${p.seats.manager_limit}, dispensers ${p.seats.dispensers}/${p.seats.dispenser_limit})`
                        : ""}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
              </div>
              <div className="flex items-end">
                <Button type="submit" loading={creating}>
                  <PlusIcon size={16} /> Create account
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <Input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search staff by name, username, email, or phone…"
        aria-label="Search staff"
        className="max-w-md"
      />

      {error ? (
        <div className="rounded-lg border border-danger/25 bg-danger-soft px-4 py-2.5 text-sm text-danger">
          {error}
        </div>
      ) : null}

      <Card>
        {loading ? (
          <CardContent className="space-y-3 py-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <SkeletonText key={i} className="h-12" />
            ))}
          </CardContent>
        ) : users.length === 0 ? (
          <EmptyState title="No staff accounts" subtitle="Create the first manager or dispenser above." />
        ) : (
          <Table>
            <TableHead>
              <Th>Staff</Th><Th>Role</Th><Th>Pharmacy</Th><Th>Status</Th><Th className="text-right">Actions</Th>
            </TableHead>
            <tbody>
              {users.map((u) => (
                <TableRow key={u.id}>
                  <Td>
                    <span className="font-semibold text-foreground">{u.full_name || u.username}</span>
                    <span className="block text-xs text-faint">
                      @{u.username} · {u.email} · {u.phone}
                    </span>
                  </Td>
                  <Td><Badge tone={u.role === "admin" ? "primary" : "neutral"}>{roleLabel(u.role)}</Badge></Td>
                  <Td>{u.pharmacy_name ?? "—"}</Td>
                  <Td>
                    {u.locked ? (
                      <Badge tone="danger">Locked ({u.failed_login_attempts} fails)</Badge>
                    ) : u.is_active ? (
                      <Badge tone="success">Active</Badge>
                    ) : (
                      <Badge>Disabled</Badge>
                    )}
                  </Td>
                  <Td className="text-right">
                    <div className="flex flex-wrap justify-end gap-1">
                      {u.locked ? (
                        <Button size="sm" variant="secondary" onClick={() => void patchUser(u.id, { locked: false }, "Account unblocked.")}>
                          Unblock
                        </Button>
                      ) : null}
                      {u.is_active ? (
                        <Button size="sm" variant="secondary" onClick={() => void patchUser(u.id, { is_active: false }, "Account disabled — sessions ended.")}>
                          Disable
                        </Button>
                      ) : (
                        <Button size="sm" variant="secondary" onClick={() => void patchUser(u.id, { is_active: true }, "Account enabled.")}>
                          Enable
                        </Button>
                      )}
                      <Button size="sm" variant="danger" onClick={() => void removeUser(u.id, u.username)}>
                        Delete
                      </Button>
                    </div>
                  </Td>
                </TableRow>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
