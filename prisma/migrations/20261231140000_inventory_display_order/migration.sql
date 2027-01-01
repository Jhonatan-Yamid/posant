-- SPEC-0021: orden de inventario guardado por usuario
CREATE TABLE `InventoryDisplayOrder` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `tenantId` INTEGER NOT NULL,
    `userId` INTEGER NOT NULL,
    `targetType` VARCHAR(20) NOT NULL,
    `targetId` INTEGER NOT NULL,
    `position` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `InventoryDisplayOrder_tenantId_userId_idx`(`tenantId`, `userId`),
    UNIQUE INDEX `InventoryDisplayOrder_tenantId_userId_targetType_targetId_key`(`tenantId`, `userId`, `targetType`, `targetId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `InventoryDisplayOrder` ADD CONSTRAINT `InventoryDisplayOrder_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `Tenant`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `InventoryDisplayOrder` ADD CONSTRAINT `InventoryDisplayOrder_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
