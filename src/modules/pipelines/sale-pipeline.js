import { getInventoryStrategy } from '@/modules/strategies/inventory';
import { applyStockChanges } from '@/core/inventory/stock-policy';
import { sendThermalComanda } from '@/infrastructure/printers/thermal';

// Pipeline hooks are resolved from capabilities/registry; never from business-type branches.
export class SalePipeline {
  constructor(hooks = []) {
    this.hooks = hooks;
  }

  async run(stage, context) {
    const results = [];
    for (const hook of this.hooks) {
      if (typeof hook[stage] === 'function') {
        results.push(await hook[stage](context));
      }
    }
    return results;
  }
}

export function buildSalePipeline(ctx) {
  const inventoryStrategy = getInventoryStrategy(ctx.capabilities.inventoryMode);

  const inventoryHook = {
    name: 'inventory',
    async beforeCommit({ tx, sale, products }) {
      const { requirements } = inventoryStrategy({ products });
      return applyStockChanges(tx, ctx, requirements, {
        direction: 'DEDUCT',
        policy: ctx.stockZeroPolicy,
        reference: `SALE:${sale.id}`,
        saleId: sale.id,
      });
    },
    async onVoid({ tx, sale, products }) {
      const { requirements } = inventoryStrategy({ products: products.map((p) => ({ ...p, quantity: p.quantity })) });
      return applyStockChanges(tx, ctx, requirements, {
        direction: 'REVERSE',
        reference: `VOID_SALE:${sale.id}`,
        saleId: sale.id,
      });
    },
  };

  const thermalHook = {
    name: 'thermal',
    async afterCommit({ sale, branch, tenant }) {
      if (!ctx.capabilities.usesThermalPrint || !branch?.printerApi) return null;
      return sendThermalComanda(branch.printerApi, { sale, branch, tenant });
    },
  };

  return new SalePipeline([inventoryHook, thermalHook]);
}

export default SalePipeline;
