"use client";

// Register a new pharmacy category (moved from the categories list page).

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { apiPost, errorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { ArrowLeftIcon, PlusIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";

export default function NewCategoryPage() {
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  // Stay inside whichever portal opened the form (/admin, /manager, …).
  const backHref = React.useMemo(
    () => pathname.replace(/\/new\/?$/, ""),
    [pathname],
  );

  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await apiPost("/api/categories/", {
        name: name.trim(),
        description: description.trim() || undefined,
      });
      toast("Category created.");
      router.push(backHref);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[720px] space-y-5">
      <Link
        href={backHref}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-foreground"
      >
        <ArrowLeftIcon size={16} />
        Back to categories
      </Link>

      <PageHeader
        eyebrow="Inventory"
        title="Register category"
        description="Create a category for your pharmacy's medicines."
      />

      <Card>
        <CardContent className="p-4 sm:p-6">
          <form onSubmit={create} className="space-y-4">
            <div className="space-y-1">
              <label htmlFor="cat-name" className="text-xs font-medium text-muted">
                Category name
              </label>
              <Input
                id="cat-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                placeholder="e.g. Antibiotics"
                autoFocus
              />
            </div>
            <div className="space-y-1">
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
            {formError ? (
              <p className="text-sm text-danger">{formError}</p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Link href={backHref}>
                <Button type="button" variant="ghost">
                  Cancel
                </Button>
              </Link>
              <Button type="submit" loading={saving}>
                <PlusIcon size={16} /> Add category
              </Button>
            </div>
          </form>
          <p className="mt-3 text-xs text-muted">
            New categories belong to your pharmacy only.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
