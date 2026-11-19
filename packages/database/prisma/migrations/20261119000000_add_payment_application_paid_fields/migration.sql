-- AlterTable: Add payment disbursement tracking columns to payment_applications
ALTER TABLE "payment_applications" ADD COLUMN IF NOT EXISTS "paidAt" TIMESTAMP(3);
ALTER TABLE "payment_applications" ADD COLUMN IF NOT EXISTS "paymentMethod" VARCHAR(50);
ALTER TABLE "payment_applications" ADD COLUMN IF NOT EXISTS "paymentReference" VARCHAR(100);
