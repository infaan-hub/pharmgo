/**
 * Idempotent development seed for the pharmacy POS system.
 * Creates one pharmacy (active subscription), an administrator, a
 * pharmacy manager and a dispenser, categories, and a small medicine
 * catalogue with per-unit barcode labels. Re-running never duplicates
 * or overwrites rows (matched on username / pharmacy name / barcode).
 *
 * Usage: npm run db:seed
 */
import { PrismaClient } from "@prisma/client";
import path from "node:path";
import { hashPassword } from "../lib/auth/password";

try {
  process.loadEnvFile(path.join(process.cwd(), ".env"));
} catch {
  // no .env — rely on the ambient environment
}

const prisma = new PrismaClient();

const PASSWORD = "Pharmgo!2026";
const ADMIN_PASSWORD = "admin@504";

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || `medicine-${Date.now()}`
  );
}

const CATEGORIES = [
  { name: "Analgesics", description: "Pain and fever relief." },
  { name: "Antibiotics", description: "Prescription antibiotics." },
  { name: "Vitamins", description: "Vitamins and supplements." },
  { name: "Personal Care", description: "Daily personal care and hygiene." },
];

interface SeedMedicine {
  name: string;
  brand: string;
  category: string;
  price: number;
  cost: number;
  quantity: number;
  rx: boolean;
  unit?: string;
}

const MEDICINES: SeedMedicine[] = [
  { name: "Paracetamol 500mg", brand: "HealthLab", category: "Analgesics", price: 4500, cost: 2800, quantity: 240, rx: false },
  { name: "Ibuprofen 400mg", brand: "HealthLab", category: "Analgesics", price: 5250, cost: 3400, quantity: 180, rx: false },
  { name: "Amoxicillin 500mg", brand: "BioCure", category: "Antibiotics", price: 12000, cost: 7800, quantity: 90, rx: true },
  { name: "Azithromycin 250mg", brand: "BioCure", category: "Antibiotics", price: 15500, cost: 10200, quantity: 60, rx: true },
  { name: "Vitamin C 1000mg", brand: "NaturePlus", category: "Vitamins", price: 8999, cost: 5200, quantity: 400, rx: false, unit: "bottle" },
  { name: "Vitamin D3 2000IU", brand: "NaturePlus", category: "Vitamins", price: 7500, cost: 4600, quantity: 320, rx: false, unit: "bottle" },
  { name: "Cetirizine 10mg", brand: "AllerFree", category: "Analgesics", price: 3750, cost: 2100, quantity: 300, rx: false },
  { name: "Hand Sanitizer 500ml", brand: "CleanCo", category: "Personal Care", price: 6000, cost: 3600, quantity: 500, rx: false, unit: "bottle" },
];

async function allocateBarcode(medicineBarcode: string): Promise<string> {
  try {
    const rows = await prisma.$queryRaw<Array<{ value: string }>>`
      SELECT nextval('pharmgo_unit_barcode_seq')::text AS value
    `;
    return rows[0]?.value ?? medicineBarcode;
  } catch {
    return medicineBarcode;
  }
}

