"use client";

// Prescription queue: upload scans, pharmacist review (approve/reject),
// link medicines so POS checkout can sell Rx items against them.

import * as React from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { useProducts } from "@/hooks/useProducts";
import {
  apiDelete,
  apiGet,
  apiPatch,
  apiUpload,
  errorMessage,
} from "@/lib/api";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { SkeletonText } from "@/components/ui/skeleton";
import { formatBusinessDateTime } from "@/lib/format";
import { normalizeRole } from "@/lib/auth/roles";
import { useToast } from "@/components/ui/toast";
import type { Paginated, PrescriptionDTO } from "@/types/api";
import { cn } from "@/lib/utils";
import { IMAGE_ACCEPT, validateImageFile } from "@/lib/image-upload";

export default function PrescriptionsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const role = normalizeRole(user?.role);
  const canDecide = role === "manager" || role === "admin";

  const [prescriptions, setPrescriptions] = React.useState<PrescriptionDTO[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState("");

  const [patientName, setPatientName] = React.useState("");
  const [patientPhone, setPatientPhone] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const [filePreview, setFilePreview] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState(false);
  const [linkSearch, setLinkSearch] = React.useState("");
  const [linkedIds, setLinkedIds] = React.useState<string[]>([]);

  const { data: searchResults } = useProducts({
    search: linkSearch.trim() || undefined,
    page_size: 20,
  });

  const [notesById, setNotesById] = React.useState<Record<string, string>>({});
  const [linkById, setLinkById] = React.useState<Record<string, string[]>>({});
  const [busyId, setBusyId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!file) {
      setFilePreview(null);
      return;
    }
    const preview = URL.createObjectURL(file);
    setFilePreview(preview);
    return () => URL.revokeObjectURL(preview);
  }, [file]);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const suffix = status ? `?status=${status}&page_size=100` : "?page_size=100";
      const data = await apiGet<Paginated<PrescriptionDTO>>(
        `/api/prescriptions/${suffix}`,
        { bypassCache: true },
      );
      setPrescriptions(data.results ?? []);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [status]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const upload = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!file) {
      toast("Choose a prescription image first.", "error");
      return;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      if (patientName.trim()) form.append("patient_name", patientName.trim());
      if (patientPhone.trim()) form.append("patient_phone", patientPhone.trim());
      linkedIds.forEach((id) => form.append("linked_medicine_ids", id));
      await apiUpload("/api/prescriptions/", form);
      toast("Prescription uploaded — awaiting pharmacist review.");
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setPatientName("");
      setPatientPhone("");
      setLinkedIds([]);
      await load();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setUploading(false);
    }
  };

  const decide = async (id: string, decision: "approve" | "reject") => {
    setBusyId(id);
    try {
      await apiPatch(`/api/prescriptions/${id}/${decision}/`, {
        pharmacist_notes: notesById[id] ?? "",
        linked_medicine_ids: linkById[id] ?? [],
      });
      toast(`Prescription ${decision === "approve" ? "approved" : "rejected"}.`);
      await load();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm(`Delete prescription #${id}?`)) return;
    try {
      await apiDelete(`/api/prescriptions/${id}/`);
      toast("Prescription deleted.");
      await load();
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  const toggleLink = (
    map: Record<string, string[]>,
    setMap: (m: Record<string, string[]>) => void,
    prescriptionId: string,
    medicineId: string,
  ) => {
    const current = map[prescriptionId] ?? [];
    const next = current.includes(medicineId)
      ? current.filter((x) => x !== medicineId)
      : [...current, medicineId];
    setMap({ ...map, [prescriptionId]: next });
  };

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-6">
      <PageHeader
        eyebrow="Pharmacy"
        title="Prescriptions"
        description="Upload prescription scans, review them as the pharmacist-in-charge, and link medicines so the POS can sell Rx items."
        actions={
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-48" aria-label="Status filter">
            <option value="">All statuses</option>
            <option value="pending">Pending review</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </Select>
        }
      />

      {error ? (
        <p className="mb-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-red-100">{error}</p>
      ) : null}

      <div className="grid items-start gap-4 xl:grid-cols-[380px_1fr]">
        <Card className="h-fit">
          <CardHeader title="Upload prescription" subtitle="Photo or scan from the patient." />
          <CardContent className="py-4">
            <form onSubmit={upload} className="space-y-3">
              <Field labelTone="muted" label="Patient name">
                <Input value={patientName} onChange={(e) => setPatientName(e.target.value)} placeholder="Full name" />
              </Field>
              <Field labelTone="muted" label="Patient phone">
                <Input value={patientPhone} onChange={(e) => setPatientPhone(e.target.value)} placeholder="07XX XXX XXX" />
              </Field>
              <Field
                labelTone="muted"
                label="Prescription image *"
                hint="PNG, JPEG, WEBP or GIF · up to 4 MB."
              >
                <Input
                  ref={fileInputRef}
                  type="file"
                  accept={IMAGE_ACCEPT}
                  onChange={(e) => {
                    const selected = e.target.files?.[0] ?? null;
                    if (selected) {
                      const problem = validateImageFile(selected);
                      if (problem) {
                        toast(problem, "error");
                        e.target.value = "";
                        setFile(null);
                        return;
                      }
                    }
                    setFile(selected);
                  }}
                  required
                />
              </Field>
              {file && filePreview ? (
                <div className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={filePreview}
                    alt="Selected prescription preview"
                    className="h-16 w-16 shrink-0 rounded-lg object-cover"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{file.name}</p>
                    <p className="text-xs text-faint">{(file.size / 1024 / 1024).toFixed(1)} MB</p>
                  </div>
                </div>
              ) : null}
              <Field labelTone="muted" label="Link medicines (optional)" hint="Search and tick the medicines this prescription covers.">
                <Input
                  value={linkSearch}
                  onChange={(e) => setLinkSearch(e.target.value)}
                  placeholder="Search medicines…"
                />
              </Field>
              {linkSearch.trim() ? (
                <ul className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-white/[0.07] bg-white/[0.02] p-2">
                  {(searchResults?.results ?? []).map((m) => (
                    <li key={m.id}>
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-foreground hover:bg-white/[0.04]">
                        <input
                          type="checkbox"
                          checked={linkedIds.includes(m.id)}
                          onChange={() =>
                            setLinkedIds((prev) =>
                              prev.includes(m.id)
                                ? prev.filter((x) => x !== m.id)
                                : [...prev, m.id],
                            )
                          }
                          className="h-4 w-4 accent-[#4caf50]"
                        />
                        <span className="truncate">
                          {m.name}
                          {m.requires_prescription ? "" : " (OTC)"}
                        </span>
                      </label>
                    </li>
                  ))}
                  {(searchResults?.results?.length ?? 0) === 0 ? (
                    <li className="px-2 py-2 text-sm text-faint">No matches.</li>
                  ) : null}
                </ul>
              ) : null}
              {linkedIds.length > 0 ? (
                <p className="text-xs text-muted">
                  {linkedIds.length} medicine(s) linked — they can be sold once approved.
                </p>
              ) : null}
              <Button type="submit" className="w-full" loading={uploading}>
                Upload for review
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="space-y-3">
          {loading ? (
            <Card>
              <CardContent className="space-y-3 py-5">
                {Array.from({ length: 4 }).map((_, i) => (
                  <SkeletonText key={i} className="h-24" />
                ))}
              </CardContent>
            </Card>
          ) : prescriptions.length === 0 ? (
            <Card>
              <EmptyState title="No prescriptions" subtitle="Uploaded prescriptions awaiting review will appear here." />
            </Card>
          ) : (
            prescriptions.map((p) => (
              <Card key={p.id}>
                <CardContent className="py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground">
                        Rx #{p.id}
                        {p.patient_name ? ` — ${p.patient_name}` : ""}
                      </p>
                      <p className="mt-0.5 text-xs text-faint">
                        {formatBusinessDateTime(p.created_at)} · uploaded by {p.uploaded_by_name}
                        {p.patient_phone ? ` · ${p.patient_phone}` : ""}
                      </p>
                    </div>
                    <StatusBadge status={p.status} />
                  </div>

                  {p.linked_medicine_names.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {p.linked_medicine_names.map((name) => (
                        <Badge key={name} tone="primary">{name}</Badge>
                      ))}
                    </div>
                  ) : null}

                  {p.pharmacist_notes ? (
                    <p className="mt-3 rounded-xl bg-white/[0.03] px-3 py-2 text-sm text-muted">
                      Note: {p.pharmacist_notes}
                    </p>
                  ) : null}

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {p.image_url ? (
                      <a href={p.image_url} target="_blank" rel="noreferrer">
                        <Button size="sm" variant="secondary">View scan</Button>
                      </a>
                    ) : p.image ? (
                      <span className="text-xs text-faint">Scan on file ({p.file ?? "upload"})</span>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => void remove(p.id)}
                      className="text-xs font-semibold text-faint hover:text-danger"
                    >
                      Delete
                    </button>
                  </div>

                  {canDecide && p.status === "pending" ? (
                    <div className="mt-4 space-y-3 border-t border-white/[0.07] pt-4">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field labelTone="muted" label="Pharmacist notes">
                          <Input
                            value={notesById[p.id] ?? ""}
                            onChange={(e) =>
                              setNotesById((prev) => ({ ...prev, [p.id]: e.target.value }))
                            }
                            placeholder="Directions, substitutions, queries…"
                          />
                        </Field>
                        <Field labelTone="muted" label="Link medicines before approving">
                          <Select
                            value=""
                            onChange={(e) => {
                              const medId = e.target.value;
                              if (!medId) return;
                              toggleLink(linkById, setLinkById, p.id, medId);
                            }}
                          >
                            <option value="">Add a medicine…</option>
                            {(searchResults?.results ?? []).map((m) => (
                              <option key={m.id} value={m.id}>{m.name}</option>
                            ))}
                          </Select>
                        </Field>
                      </div>
                      {(linkById[p.id] ?? []).length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {(linkById[p.id] ?? []).map((mid) => {
                            const med = (searchResults?.results ?? []).find((x) => x.id === mid);
                            return (
                              <Badge key={mid} tone="primary">
                                {med?.name ?? mid}
                                <button
                                  type="button"
                                  aria-label={`Unlink ${med?.name ?? mid}`}
                                  className="ml-1"
                                  onClick={() => toggleLink(linkById, setLinkById, p.id, mid)}
                                >
                                  ×
                                </button>
                              </Badge>
                            );
                          })}
                        </div>
                      ) : null}
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          loading={busyId === p.id}
                          onClick={() => void decide(p.id, "approve")}
                        >
                          Approve &amp; link
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={busyId === p.id}
                          onClick={() => void decide(p.id, "reject")}
                        >
                          Reject
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  {p.status !== "pending" ? (
                    <p className={cn("mt-3 text-xs", p.status === "approved" ? "text-success" : "text-danger")}>
                      {p.status === "approved"
                        ? "Approved — POS can sell the linked Rx medicines against this prescription."
                        : "Rejected — the patient needs a new prescription before Rx sale."}
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
