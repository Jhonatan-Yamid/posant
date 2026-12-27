// Single resolution point for business profiles. No business-type conditionals elsewhere.
const DEFAULT_CAPABILITIES = {
  usesTables: true,
  usesModifiers: true,
  usesKitchenNotes: true,
  usesDeliveryAddress: true,
  usesGames: false,
  usesCashSession: true,
  usesThermalPrint: true,
  inventoryMode: 'RECIPE_FIRST_ELSE_DIRECT',
};

const PROFILES = {
  RESTAURANT: {
    ...DEFAULT_CAPABILITIES,
    usesTables: true,
    usesModifiers: true,
    usesKitchenNotes: true,
    usesGames: true,
    inventoryMode: 'RECIPE_FIRST_ELSE_DIRECT',
  },
  FRUVER: {
    ...DEFAULT_CAPABILITIES,
    usesTables: false,
    usesModifiers: false,
    usesKitchenNotes: false,
    usesGames: false,
    inventoryMode: 'DIRECT_ONLY',
  },
  HYBRID: {
    ...DEFAULT_CAPABILITIES,
    inventoryMode: 'RECIPE_FIRST_ELSE_DIRECT',
  },
};

const VALID_CAPABILITY_KEYS = Object.keys(DEFAULT_CAPABILITIES);

export class CapabilityRegistry {
  static resolve(tenant) {
    if (!tenant) return { ...DEFAULT_CAPABILITIES };
    const base = PROFILES[tenant.type] ?? PROFILES.HYBRID;
    const overrides =
      tenant.capabilities && typeof tenant.capabilities === 'object' ? tenant.capabilities : {};
    const result = { ...base };
    for (const key of VALID_CAPABILITY_KEYS) {
      if (Object.prototype.hasOwnProperty.call(overrides, key)) {
        result[key] = overrides[key];
      }
    }
    return result;
  }

  static profiles() {
    return PROFILES;
  }
}

export default CapabilityRegistry;
