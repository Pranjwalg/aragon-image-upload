-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "ImageStatus" AS ENUM ('PROCESSING', 'ACCEPTED', 'REJECTED', 'FAILED');

-- CreateTable
CREATE TABLE "Image" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "originalName" VARCHAR(255) NOT NULL,
    "mimeType" VARCHAR(64) NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "status" "ImageStatus" NOT NULL DEFAULT 'PROCESSING',
    "rejectionReasons" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "originalKey" TEXT,
    "processedKey" TEXT,
    "thumbnailKey" TEXT,
    "perceptualHash" CHAR(16),
    "blurScore" DOUBLE PRECISION,
    "faceCount" INTEGER,
    "faceAreaRatio" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Image_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Image_sessionId_status_createdAt_idx" ON "Image"("sessionId", "status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Image_sessionId_status_perceptualHash_idx" ON "Image"("sessionId", "status", "perceptualHash");

