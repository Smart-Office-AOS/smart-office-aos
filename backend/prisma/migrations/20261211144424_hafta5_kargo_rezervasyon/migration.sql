-- CreateEnum
CREATE TYPE "ParcelStatus" AS ENUM ('WAITING', 'DELIVERED', 'RETURNED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ResourceType" AS ENUM ('ROOM', 'DESK');

-- CreateEnum
CREATE TYPE "ResourceStatus" AS ENUM ('AVAILABLE', 'MAINTENANCE', 'OUT_OF_SERVICE');

-- CreateEnum
CREATE TYPE "ReservationStatus" AS ENUM ('ACTIVE', 'CANCELLED', 'AUTO_CANCELLED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'PARCEL_ARRIVED';
ALTER TYPE "NotificationType" ADD VALUE 'RESERVATION_CANCELLED';

-- CreateTable
CREATE TABLE "parcels" (
    "id" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "carrier" TEXT,
    "trackingNumber" TEXT,
    "description" TEXT,
    "arrivedAt" TIMESTAMP(3) NOT NULL,
    "status" "ParcelStatus" NOT NULL DEFAULT 'WAITING',
    "registeredById" TEXT,
    "deliveredAt" TIMESTAMP(3),
    "deliveredToName" TEXT,
    "handedOverById" TEXT,
    "statusChangedAt" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "parcels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resources" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "ResourceType" NOT NULL,
    "capacity" INTEGER NOT NULL DEFAULT 1,
    "location" TEXT,
    "equipment" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "ResourceStatus" NOT NULL DEFAULT 'AVAILABLE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "resources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reservations" (
    "id" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "status" "ReservationStatus" NOT NULL DEFAULT 'ACTIVE',
    "checkedInAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "cancelledById" TEXT,
    "cancelReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reservations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "parcels_recipientId_status_idx" ON "parcels"("recipientId", "status");

-- CreateIndex
CREATE INDEX "parcels_status_arrivedAt_idx" ON "parcels"("status", "arrivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "resources_name_key" ON "resources"("name");

-- CreateIndex
CREATE INDEX "resources_type_status_idx" ON "resources"("type", "status");

-- CreateIndex
CREATE INDEX "reservations_resourceId_startAt_idx" ON "reservations"("resourceId", "startAt");

-- CreateIndex
CREATE INDEX "reservations_userId_startAt_idx" ON "reservations"("userId", "startAt");

-- CreateIndex
CREATE INDEX "reservations_status_startAt_idx" ON "reservations"("status", "startAt");

-- AddForeignKey
ALTER TABLE "parcels" ADD CONSTRAINT "parcels_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parcels" ADD CONSTRAINT "parcels_registeredById_fkey" FOREIGN KEY ("registeredById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parcels" ADD CONSTRAINT "parcels_handedOverById_fkey" FOREIGN KEY ("handedOverById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "resources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Bir kaynağın kapasitesi en az 1 olmalı (RES-01)
ALTER TABLE "resources"
  ADD CONSTRAINT "resources_capacity_positive" CHECK ("capacity" >= 1);

-- Rezervasyon aralığı mantıklı olmalı
ALTER TABLE "reservations"
  ADD CONSTRAINT "reservations_time_order" CHECK ("endAt" > "startAt");

-- Aynı kaynakta zaman aralığı çakışan iki ACTIVE rezervasyon olamaz (RES-03, REL-01).
-- Aralık yarı açık [startAt, endAt): ardışık rezervasyonlar çakışma sayılmaz.
-- Kısıt veritabanında olduğu için eşzamanlı iki istekten yalnızca biri başarılı olur.
-- btree_gist, metin sütununda (resourceId) eşitliği GiST indeksinde kullanmak için gerekir.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "reservations"
  ADD CONSTRAINT "reservations_no_overlap"
  EXCLUDE USING gist (
    "resourceId" WITH =,
    tsrange("startAt", "endAt", '[)') WITH &&
  ) WHERE ("status" = 'ACTIVE');

-- Teslim edilen kargoda teslim zamanı ve teslim alan kişi zorunludur (PRC-04)
ALTER TABLE "parcels"
  ADD CONSTRAINT "parcels_delivery_recorded"
  CHECK ("status" <> 'DELIVERED' OR ("deliveredAt" IS NOT NULL AND "deliveredToName" IS NOT NULL));
