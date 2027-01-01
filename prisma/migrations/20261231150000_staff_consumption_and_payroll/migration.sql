-- SPEC-0022: consumo personal, descuento de personal y liquidacion de nomina
ALTER TABLE `Tenant` ADD COLUMN `staffDiscountPercent` DOUBLE NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `Product` ADD COLUMN `isStaffDiscountExempt` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `Sale` ADD COLUMN `isStaffSale` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `staffDebtAmount` DOUBLE NOT NULL DEFAULT 0,
    ADD COLUMN `staffDebtPaidAt` DATETIME(3) NULL,
    ADD COLUMN `staffDebtPaidById` INTEGER NULL,
    ADD COLUMN `staffDiscountAmount` DOUBLE NOT NULL DEFAULT 0,
    ADD COLUMN `staffDiscountPercent` DOUBLE NOT NULL DEFAULT 0,
    ADD COLUMN `staffUserId` INTEGER NULL;

-- AddForeignKey
ALTER TABLE `Sale` ADD CONSTRAINT `Sale_staffUserId_fkey` FOREIGN KEY (`staffUserId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Sale` ADD CONSTRAINT `Sale_staffDebtPaidById_fkey` FOREIGN KEY (`staffDebtPaidById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
