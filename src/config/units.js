// SPEC-0010: unidades de medida declarativas compartidas por Productos e Ingredientes.
export const UNIT_OPTIONS = [
  'und',
  'kg',
  'g',
  'L',
  'ml',
  'caja',
  'paquete',
  'botella',
  'libra',
];

export const UNIT_FIELD_OPTIONS = UNIT_OPTIONS.map((unit) => ({ value: unit, label: unit }));
