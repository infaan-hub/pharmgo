"use client";

// Categories management: product counts, search, and CRUD controls.

import * as React from "react";
import { useCategories } from "@/hooks/useCategories";
import { apiDelete, apiPatch, apiPost, errorMessage } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { PlusIcon } from "@/components/ui/icons";
import { normalizeRole } from "@/lib/auth/roles";
import { useAuth } from "@/components/auth/auth-provider";
import { useToast } from "@/components/ui/toast";

export default function CategoriesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const canManage = ["admin", "manager", "dispenser"].includes(
    normalizeRole(user?.role),
  );
  const { data: categories, loading, error, refresh } = useCategories();
  const [search, setSearch] = React.useState("");

  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [creating, setCreating] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editName, setEditName] = React.useState("");
  const [editDescription, setEditDescription] = React.useState("");

  const visible = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q),
    );
  }, [categories, search]);

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setCreating(true);
    setFormError(null);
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
      setFormError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const saveEdit = async (id: string) => {
    try {
      await apiPatch(`/api/categories/${id}/`, {
        name: editName.trim(),
        description: editDescription.trim(),
      });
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
    <div className="mobile-zoom-panel mx-auto w-full max-w-[1400px] space-y-6">
      <PageHeader
        eyebrow="Inventory"
        title="Categories"
        description="Shared platform categories are admin-managed; your pharmacy's own categories stay private to your branch."
      />

      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search categories…"
          aria-label="Search categories"
          className="w-full sm:w-72"
        />
      </div>

      {canManage ? (
      <Card>
        <CardHeader title="New category" />
        <CardContent className="p-3 sm:p-5">
          <form onSubmit={create} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1">
              <label htmlFor="cat-name" className="text-xs font-medium text-muted">
                Category name
              </label>
              <Input
                id="cat-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                placeholder="e.g. Antibiotics"
              />
            </div>
            <div className="flex-[1.5] space-y-1">
              <label htmlFor="cat-desc" className="text-xs font-medium text-muted">
                Description
              </label>
              <Input
                id="cat-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional"
              />
            </div>
            <Button type="submit" loading={creating}>
              <PlusIcon size={16} /> Add category
            </Button>
          </form>
          <p className="mt-2 text-xs text-muted">
            New categories belong to your pharmacy only.
          </p>
          {formError ? (
            <p className="mt-2 text-sm text-danger">{formError}</p>
          ) : null}
        </CardContent>
      </Card>
      ) : null}

      {error ? (
        <div className="rounded-lg border border-danger/25 bg-danger-soft px-4 py-2.5 text-sm text-danger">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-32 w-full sm:h-40" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          title={categories.length === 0 ? "No categories yet" : "No matches"}
          subtitle={
            categories.length === 0
              ? "Create your first category above."
              : "Try a different search."
          }
        />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visible.map((c) => (
            <Card key={c.id} className="flex h-full min-w-0 flex-col overflow-hidden">
              <div className="flex min-w-0 flex-1 flex-col p-3 sm:p-5">
                <div className="flex items-start justify-between gap-1.5 sm:gap-2">
                  <h3 className="line-clamp-2 min-w-0 font-display text-sm font-semibold text-foreground sm:text-base">
                    {c.name}
                  </h3>
                  <Badge tone="neutral" className="shrink-0 px-2 text-[10px] sm:px-3 sm:text-[11px]">
                    {c.medicine_count ?? 0} meds
                  </Badge>
                </div>
                <p className="mt-0.5 line-clamp-2 text-[11px] text-muted sm:mt-1 sm:text-xs">
                  {c.description || "No description"}
                </p>
                <p className="mt-1 text-[10px] text-muted-foreground sm:mt-2 sm:text-[11px]">
                  {c.pharmacy_id ? "This pharmacy" : "Shared platform"}
                </p>

                {editingId === c.id ? (
                  <div className="mt-3 space-y-2 border-t border-white/[0.06] pt-3">
                    <Field label="Name" labelTone="muted">
                      <Input
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        autoFocus
                      />
                    </Field>
                    <Field label="Description" labelTone="muted">
                      <Input
                        value={editDescription}
                        onChange={(e) => setEditDescription(e.target.value)}
                      />
                    </Field>
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => void saveEdit(c.id)}>
                        Save
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : canManage ? (
                  <div className="mt-auto flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-2 sm:gap-2 sm:pt-3 [margin-top:auto]">
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-7 px-2.5 sm:h-8 sm:px-3.5"
                      onClick={() => {
                        setEditingId(c.id);
                        setEditName(c.name);
                        setEditDescription(c.description);
                      }}
                    >
                      Rename
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2.5 sm:h-8 sm:px-3.5"
                      onClick={() => void remove(c.id, c.name)}
                    >
                      Delete
                    </Button>
                  </div>
                ) : null}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
