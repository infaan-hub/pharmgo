import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { PharmacyLoginClient } from "./pharmacy-login-client";

export const dynamic = "force-dynamic";

async function loadPharmacy(id: string) {
  if (!/^\d+$/.test(id)) return null;
  try {
    return await prisma.pharmacy.findUnique({
      where: { id: BigInt(id) },
      select: {
        id: true,
        name: true,
        location: true,
        phone: true,
        imageName: true,
        imageContentType: true,
        updatedAt: true,
      },
    });
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const pharmacy = await loadPharmacy(id);
  if (!pharmacy) {
    return { title: "PharmGo" };
  }
  const description = [pharmacy.location, pharmacy.phone]
    .filter(Boolean)
    .join(" · ");
  const hasImage = Boolean(pharmacy.imageName || pharmacy.imageContentType);
  const imageUrl = hasImage
    ? `${env.publicUrl}/api/pharmacies/${pharmacy.id.toString()}/image`
    : `${env.publicUrl}/icon-512.png`;
  const url = `${env.publicUrl}/login/${pharmacy.id.toString()}`;
  return {
    title: "PharmGo",
    description: description || "Pharmacy staff sign-in for POS and inventory.",
    applicationName: "PharmGo",
    manifest: `/api/pharmacies/${pharmacy.id.toString()}/manifest`,
    appleWebApp: {
      capable: true,
      title: "PharmGo",
      statusBarStyle: "default",
    },
    other: {
      "apple-mobile-web-app-capable": "yes",
    },
    openGraph: {
      title: "PharmGo",
      description: description || "Staff sign-in for POS and inventory.",
      siteName: "PharmGo",
      type: "website",
      locale: "en_TZ",
      url,
      images: [{ url: imageUrl, alt: "PharmGo" }],
    },
    twitter: {
      card: "summary",
      title: "PharmGo",
      description: description || "Staff sign-in for POS and inventory.",
      images: [imageUrl],
    },
  };
}

export default async function PharmacyLoginPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const pharmacy = await loadPharmacy(id);
  return (
    <PharmacyLoginClient
      pharmacyId={id}
      pharmacy={
        pharmacy
          ? {
              id: pharmacy.id.toString(),
              name: pharmacy.name,
              location: pharmacy.location,
              phone: pharmacy.phone,
              image_url: pharmacy.imageName || pharmacy.imageContentType
                ? `/api/pharmacies/${pharmacy.id.toString()}/image?v=${pharmacy.updatedAt.getTime()}`
                : null,
            }
          : null
      }
    />
  );
}
