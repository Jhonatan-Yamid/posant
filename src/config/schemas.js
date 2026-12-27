import { z } from 'zod';

const recipeSchema = z.array(
  z.object({
    ingredientId: z.number().int().positive(),
    quantity: z.number().positive(),
  })
);

export const productSchema = z.object({
  name: z.string().min(1).max(160),
  description: z.string().max(2000).nullable().optional(),
  price: z.number().min(0),
  rappiPrice: z.number().min(0).nullable().optional(),
  stock: z.number().min(0).default(0),
  minStock: z.number().min(0).default(0),
  typeUnity: z.string().max(30).nullable().optional(),
  barcode: z.string().max(80).nullable().optional(),
  category: z.string().max(80).default('Desconocida'),
  isActive: z.boolean().default(true),
  ingredients: recipeSchema.optional(),
});

export const ingredientSchema = z.object({
  name: z.string().min(1).max(160),
  description: z.string().max(1000).nullable().optional(),
  price: z.number().min(0).default(0),
  stock: z.number().min(0).default(0),
  minStock: z.number().min(0).default(0),
  typeUnity: z.string().min(1).max(30).default('und'),
  origin: z.string().max(80).default('Desconocido'),
  providerId: z.number().int().positive().nullable().optional(),
});
