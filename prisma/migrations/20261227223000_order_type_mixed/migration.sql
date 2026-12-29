-- AlterEnum / expand value for OrderType (SPEC-0003)
ALTER TABLE `Sale` MODIFY `orderType` ENUM('DINE_IN', 'TAKEAWAY', 'DELIVERY', 'MIXED') NOT NULL DEFAULT 'DINE_IN';
