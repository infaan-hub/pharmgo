// Shared API DTO types for the pharmacy POS frontend.

export interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export type { AuthUser } from "@/lib/api";

export interface PublicPharmacy {
  id: string;
  name: string;
  location: string;
  phone: string;
  image_available: boolean;
  image_url: string | null;
}

export interface Pharmacy extends PublicPharmacy {
  licence_number: string;
  licence_expiry_date: string | null;
  subscription: {
    start_at: string | null;
    end_at: string | null;
    bonus_days: number;
  };
  seats?: {
    managers: number;
    dispensers: number;
    manager_limit: number;
    dispenser_limit: number;
  };
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  name: string;
  description: string;
  pharmacy_id: string | null;
  medicine_count?: number;
  created_at: string;
  updated_at: string;
}

export interface MedicineBarcodeLabel {
  id: string;
  barcode: string;
  unit_id: string | null;
  quantity_multiplier: number;
  is_primary: boolean;
  batch_no: string | null;
  expiry_date: string | null;
}

export interface Medicine {
  id: string;
  name: string;
  slug: string;
  brand: string | null;
  generic_name: string | null;
  strength: string | null;
  unit_of_measure: string;
  description: string;
  dosage_options: Record<string, unknown>;
  price: string;
  cost_price: string;
  stock: number;
  quantity: number;
  package_size: number | null;
  package_price: string | null;
  package_cost: string | null;
  batch_no: string | null;
  expiry_date: string | null;
  barcode: string;
  barcode_label_size: string;
  requires_prescription: boolean;
  image: string | null;
  image_available: boolean;
  image_url: string | null;
  category_id: string | null;
  category_name: string | null;
  category: { id: string; name: string } | null;
  pharmacy_id: string | null;
  pharmacy_name: string | null;
  is_active: boolean;
  in_stock: boolean;
  created_at: string;
  updated_at: string;
  barcodes?: MedicineBarcodeLabel[];
}

export interface SaleItemDTO {
  id: string;
  medicine_id: string;
  medicine_name: string | null;
  barcode: string | null;
  quantity: number;
  price: string;
  total: string;
  unit_of_measure: string | null;
  package_size: number | null;
}

export interface SaleDTO {
  id: string;
  customer_full_name: string;
  customer_email: string;
  customer_phone: string;
  customer_address: string;
  payment_method: string;
  payment_confirmed: boolean;
  payment_status: string | null;
  control_number: string | null;
  pharmacy_id: string | null;
  cashier_name: string | null;
  subtotal: string;
  discount: string;
  grand_total: string;
  status: string;
  prescription_id: string | null;
  created_at: string;
  items: SaleItemDTO[];
  receipt?: string | null;
}

export interface SaleReturnLabel {
  id: string;
  barcode: string;
  legacy_barcode: string | null;
  batch_no: string | null;
  expiry_date: string | null;
  sold: boolean;
}

export interface SaleReturnItem extends SaleItemDTO {
  returned: boolean;
  labels: SaleReturnLabel[];
}

export interface SaleReturnState {
  sale: SaleDTO;
  items: SaleReturnItem[];
  refunded: boolean;
  fully_returned: boolean;
}

export interface StockMovement {
  id: string;
  medicine_id: string;
  medicine_name: string | null;
  medicine_barcode: string | null;
  pharmacy_id: string | null;
  sale_item_id: string | null;
  performed_by: string | null;
  performed_by_name: string | null;
  reference: string | null;
  notes: string | null;
  quantity: number;
  movement_type: string;
  date: string;
}

export interface PrescriptionDTO {
  id: string;
  pharmacy_id: string | null;
  patient_name: string;
  patient_phone: string;
  uploaded_by: string;
  uploaded_by_name: string;
  image: string | null;
  file: string | null;
  image_available: boolean;
  image_url: string | null;
  status: string;
  pharmacist_notes: string;
  linked_medicines: string[];
  linked_medicine_names: string[];
  linkedMedicines: Array<{ id: string; name: string }>;
  created_at: string;
  updated_at: string;
}

export interface AppNotification {
  id: string;
  type: string;
  severity: string;
  title: string;
  body: string;
  link_path: string | null;
  entity_type: string | null;
  entity_id: string | null;
  pharmacy_id: string | null;
  is_read: boolean;
  created_at: string;
}

export interface StaffUser {
  id: string;
  username: string;
  email: string;
  full_name: string;
  phone: string;
  address: string;
  role: string;
  is_active: boolean;
  is_staff: boolean;
  pharmacy_id: string | null;
  pharmacy_name: string | null;
  locked: boolean;
  failed_login_attempts: number;
  last_login: string | null;
  created_at: string;
}

export interface DashboardOverview {
  range: string;
  generated_at?: string;
  period: { start: string; end: string };
  pharmacy_id: string | null;
  scope: string;
  metrics: {
    revenue: number;
    revenue_change_pct: number;
    sales_count: number;
    sales_change_pct: number;
    units_sold: number;
    units_change_pct: number;
    gross_profit: number;
    gross_margin_pct: number;
    profit_change_pct: number;
    discounts_given: number;
    average_basket: number;
  };
  trend: Array<{ label: string; revenue: number; sales: number; units?: number }>;
  payment_methods: Array<{ method: string; revenue: number; sales: number }>;
  top_sellers: Array<{
    medicine_id: string;
    medicine_name: string;
    barcode: string | null;
    quantity: number;
    revenue: number;
  }>;
  top_pharmacies?: Array<{
    pharmacy_id: string | null;
    name: string;
    revenue: number;
    sales: number;
  }>;
  profitability: {
    items: Array<{
      medicine_id: string;
      medicine_name: string;
      barcode: string;
      category: string | null;
      stock: number;
      price: number;
      cost_price: number;
      margin_per_unit: number;
      units_sold: number;
      discount_provided: number;
      profit_earned: number;
      stock_cost_value: number;
      potential_profit: number;
      quantity: number;
      revenue: number;
      cost: number;
      profit: number;
      margin_pct: number;
    }>;
    totals: {
      stock_cost_value: number;
      retail_value: number;
      potential_profit: number;
      profit_earned: number;
      discount_provided: number;
      products_count: number;
      stock_units: number;
    };
  };
  recent_sales: Array<{
    id: string;
    customer_name: string;
    cashier_name: string | null;
    control_number: string | null;
    payment_status: string | null;
    total: number;
    status: string;
    item_count: number;
    created_at: string;
  }>;
  inventory: {
    medicines: number;
    units_in_stock: number;
    low_stock: number;
    out_of_stock: number;
  };
  low_stock_items: Array<{
    id: string;
    name: string;
    barcode: string;
    quantity: number;
  }>;
  recent_movements: Array<{
    id: string;
    medicine_name: string;
    movement_type: string;
    quantity: number;
    performed_by_name: string | null;
    date: string;
  }>;
}

export interface ReportsResponse extends DashboardOverview {
  z_report: {
    revenue: number;
    discounts_given: number;
    gross_profit: number;
    gross_margin_pct: number;
    sales_count: number;
    units_sold: number;
    average_basket: number;
    payment_methods: DashboardOverview["payment_methods"];
  };
  cashier_activity: Array<{
    user_id: string;
    name: string;
    role: string;
    sales_count: number;
    revenue: number;
  }>;
  dead_stock?: {
    threshold_days: number;
    items: Array<{
      medicine_id: string;
      medicine_name: string;
      barcode: string;
      stock: number;
      price: number;
      stock_value: number;
      last_sold_at: string | null;
    }>;
    totals: {
      count: number;
      units: number;
      stock_value: number;
    };
  };
}