async function main() {
  const now = new Date();
  const subscriptionStart = new Date(now.getTime() - 30 * 24 * 3600_000);
  const subscriptionEnd = new Date(now.getTime() + 335 * 24 * 3600_000);

  // ---- Pharmacy ---------------------------------------------------------
  let pharmacy = await prisma.pharmacy.findFirst({
    where: { name: "PharmGo Pharmacy — Stone Town" },
  });
  if (!pharmacy) {
    pharmacy = await prisma.pharmacy.create({
      data: {
        name: "PharmGo Pharmacy — Stone Town",
        location: "Stone Town, Zanzibar",
        phone: "+255700000001",
        licenceNumber: "PPB-ZNZ-0001",
        licenceExpiryDate: new Date(now.getTime() + 300 * 24 * 3600_000),
        subscriptionStartAt: subscriptionStart,
        subscriptionEndAt: subscriptionEnd,
        subscriptionBonusDays: 7,
      },
    });
    console.log("Created pharmacy:", pharmacy.name);
  }

  // ---- Users -------------------------------------------------------------
  const users = [
    {
      username: "admin",
      email: "admin@pharmgo.local",
      phone: "+255700000010",
      fullName: "PharmGo Administrator",
      role: "admin" as const,
      pharmacyId: null as bigint | null,
      isStaff: true,
    },
    {
      username: "manager1",
      email: "manager@pharmgo.local",
      phone: "+255700000011",
      fullName: "Fatma Ali (Pharmacist-in-Charge)",
      role: "manager" as const,
      pharmacyId: pharmacy.id,
      isStaff: false,
    },
    {
      username: "dispenser1",
      email: "dispenser@pharmgo.local",
      phone: "+255700000012",
      fullName: "Juma Khamis (Dispenser)",
      role: "dispenser" as const,
      pharmacyId: pharmacy.id,
      isStaff: false,
    },
  ];

  for (const u of users) {
    const existing = await prisma.user.findUnique({
      where: { username: u.username },
    });
    if (!existing) {
      const password = u.role === "admin" ? ADMIN_PASSWORD : PASSWORD;
      await prisma.user.create({
        data: {
          username: u.username,
          email: u.email,
          phone: u.phone,
          fullName: u.fullName,
          firstName: u.fullName.split(" ")[0] ?? "",
          password: hashPassword(password),
          role: u.role,
          pharmacyId: u.pharmacyId,
          isStaff: u.isStaff,
        },
      });
      console.log(`Created ${u.role} account: ${u.username} / ${password}`);
    }
  }

  // ---- Categories ---------------------------------------------------------
  const categoryByName = new Map<string, bigint>();
  for (const c of CATEGORIES) {
    let row = await prisma.category.findFirst({
      where: { name: c.name, pharmacyId: pharmacy.id },
    });
    if (!row) {
      row = await prisma.category.create({
        data: { name: c.name, description: c.description, pharmacyId: pharmacy.id },
      });
    }
    categoryByName.set(c.name, row.id);
  }

  // ---- Medicines + unit labels -------------------------------------------
  const manager = await prisma.user.findUnique({
    where: { username: "manager1" },
    select: { id: true },
  });

  for (const [index, med] of MEDICINES.entries()) {
    const barcode = `PG-SEED-${String(index + 1).padStart(3, "0")}`;
    const existing = await prisma.medicine.findUnique({
      where: { barcode },
      select: { id: true },
    });
    if (existing) continue;

    const row = await prisma.medicine.create({
      data: {
        name: med.name,
        slug: `${slugify(med.name)}-${index + 1}`,
        brand: med.brand,
        unitOfMeasure: med.unit ?? "each",
        categoryId: categoryByName.get(med.category) ?? null,
        pharmacyId: pharmacy.id,
        price: med.price,
        costPrice: med.cost,
        quantity: med.quantity,
        batchNo: `DEMO-${String(index + 1).padStart(3, "0")}`,
        expiryDate: new Date("2099-12-31T23:59:59.999Z"),
        barcode,
        requiresPrescription: med.rx,
        description: `${med.name} — seeded opening stock.`,
      },
    });

    // One tracked unit label per physical piece. Use one sequence query for
    // speed; fall back to deterministic per-piece labels on older databases.
    let codes: string[] = [];
    try {
      const rows = await prisma.$queryRaw<Array<{ value: string }>>`
        SELECT nextval('pharmgo_unit_barcode_seq')::text AS value
        FROM generate_series(1, ${med.quantity})
      `;
      codes = rows.map((row) => row.value);
    } catch {
      for (let i = 0; i < med.quantity; i++) {
        codes.push(await allocateBarcode(`${barcode}-U${i + 1}`));
      }
    }
    if (codes.length > 0) {
      await prisma.medicineBarcode.createMany({
        data: codes.map((code) => ({
          medicineId: row.id,
          barcode: code,
          isPrimary: false,
          batchNo: `DEMO-${String(index + 1).padStart(3, "0")}`,
          expiryDate: new Date("2099-12-31T23:59:59.999Z"),
        })),
        skipDuplicates: true,
      });
    }

    if (manager) {
      await prisma.stockMovement.create({
        data: {
          medicineId: row.id,
          quantity: med.quantity,
          movementType: "IN",
          performedById: manager.id,
          reference: "SEED-OPENING",
          notes: "Seed opening stock",
        },
      });
    }
    console.log(`Seeded medicine: ${med.name} (${med.quantity} units)`);
  }

  console.log("Seed complete.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
