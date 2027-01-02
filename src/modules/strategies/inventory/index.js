// Inventory strategies resolve stock deduction and reversal requirements.
// Chosen exclusively by CapabilityRegistry (inventoryMode).

export const RECIPE_FIRST_ELSE_DIRECT = 'RECIPE_FIRST_ELSE_DIRECT';
export const DIRECT_ONLY = 'DIRECT_ONLY';

const round = (n) => Math.round((Number(n) + Number.EPSILON) * 10000) / 10000;

function recipeFirst({ products }) {
  // products: [{ id, quantity, product: { id, stock, hasDirectStock, ingredients: [{ingredientId, quantity, ingredient:{stock,name,typeUnity}}] } }]
  const requirements = new Map();
  let usesRecipe = false;

  for (const item of products) {
    const recipe = item.product?.ingredients ?? [];
    if (recipe.length > 0) {
      usesRecipe = true;
      for (const row of recipe) {
        const key = `ingredient:${row.ingredientId}`;
        const need = round(item.quantity * row.quantity);
        const current = requirements.get(key) ?? {
          targetType: 'INGREDIENT',
          ingredientId: row.ingredientId,
          name: row.ingredient?.name ?? `Ingrediente ${row.ingredientId}`,
          unit: row.ingredient?.typeUnity ?? 'und',
          required: 0,
          available: Number(row.ingredient?.stock ?? 0),
        };
        current.required = round(current.required + need);
        requirements.set(key, current);
      }
    } else if (item.product?.hasDirectStock) {
      const key = `product:${item.productId}`;
      const need = round(item.quantity);
      const current = requirements.get(key) ?? {
        targetType: 'PRODUCT',
        productId: item.productId,
        name: item.product?.name ?? `Producto ${item.productId}`,
        unit: item.product?.typeUnity ?? 'und',
        required: 0,
        available: Number(item.product?.stock ?? 0),
      };
      current.required = round(current.required + need);
      requirements.set(key, current);
    }
  }
  return { requirements: [...requirements.values()], usesRecipe };
}

function directOnly({ products }) {
  const requirements = new Map();
  for (const item of products) {
    const key = `product:${item.productId}`;
    const current = requirements.get(key) ?? {
      targetType: 'PRODUCT',
      productId: item.productId,
      name: item.product?.name ?? `Producto ${item.productId}`,
      unit: item.product?.typeUnity ?? 'und',
      required: 0,
      available: Number(item.product?.stock ?? 0),
    };
    current.required = round(current.required + item.quantity);
    requirements.set(key, current);
  }
  return { requirements: [...requirements.values()], usesRecipe: false };
}

const STRATEGIES = {
  [RECIPE_FIRST_ELSE_DIRECT]: recipeFirst,
  [DIRECT_ONLY]: directOnly,
};

export function getInventoryStrategy(mode) {
  return STRATEGIES[mode] ?? STRATEGIES[RECIPE_FIRST_ELSE_DIRECT];
}

export default getInventoryStrategy;
