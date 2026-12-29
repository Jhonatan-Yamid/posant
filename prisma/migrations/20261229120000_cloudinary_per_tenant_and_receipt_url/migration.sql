-- SPEC-0009: credenciales Cloudinary por tenant (cifradas en aplicacion) y URL de comprobante
ALTER TABLE `Tenant`
  ADD COLUMN `cloudinaryCloudName` VARCHAR(191) NULL,
  ADD COLUMN `cloudinaryApiKey` VARCHAR(191) NULL,
  ADD COLUMN `cloudinaryApiSecret` VARCHAR(512) NULL,
  ADD COLUMN `cloudinaryFolder` VARCHAR(191) NULL;

ALTER TABLE `ProviderMovement` MODIFY `imageUrl` VARCHAR(500) NULL;
