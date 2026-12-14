"use client";

// Category management (own pharmacy's categories + shared platform ones).

import * as React from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { useCategories } from "@/hooks/useCategories";
import { apiDelete, apiPatch, apiPost, errorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { SkeletonText } from "@/components/ui/skeleton";
import { Table, TableHead, Th, Td, TableRow } from "@/components/ui/table";
import { PlusIcon } from "@/components/ui/icons";
import { isAdminRole, normalizeRole } from "@/lib/auth/roles";
import { useToast } from "@/components/ui/toast";

export default function CategoriesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const role = normalizeRole(user?.role);
  const canManage = role === "admin" || role === "manager" || role === "dispenser";
  const { data: categories, loading, error, refresh } = useCategories();

  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [creating, setCreating] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editName, setEditName] = React.useState("");

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setCreating(true);
    try {
      await apiPost("/api/categories/", {
        name: name.trim(),
        description: description.trim() || undefined,
      });
      toast("Category created.");
      setName("");
      setDescription("");
      refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setCreating(false);
    }
  };

  const saveEdit = async (id: string) => {
    try {
      await apiPatch(`/api/categories/${id}/`, { name: editName.trim() });
      toast("Category updated.");
      setEditingId(null);
      refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  const remove = async (id: string, label: string) => {
    if (!window.confirm(`Delete category "${label}"?`)) return;
    try {
      await apiDelete(`/api/categories/${id}/`);
      toast("Category deleted.");
      refresh();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Inventory"
        title="Categories"
        description="Shared platform categories are admin-managed; your pharmacy's own categories stay private to your branch."
      />

      {canManage ? (
        <Card className="mb-4">
          <CardHeader title="New category" />
          <CardContent className="py-4">
            <form onSubmit={create} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
              <Field label="Name">
                <Input value={name} onChange={(e) => setName(e.target.value)} required placeholder="e.g. Antibiotics" />
              </Field>
              <Field label="Description">
                <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional" />
              </Field>
              <Button type="submit" loading={creating}>
                <PlusIcon size={16} /> Add
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {error ? (
        <p className="mb-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-red-100">{error}</p>
      ) : null}

      <Card>
        {loading ? (
          <CardContent className="space-y-3 py-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <SkeletonText key={i} className="h-10" />
            ))}
          </CardContent>
        ) : categories.length === 0 ? (
          <EmptyState title="No categories yet" subtitle="Create your first category above." />
        ) : (
          <Table>
            <TableHead>
              <Th>Category</Th><Th>Scope</Th><Th>Medicines</Th><Th>Description</Th>{canManage ? <Th className="text-right">Actions</Th> : null}
            </TableHead>
            <tbody>
              {categories.map((c) => (
                <TableRow key={c.id}>
                  <Td>
                    {editingId === c.id ? (
                      <div className="flex items-center gap-2">
                        <Input value={editName} onChange={(e) => setEditName(e.target.value)} className="h-9 w-48" autoFocus />
                        <Button size="sm" onClick={() => void saveEdit(c.id)}>Save</Button>
                        <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>Cancel</Button>
                      </div>
                    ) : (
                      <span className="font-semibold text-foreground">{c.name}</span>
                    )}
                  </Td>
                  <Td>
                    {c.pharmacy_id ? (
                      <Badge tone="primary">This pharmacy</Badge>
                    ) : (
                      <Badge>Shared platform</Badge>
                    )}
                  </Td>
                  <Td>{c.medicine_count ?? "—"}</Td>
                  <Td className="text-muted">{c.description || "—"}</Td>
                  {canManage ? (
                    <Td className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setEditingId(c.id);
                            setEditName(c.name);
                          }}
                        >
                          Rename
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => void remove(c.id, c.name)}>
                          Delete
                        </Button>
                      </div>
                    </Td>
                  ) : null}
                </TableRow>
              ))}
            </tbody>
          </Table>
        )}
        {isAdminRole(role) ? (
          <p className="border-t border-white/[0.06] px-5 py-3 text-xs text-faint">
            Platform categories (no pharmacy) are visible to every pharmacy but managed by administrators only.
          </p>
        ) : null}
      </Card>
    </div>
  );
}
