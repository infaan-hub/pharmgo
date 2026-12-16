"use client";

// Admin pharmacy registry (`/admin/pharmacies`): register branches
// (name, location, phone, image); each pharmacy carries up to 2 manager
// and 3 dispenser accounts, managed from its detail page.

import * as React from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { SkeletonText } from "@/components/ui/skeleton";
import { BuildingIcon } from "@/components/ui/icons";
import { apiDelete, apiGet, apiPost, apiUpload, errorMessage } from "@/lib/api";
import { useToast } from "@/components/ui/toast";
import type { Pharmacy } from "@/types/api";
import { IMAGE_ACCEPT, validateImageFile } from "@/lib/image-upload";

export default function PharmaciesPage() {
  const toast = useToast();
  const [pharmacies, setPharmacies] = React.useState<Pharmacy[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");

  const [showForm, setShowForm] = React.useState(false);
  const [name, setName] = React.useState("");
  const [location, setLocation] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [imageFile, setImageFile] = React.useState<File | null>(null);
  const [imagePreview, setImagePreview] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const imageInputRef = React.useRef<HTMLInputElement>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await apiGet<Pharmacy[]>("/api/admin/pharmacies/", {
        bypassCache: true,
      });
      setPharmacies(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const visible = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return pharmacies;
    return pharmacies.filter((p) =>
      [p.name, p.location, p.phone].join(" ").toLowerCase().includes(query),
    );
  }, [pharmacies, search]);

  function handleImageChange(file: File | null) {
    setImageFile(file);
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImagePreview(file ? URL.createObjectURL(file) : null);
  }

  async function uploadImage(pharmacyId: string, file: File) {
    const fd = new FormData();
    fd.append("file", file);
    await apiUpload(`/api/admin/pharmacies/${pharmacyId}/image/`, fd);
  }

  async function handleRegister(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const created = await apiPost<Pharmacy>("/api/admin/pharmacies/", {
        name: name.trim(),
        location: location.trim(),
        phone: phone.trim(),
      });
      if (imageFile) {
        try {
          await uploadImage(created.id, imageFile);
        } catch (err) {
          setName("");
          setLocation("");
          setPhone("");
          handleImageChange(null);
          if (imageInputRef.current) imageInputRef.current.value = "";
          setShowForm(false);
          await load();
          toast(
            `Pharmacy registered, but image upload failed: ${errorMessage(err)}. You can retry from the pharmacy detail page.`,
            "error",
          );
          return;
        }
      }
      setName("");
      setLocation("");
      setPhone("");
      handleImageChange(null);
      if (imageInputRef.current) imageInputRef.current.value = "";
      setShowForm(false);
      toast("Pharmacy registered. Set its subscription and staff from the detail page.");
      await load();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(pharmacy: Pharmacy) {
    if (
      !window.confirm(
        `Delete pharmacy "${pharmacy.name}"? Pharmacies with medicines or active staff cannot be deleted.`,
      )
    ) {
      return;
    }
    try {
      await apiDelete(`/api/admin/pharmacies/${pharmacy.id}/`);
      toast("Pharmacy deleted.");
      await load();
    } catch (err) {
      setError(errorMessage(err));
      toast(errorMessage(err), "error");
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1200px] space-y-6">
      <PageHeader
        title="Pharmacies"
        description="Registered pharmacies and their manager / dispenser accounts."
        actions={
          <Button onClick={() => setShowForm((value) => !value)}>
            {showForm ? "Close form" : "Register pharmacy"}
          </Button>
        }
      />

      {showForm ? (
        <Card>
          <CardHeader title="Register pharmacy" />
          <CardContent>
            <form onSubmit={handleRegister} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Pharmacy name" labelTone="muted">
                  <Input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="e.g. PharmGo — Stone Town"
                    required
                    autoComplete="off"
                  />
                </Field>
                <Field label="Location" labelTone="muted">
                  <Input
                    value={location}
                    onChange={(event) => setLocation(event.target.value)}
                    placeholder="e.g. Stone Town, Zanzibar"
                    required
                    autoComplete="off"
                  />
                </Field>
                <Field label="Phone number" labelTone="muted">
                  <Input
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    placeholder="e.g. +255 77 000 0000"
                    required
                    autoComplete="off"
                  />
                </Field>
              </div>

              <Field label="Pharmacy image (optional)" labelTone="muted">
                <div className="flex flex-wrap items-center gap-3">
                  <Input
                    ref={imageInputRef}
                    type="file"
                    accept={IMAGE_ACCEPT}
                    onChange={(event) => {
                      const selected = event.target.files?.[0] ?? null;
                      if (selected) {
                        const problem = validateImageFile(selected);
                        if (problem) {
                          toast(problem, "error");
                          event.target.value = "";
                          return;
                        }
                      }
                      handleImageChange(selected);
                    }}
                    className="max-w-xs"
                  />
                  {imagePreview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={imagePreview}
                      alt="Pharmacy preview"
                      className="h-14 w-20 rounded-lg object-cover"
                    />
                  ) : null}
                </div>
              </Field>

              {formError ? (
                <p role="alert" className="text-sm text-danger">
                  {formError}
                </p>
              ) : null}

              <Button type="submit" loading={submitting}>
                Register pharmacy
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <Input
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Search by name, location, or phone…"
        aria-label="Search pharmacies"
        className="max-w-md"
      />

      {loading && pharmacies.length === 0 ? (
        <SkeletonText lines={5} />
      ) : error && pharmacies.length === 0 ? (
        <Card>
          <CardContent className="space-y-3 p-6 text-center">
            <p className="text-sm text-danger">{error}</p>
            <Button variant="secondary" onClick={() => void load()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : visible.length === 0 ? (
        <EmptyState
          title="No pharmacies yet"
          description="Register your first pharmacy to start assigning manager and dispenser accounts."
          action={
            <Button onClick={() => setShowForm(true)}>Register pharmacy</Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((pharmacy) => (
            <Card key={pharmacy.id} className="overflow-hidden">
              {pharmacy.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={pharmacy.image_url}
                  alt={pharmacy.name}
                  loading="lazy"
                  decoding="async"
                  className="h-40 w-full object-cover"
                />
              ) : (
                <div className="flex h-40 items-center justify-center bg-surface-subtle text-muted">
                  <BuildingIcon size={48} />
                </div>
              )}
              <CardContent className="space-y-3 p-4">
                <div>
                  <p className="font-display text-base font-semibold text-foreground">
                    {pharmacy.name}
                  </p>
                  <p className="text-xs text-muted">
                    {pharmacy.location} · {pharmacy.phone}
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <Badge tone="neutral">
                    Managers {pharmacy.seats?.managers ?? 0}/
                    {pharmacy.seats?.manager_limit ?? 2}
                  </Badge>
                  <Badge tone="neutral">
                    Dispensers {pharmacy.seats?.dispensers ?? 0}/
                    {pharmacy.seats?.dispenser_limit ?? 3}
                  </Badge>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <Link href={`/pharmacies/${pharmacy.id}`}>
                    <Button size="sm">Manage staff</Button>
                  </Link>
                  <Button
                    size="sm"
                    variant="danger"
                    title={`Delete ${pharmacy.name}`}
                    onClick={() => void handleDelete(pharmacy)}
                  >
                    Delete
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
