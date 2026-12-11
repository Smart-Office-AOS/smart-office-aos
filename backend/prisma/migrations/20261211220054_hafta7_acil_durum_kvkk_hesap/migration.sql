-- CreateEnum
CREATE TYPE "AccountTokenPurpose" AS ENUM ('PASSWORD_RESET', 'EMAIL_VERIFICATION');

-- CreateEnum
CREATE TYPE "EmergencyStatus" AS ENUM ('ACTIVE', 'ENDED');

-- CreateEnum
CREATE TYPE "EvacuationStatus" AS ENUM ('UNVERIFIED', 'CHECKED', 'EVACUATED');

-- CreateEnum
CREATE TYPE "PersonType" AS ENUM ('EMPLOYEE', 'VISITOR');

-- CreateEnum
CREATE TYPE "DataRequestType" AS ENUM ('ACCESS', 'RECTIFICATION', 'ERASURE');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'EMERGENCY_STARTED';
ALTER TYPE "NotificationType" ADD VALUE 'EMERGENCY_ENDED';
ALTER TYPE "NotificationType" ADD VALUE 'DATA_REQUEST_CREATED';
ALTER TYPE "NotificationType" ADD VALUE 'DATA_REQUEST_DECIDED';

-- AlterTable
ALTER TABLE "visitors" ADD COLUMN     "anonymizedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "account_tokens" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "purpose" "AccountTokenPurpose" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "email" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "account_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_events" (
    "id" TEXT NOT NULL,
    "status" "EmergencyStatus" NOT NULL DEFAULT 'ACTIVE',
    "note" TEXT,
    "startedById" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedById" TEXT,
    "endedAt" TIMESTAMP(3),
    "endNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "emergency_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_people" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "personType" "PersonType" NOT NULL,
    "userId" TEXT,
    "visitId" TEXT,
    "status" "EvacuationStatus" NOT NULL DEFAULT 'UNVERIFIED',
    "markedById" TEXT,
    "markedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "emergency_people_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_status_changes" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "fromStatus" "EvacuationStatus" NOT NULL,
    "toStatus" "EvacuationStatus" NOT NULL,
    "changedById" TEXT,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "emergency_status_changes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "data_requests" (
    "id" TEXT NOT NULL,
    "type" "DataRequestType" NOT NULL,
    "subjectType" "PersonType" NOT NULL,
    "userId" TEXT,
    "visitorId" TEXT,
    "createdById" TEXT,
    "description" TEXT NOT NULL,
    "status" "RequestStatus" NOT NULL DEFAULT 'PENDING',
    "dueAt" TIMESTAMP(3) NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "data_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "account_tokens_tokenHash_key" ON "account_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "account_tokens_userId_purpose_createdAt_idx" ON "account_tokens"("userId", "purpose", "createdAt");

-- CreateIndex
CREATE INDEX "account_tokens_expiresAt_idx" ON "account_tokens"("expiresAt");

-- CreateIndex
CREATE INDEX "emergency_events_status_startedAt_idx" ON "emergency_events"("status", "startedAt");

-- CreateIndex
CREATE INDEX "emergency_people_eventId_status_idx" ON "emergency_people"("eventId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "emergency_people_eventId_userId_key" ON "emergency_people"("eventId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "emergency_people_eventId_visitId_key" ON "emergency_people"("eventId", "visitId");

-- CreateIndex
CREATE INDEX "emergency_status_changes_personId_changedAt_idx" ON "emergency_status_changes"("personId", "changedAt");

-- CreateIndex
CREATE INDEX "data_requests_userId_createdAt_idx" ON "data_requests"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "data_requests_visitorId_idx" ON "data_requests"("visitorId");

-- CreateIndex
CREATE INDEX "data_requests_status_dueAt_idx" ON "data_requests"("status", "dueAt");

-- AddForeignKey
ALTER TABLE "account_tokens" ADD CONSTRAINT "account_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_events" ADD CONSTRAINT "emergency_events_startedById_fkey" FOREIGN KEY ("startedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_events" ADD CONSTRAINT "emergency_events_endedById_fkey" FOREIGN KEY ("endedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_people" ADD CONSTRAINT "emergency_people_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "emergency_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_people" ADD CONSTRAINT "emergency_people_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_people" ADD CONSTRAINT "emergency_people_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "visits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_people" ADD CONSTRAINT "emergency_people_markedById_fkey" FOREIGN KEY ("markedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_status_changes" ADD CONSTRAINT "emergency_status_changes_personId_fkey" FOREIGN KEY ("personId") REFERENCES "emergency_people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_status_changes" ADD CONSTRAINT "emergency_status_changes_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_requests" ADD CONSTRAINT "data_requests_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_requests" ADD CONSTRAINT "data_requests_visitorId_fkey" FOREIGN KEY ("visitorId") REFERENCES "visitors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_requests" ADD CONSTRAINT "data_requests_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_requests" ADD CONSTRAINT "data_requests_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Aynı anda tek açık acil durum olayı olabilir (K20). Kısmi benzersiz indeks eşzamanlı iki
-- başlatma isteğinden yalnızca birinin kaydedilmesini sağlar.
CREATE UNIQUE INDEX "emergency_events_one_active" ON "emergency_events" ((true)) WHERE ("status" = 'ACTIVE');

-- Sonlanmış olayda bitiş zamanı zorunludur (EMG-05)
ALTER TABLE "emergency_events"
  ADD CONSTRAINT "emergency_events_end_recorded"
  CHECK ("status" <> 'ENDED' OR "endedAt" IS NOT NULL);

-- Listedeki kişi türüne göre bağlantı zorunludur: çalışan için kullanıcı, ziyaretçi için ziyaret
ALTER TABLE "emergency_people"
  ADD CONSTRAINT "emergency_people_subject"
  CHECK (("personType" = 'EMPLOYEE' AND "userId" IS NOT NULL AND "visitId" IS NULL)
      OR ("personType" = 'VISITOR' AND "visitId" IS NOT NULL AND "userId" IS NULL));

-- KVKK talebinin konusu türüyle tutarlı olmalı (K24)
ALTER TABLE "data_requests"
  ADD CONSTRAINT "data_requests_subject"
  CHECK (("subjectType" = 'EMPLOYEE' AND "userId" IS NOT NULL AND "visitorId" IS NULL)
      OR ("subjectType" = 'VISITOR' AND "visitorId" IS NOT NULL AND "userId" IS NULL));

-- Mevcut hesaplar doğrulanmış sayılır (K22); yalnızca bundan sonra açılan hesaplar doğrulama ister.
UPDATE "users" SET "emailVerifiedAt" = "createdAt" WHERE "emailVerifiedAt" IS NULL;
