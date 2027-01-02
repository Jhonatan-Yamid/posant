-- SPEC-0023: stock directo explícito por producto (solo productos sin receta)
ALTER TABLE `Product` ADD COLUMN `hasDirectStock` BOOLEAN NOT NULL DEFAULT false;

-- Backfill único: en producción, licores, cervezas artesanales y gaseosas
-- (por categoría de menú o de inventario) conservan stock directo.
UPDATE `Product` p
LEFT JOIN `Category` mc ON mc.id = p.categoryId
LEFT JOIN `Category` ic ON ic.id = p.inventoryCategoryId
SET p.hasDirectStock = true
WHERE (mc.name IN ('Licores', 'Cerveza Artesanal') OR ic.name = 'Gaseosas')
  AND NOT EXISTS (SELECT 1 FROM `ProductIngredient` pi WHERE pi.productId = p.id);
