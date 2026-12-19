// Generic (active-ingredient) medicine catalog for the Tanzania market.
//
// Educational reference only: it is not an official register of medicines
// approved in Tanzania, not prescribing guidance, and not exhaustive.
// Registration, availability and permitted use must be checked against the
// current TMDA register and the national STG/NEMLIT guidelines.

export interface GenericCategory {
  /** Stable slug used in URLs and keys. */
  id: string;
  label: string;
  items: string[];
}

export const GENERIC_CATEGORIES: GenericCategory[] = [
  {
    id: "painkillers",
    label: "Painkillers and fever medicines",
    items: [
      "Paracetamol",
      "Mefenamic acid",
      "Ibuprofen",
      "Tramadol",
      "Diclofenac",
      "Morphine",
      "Aspirin",
      "Codeine",
      "Naproxen",
      "Celecoxib",
    ],
  },
  {
    id: "antibiotics",
    label: "Antibiotics",
    items: [
      "Amoxicillin",
      "Flucloxacillin",
      "Ampicillin",
      "Erythromycin",
      "Azithromycin",
      "Gentamicin",
      "Ciprofloxacin",
      "Co-trimoxazole",
      "Metronidazole",
      "Amoxicillin + clavulanic acid",
      "Doxycycline",
      "Clindamycin",
      "Ceftriaxone",
      "Nitrofurantoin",
      "Cefixime",
      "Chloramphenicol",
      "Cephalexin",
    ],
  },
  {
    id: "malaria",
    label: "Malaria medicines",
    items: [
      "Artemether",
      "Piperaquine",
      "Lumefantrine",
      "Sulfadoxine + pyrimethamine",
      "Artesunate",
      "Primaquine",
      "Quinine",
      "Chloroquine",
      "Dihydroartemisinin",
    ],
  },
  {
    id: "antifungal",
    label: "Antifungal medicines",
    items: [
      "Fluconazole",
      "Ketoconazole",
      "Clotrimazole",
      "Terbinafine",
      "Miconazole",
      "Griseofulvin",
      "Nystatin",
    ],
  },
  {
    id: "antiparasitic",
    label: "Antiparasitic and deworming medicines",
    items: [
      "Albendazole",
      "Praziquantel",
      "Mebendazole",
      "Ivermectin",
      "Metronidazole",
      "Pyrantel pamoate",
      "Tinidazole",
    ],
  },
  {
    id: "gastrointestinal",
    label: "Gastrointestinal medicines",
    items: [
      "Omeprazole",
      "Oral rehydration salts (ORS)",
      "Pantoprazole",
      "Zinc sulfate",
      "Esomeprazole",
      "Lactulose",
      "Lansoprazole",
      "Bisacodyl",
      "Aluminium hydroxide",
      "Domperidone",
      "Magnesium hydroxide",
      "Ondansetron",
      "Loperamide",
      "Metoclopramide",
    ],
  },
  {
    id: "allergy-respiratory",
    label: "Allergy and respiratory medicines",
    items: [
      "Cetirizine",
      "Budesonide",
      "Loratadine",
      "Prednisolone",
      "Chlorpheniramine",
      "Dexamethasone",
      "Diphenhydramine",
      "Montelukast",
      "Salbutamol",
      "Aminophylline",
      "Beclometasone",
      "Hydrocortisone",
    ],
  },
  {
    id: "cardio",
    label: "Blood pressure and heart medicines",
    items: [
      "Amlodipine",
      "Spironolactone",
      "Atenolol",
      "Bisoprolol",
      "Nifedipine",
      "Valsartan",
      "Losartan",
      "Propranolol",
      "Enalapril",
      "Atorvastatin",
      "Captopril",
      "Simvastatin",
      "Lisinopril",
      "Aspirin",
      "Hydrochlorothiazide",
      "Clopidogrel",
      "Furosemide",
    ],
  },
  {
    id: "diabetes",
    label: "Diabetes medicines",
    items: [
      "Metformin",
      "NPH insulin",
      "Glibenclamide",
      "Insulin glargine",
      "Gliclazide",
      "Empagliflozin",
      "Glimepiride",
      "Dapagliflozin",
      "Regular insulin",
      "Sitagliptin",
    ],
  },
  {
    id: "vitamins",
    label: "Vitamins and supplements",
    items: [
      "Folic acid",
      "Vitamin B12 (cyanocobalamin)",
      "Ferrous sulfate",
      "Vitamin D3 (cholecalciferol)",
      "Vitamin C (ascorbic acid)",
      "Vitamin A",
      "Vitamin B complex",
      "Calcium carbonate",
      "Vitamin B1 (thiamine)",
      "Zinc sulfate",
      "Vitamin B6 (pyridoxine)",
      "Multivitamins",
    ],
  },
  {
    id: "maternal",
    label: "Reproductive and maternal health medicines",
    items: [
      "Oxytocin",
      "Levonorgestrel",
      "Misoprostol",
      "Ethinylestradiol",
      "Magnesium sulfate",
      "Norethisterone",
      "Ferrous sulfate",
      "Clomifene",
      "Folic acid",
      "Clotrimazole",
      "Medroxyprogesterone acetate",
      "Miconazole",
    ],
  },
  {
    id: "eye-ear",
    label: "Eye and ear medicines",
    items: [
      "Chloramphenicol",
      "Latanoprost",
      "Ciprofloxacin (eye drops)",
      "Dexamethasone (eye drops)",
      "Tetracycline (eye ointment)",
      "Artificial tears",
      "Timolol",
      "Gentamicin (ear drops)",
    ],
  },
  {
    id: "skin",
    label: "Skin medicines",
    items: [
      "Hydrocortisone (cream)",
      "Benzyl benzoate",
      "Betamethasone (cream)",
      "Calamine lotion",
      "Clotrimazole (cream)",
      "Mupirocin",
      "Miconazole (cream)",
      "Silver sulfadiazine",
      "Permethrin",
      "Acyclovir (cream)",
    ],
  },
  {
    id: "hiv-antiviral",
    label: "HIV and antiviral medicines",
    items: [
      "Tenofovir",
      "Abacavir",
      "Lamivudine",
      "Nevirapine",
      "Dolutegravir",
      "Acyclovir",
      "Efavirenz",
      "Valacyclovir",
      "Zidovudine",
      "Oseltamivir",
    ],
  },
];

/** Every distinct generic name, alphabetically sorted. */
export const ALL_GENERICS: string[] = Array.from(
  new Set(GENERIC_CATEGORIES.flatMap((category) => category.items)),
).sort((a, b) => a.localeCompare(b));

export const GENERIC_MAX_LENGTH = 120;

/** Normalizes a typed/picked generic name to a stored value or null. */
export function normalizeGenericName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().slice(0, GENERIC_MAX_LENGTH);
  return trimmed || null;
}

/** Case-insensitive lookup of the category a generic name belongs to. */
export function genericCategoryFor(
  name: string,
): GenericCategory | undefined {
  const needle = name.trim().toLowerCase();
  return GENERIC_CATEGORIES.find((category) =>
    category.items.some((item) => item.toLowerCase() === needle),
  );
}
