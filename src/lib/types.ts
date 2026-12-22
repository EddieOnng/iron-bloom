// 共享领域类型 —— 金额单位一律为美分整数。

export type Category = 'bags' | 'liquid-metal' | 'accessories';
export type ProductStatus = 'active' | 'draft' | 'archived';
export type PostStatus = 'draft' | 'published';
export type OrderStatus = 'pending' | 'paid' | 'failed';

export interface Product {
  id: string;
  slug: string;
  name: string;
  category: Category;
  tagline: string | null;
  description: string;
  price: number;
  compare_at_price: number | null;
  sku: string;
  stock: number;
  status: ProductStatus;
  images: string; // JSON string[]
  variants: string; // JSON VariantGroup[]
  featured: number;
  weight_g: number | null;
  dimensions: string | null;
  material_care: string | null;
  created_at: number;
  updated_at: number;
}

export interface VariantGroup {
  name: string;
  options: string[];
}

export interface Coupon {
  id: string;
  code: string;
  type: 'percent' | 'fixed';
  value: number;
  min_order: number;
  max_uses: number | null;
  used_count: number;
  expires_at: number | null;
  enabled: number;
  created_at: number;
}

export interface Post {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  cover_image: string | null;
  status: PostStatus;
  published_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface Order {
  id: string;
  paypal_order_id: string | null;
  paypal_capture_id: string | null;
  email: string;
  status: OrderStatus;
  currency: string;
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
  coupon_code: string | null;
  coupon_id: string | null;
  shipping_name: string | null;
  shipping_address: string | null;
  paypal_transaction_id: string | null;
  created_at: number;
  paid_at: number | null;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string;
  name: string;
  sku: string | null;
  variant: string | null;
  quantity: number;
  unit_price: number;
  image: string | null;
}

// 购物车行：前端唯一被信任传入的字段结构
export interface CartLineInput {
  productId: string;
  variant: string | null;
  quantity: number;
}

export interface QuoteResult {
  lines: Array<{
    productId: string;
    name: string;
    variant: string | null;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
    image: string | null;
  }>;
  subtotal: number;
  discount: number;
  couponCode: string | null;
  couponError: string | null;
  shipping: number;
  total: number;
}

export const CATEGORY_LABELS: Record<Category, string> = {
  bags: 'BAGS',
  'liquid-metal': 'LIQUID METAL',
  accessories: 'ACCESSORIES',
};
