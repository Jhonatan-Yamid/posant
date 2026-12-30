-- SPEC-0010: categorias de inventario compartidas, origen por proveedor y agrupacion de movimientos
ALTER TABLE `Category`
  ADD COLUMN `isInventory` BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE `Ingredient`
  ADD COLUMN `categoryId` INTEGER NULL;

ALTER TABLE `Product`
  ADD COLUMN `inventoryCategoryId` INTEGER NULL;

ALTER TABLE `InventoryMovement`
  ADD COLUMN `groupId` VARCHAR(64) NULL;

-- Backfill expand: una categoria de inventario por defecto por tenant con existencias
INSERT IGNORE INTO `Category` (`tenantId`, `name`, `isAddition`, `isInventory`, `isActive`, `createdAt`, `updatedAt`)
SELECT `tenantId`, 'General (inventario)', false, true, true, NOW(3), NOW(3) FROM `Ingredient`
UNION
SELECT `tenantId`, 'General (inventario)', false, true, true, NOW(3), NOW(3) FROM `Product`;

UPDATE `Ingredient` i
INNER JOIN `Category` c
  ON c.`tenantId` = i.`tenantId`
 AND c.`isInventory` = true
 AND c.`name` = 'General (inventario)'
SET i.`categoryId` = c.`id`
WHERE i.`categoryId` IS NULL;

UPDATE `Product` p
INNER JOIN `Category` c
  ON c.`tenantId` = p.`tenantId`
 AND c.`isInventory` = true
 AND c.`name` = 'General (inventario)'
LEFT JOIN `ProductIngredient` pi ON pi.`productId` = p.`id`
SET p.`inventoryCategoryId` = c.`id`
WHERE p.`inventoryCategoryId` IS NULL AND pi.`id` IS NULL;

-- Backfill groupId para ventas y anulaciones existentes (referencia unica por venta)
UPDATE `InventoryMovement` m
INNER JOIN (
  SELECT `tenantId`, `reference`, MIN(`id`) AS `minId`
  FROM `InventoryMovement`
  WHERE `reference` LIKE 'SALE:%' OR `reference` LIKE 'VOID_SALE:%'
  GROUP BY `tenantId`, `reference`
) g ON g.`tenantId` = m.`tenantId` AND g.`reference` = m.`reference`
SET m.`groupId` = CONCAT('LEGACY:', g.`minId`);

ALTER TABLE `Ingredient`
  ADD INDEX `Ingredient_tenantId_categoryId_idx`(`tenantId`, `categoryId`),
  ADD CONSTRAINT `Ingredient_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `Category`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `Product`
  ADD INDEX `Product_tenantId_inventoryCategoryId_idx`(`tenantId`, `inventoryCategoryId`),
  ADD CONSTRAINT `Product_inventoryCategoryId_fkey` FOREIGN KEY (`inventoryCategoryId`) REFERENCES `Category`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `InventoryMovement`
  ADD INDEX `InventoryMovement_tenantId_groupId_idx`(`tenantId`, `groupId`);
