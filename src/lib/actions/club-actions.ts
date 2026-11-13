"use server";

import { revalidatePath } from "next/cache";
import { verifyAdmin } from "@/lib/auth/auth-utils";
import prisma from "@/lib/prisma";
import { clubSchema } from "@/lib/validations/schemas";
import { deriveClubAbbreviation } from "@/lib/utils/teamName";

export async function createClub(data: Record<string, string>) {
  await verifyAdmin();

  // Validate server-side with Zod
  const parsedData = clubSchema.parse(data);
  const finalAbbrev = parsedData.abbreviation?.trim() || deriveClubAbbreviation(parsedData.name);

  try {
    const newClub = await prisma.clubs.create({
      data: {
        name: parsedData.name,
        abbreviation: finalAbbrev,
        founded_year: parsedData.foundedYear || null,
        location: parsedData.location,
        location_id: parsedData.locationId,
        logo_url: parsedData.logoUrl,
        contact_info: parsedData.contactInfo,
        is_active: parsedData.isActive,
        type: parsedData.type as any,
      },
    });

    revalidatePath("/admin/clubs");
    return newClub;
  } catch (error) {
    console.error("Error creating club:", error);
    throw new Error("Failed to create club");
  }
}

export async function updateClub(id: unknown, data: Record<string, string>) {
  await verifyAdmin();
  const numId = Number(id);
  if (!numId) throw new Error("ID required");

  // Partial validation for updates
  const parsedData = clubSchema.partial().parse(data);
  const finalAbbrev =
    parsedData.abbreviation !== undefined
      ? (parsedData.abbreviation?.trim() || (parsedData.name ? deriveClubAbbreviation(parsedData.name) : undefined))
      : undefined;

  await prisma.clubs.update({
    where: { id: numId },
    data: {
      name: parsedData.name,
      abbreviation: finalAbbrev,
      location_id:
        parsedData.locationId !== undefined ? parsedData.locationId : undefined,
      logo_url: parsedData.logoUrl,
      location: parsedData.location,
      type: parsedData.type as any,
      founded_year: parsedData.foundedYear || null,
      contact_info: parsedData.contactInfo,
      is_active: parsedData.isActive,
    },
  });

  revalidatePath("/admin/clubs");
}

export async function deleteClub(id: unknown) {
  await verifyAdmin();
  const numId = Number(id);
  if (!numId) throw new Error("ID required");

  await prisma.clubs.delete({
    where: { id: numId },
  });

  revalidatePath("/admin/clubs");
}

export async function getClubModalDetails(clubId: number) {
  if (!clubId || isNaN(clubId)) return null;

  return await prisma.clubs.findUnique({
    where: { id: clubId },
    include: {
      addresses: true,
      teams: {
        where: { is_active: true },
        include: {
          team_seasons: {
            where: { is_active: true },
            include: {
              seasons: true,
            },
          },
        },
      },
      club_staff: {
        where: { is_active: true },
        include: {
          people: {
            select: {
              id: true,
              first_name: true,
              last_name: true,
              email: true,
              phone: true,
            },
          },
        },
      },
    },
  });
}

