import { z } from 'zod';
import { UNIT_OPTIONS } from '@/config/units';

const unitSchema = z.enum(UNIT_OPTIONS);

const recipeSchema = z.array(
  z.object({
    ingredientId: z.number().int().positive(),
    quantity: z.number().positive(),
  })
);

export const categorySchema = z.object({
  name: z.string().trim().min(1).max(80),
  isAddition: z.boolean().default(false),
  isInventory: z.boolean().default(false),
  isActive: z.boolean().default(true),
}).strict();

export const productSchema = z.object({
  name: z.string().min(1).max(160),
  description: z.string().max(2000).nullable().optional(),
  preparationRecipe: z.string().max(10000).nullable().optional(),
  price: z.number().min(0),
  rappiPrice: z.number().min(0).nullable().optional(),
  stock: z.number().min(0).default(0),
  minStock: z.number().min(0).default(0),
  typeUnity: unitSchema.nullable().optional(),
  barcode: z.string().max(80).nullable().optional(),
  categoryId: z.number().int().positive(),
  inventoryCategoryId: z.number().int().positive().nullable().optional(),
  isActive: z.boolean().default(true),
  isStaffDiscountExempt: z.boolean().default(false),
  hasDirectStock: z.boolean().default(false),
  ingredients: recipeSchema.optional(),
});

export const ingredientSchema = z.object({
  name: z.string().min(1).max(160),
  description: z.string().max(1000).nullable().optional(),
  price: z.number().min(0).default(0),
  stock: z.number().min(0).default(0),
  minStock: z.number().min(0).default(0),
  typeUnity: unitSchema.default('und'),
  categoryId: z.number().int().positive(),
  providerId: z.number().int().positive(),
});

export const userSchema = z.object({
  username: z.string().min(1).max(80),
  email: z.string().email().max(160),
  password: z.string().min(6).max(128),
  role: z.enum(['ADMIN', 'WORKER']).default('WORKER'),
  defaultBranchId: z.number().int().positive().nullable().optional(),
  isActive: z.boolean().default(true),
}).strict();

export const branchSchema = z.object({
  name: z.string().min(1).max(160),
  address: z.string().max(300).nullable().optional(),
  phone: z.string().max(40).nullable().optional(),
  printerApi: z.string().max(500).nullable().optional(),
  isActive: z.boolean().default(true),
}).strict();

export const platformTenantSchema = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug solo minúsculas, números y guiones'),
  name: z.string().min(1).max(160),
  type: z.enum(['RESTAURANT', 'FRUVER', 'HYBRID']).default('RESTAURANT'),
  nit: z.string().max(40).nullable().optional(),
  themeMode: z.enum(['LIGHT', 'DARK']).default('LIGHT'),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#FEDB71'),
  stockZeroPolicy: z.enum(['BLOCK', 'CLAMP_ZERO']).default('BLOCK'),
  capabilities: z.record(z.string(), z.union([z.boolean(), z.string()])).nullable().optional(),
  branchName: z.string().min(1).max(160).default('Sede Principal'),
  adminEmail: z.string().email().max(160),
  adminUsername: z.string().min(1).max(80),
  adminPassword: z.string().min(6).max(128),
}).strict();
