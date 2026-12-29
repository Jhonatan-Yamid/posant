-- CreateTable
CREATE TABLE `Category` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `tenantId` INTEGER NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `isAddition` BOOLEAN NOT NULL DEFAULT false,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Category_tenantId_name_key`(`tenantId`, `name`),
    INDEX `Category_tenantId_idx`(`tenantId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Expand: add nullable FK before backfill
ALTER TABLE `Product` ADD COLUMN `categoryId` INTEGER NULL;

-- Backfill: one canonical Category per (tenantId, normalized category name)
INSERT IGNORE INTO `Category` (`tenantId`, `name`, `isAddition`, `createdAt`, `updatedAt`)
SELECT DISTINCT
    `tenantId`,
    TRIM(COALESCE(NULLIF(`category`, ''), 'Desconocida')) AS `normalizedName`,
    CASE WHEN LOWER(`category`) LIKE '%adici%' THEN true ELSE false END,
    NOW(3), NOW(3)
FROM `Product`;

-- Backfill Product.categoryId
UPDATE `Product` p
INNER JOIN `Category` c
    ON c.`tenantId` = p.`tenantId`
   AND c.`name` = TRIM(COALESCE(NULLIF(p.`category`, ''), 'Desconocida'))
SET p.`categoryId` = c.`id`;

-- Ensure every tenant has an addition category so the POS additions combobox works
INSERT IGNORE INTO `Category` (`tenantId`, `name`, `isAddition`, `createdAt`, `updatedAt`)
SELECT t.`id`, 'Adiciones', true, NOW(3), NOW(3)
FROM `Tenant` t
WHERE NOT EXISTS (
    SELECT 1 FROM `Category` c WHERE c.`tenantId` = t.`id` AND c.`isAddition` = true
);

-- Contract: enforce NOT NULL, index, FK, and drop legacy free-text column
ALTER TABLE `Product` MODIFY COLUMN `categoryId` INTEGER NOT NULL;
ALTER TABLE `Product` DROP INDEX `Product_tenantId_category_idx`;
ALTER TABLE `Product` ADD INDEX `Product_tenantId_categoryId_idx`(`tenantId`, `categoryId`);
ALTER TABLE `Product` ADD CONSTRAINT `Product_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `Category`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `Product` DROP COLUMN `category`;
ALTER TABLE `Category` ADD CONSTRAINT `Category_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
