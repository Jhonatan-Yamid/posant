-- AlterTable
ALTER TABLE `Tenant` ADD COLUMN `rappiMarginPercent` DOUBLE NOT NULL DEFAULT 35;

-- Backfill: precio Rappi calculado = precio normal + 35%
UPDATE `Product` SET `rappiPrice` = ROUND(`price` * 1.35, 2);
