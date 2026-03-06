import express, { Request, Response } from "express";
import { PrismaClient } from "@prisma/client";

const app = express();
const prisma = new PrismaClient();

app.use(express.json());

// Health check
app.get("/", (_req: Request, res: Response) => {
  res.json({ status: "ok", message: "Bitespeed Identity Reconciliation Service" });
});

interface IdentifyRequest {
  email?: string | null;
  phoneNumber?: string | null;
}

interface Contact {
  id: number;
  phoneNumber: string | null;
  email: string | null;
  linkedId: number | null;
  linkPrecedence: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

app.post("/identify", async (req: Request, res: Response) => {
  try {
    const { email, phoneNumber }: IdentifyRequest = req.body;

    // Validate: at least one of email or phoneNumber must be provided
    if (!email && !phoneNumber) {
      return res.status(400).json({ error: "At least one of email or phoneNumber is required" });
    }

    const normalizedEmail = email ?? null;
    const normalizedPhone = phoneNumber ? String(phoneNumber) : null;

    // Step 1: Find all contacts matching the given email OR phoneNumber
    const matchingContacts = await prisma.contact.findMany({
      where: {
        deletedAt: null,
        OR: [
          ...(normalizedEmail ? [{ email: normalizedEmail }] : []),
          ...(normalizedPhone ? [{ phoneNumber: normalizedPhone }] : []),
        ],
      },
    });

    // Step 2: If no matches, create a brand new primary contact
    if (matchingContacts.length === 0) {
      const newContact = await prisma.contact.create({
        data: {
          email: normalizedEmail,
          phoneNumber: normalizedPhone,
          linkPrecedence: "primary",
          linkedId: null,
        },
      });

      return res.status(200).json({
        contact: {
          primaryContatctId: newContact.id,
          emails: newContact.email ? [newContact.email] : [],
          phoneNumbers: newContact.phoneNumber ? [newContact.phoneNumber] : [],
          secondaryContactIds: [],
        },
      });
    }

    // Step 3: Gather all cluster IDs from matches (follow linkedId to find roots)
    // Collect all primary IDs referenced by matching contacts
    const allPrimaryIds = new Set<number>();

    for (const contact of matchingContacts) {
      if (contact.linkPrecedence === "primary") {
        allPrimaryIds.add(contact.id);
      } else if (contact.linkedId) {
        allPrimaryIds.add(contact.linkedId);
      }
    }

    // Step 4: Fetch ALL contacts in all matched clusters
    const allClusterContacts = await prisma.contact.findMany({
      where: {
        deletedAt: null,
        OR: [
          { id: { in: Array.from(allPrimaryIds) } },
          { linkedId: { in: Array.from(allPrimaryIds) } },
        ],
      },
      orderBy: { createdAt: "asc" },
    });

    // Step 5: Determine the true primary (oldest createdAt among all primaries)
    const primaries = allClusterContacts.filter(
      (c) => c.linkPrecedence === "primary"
    );
    primaries.sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );

    const truePrimary = primaries[0];
    const otherPrimaries = primaries.slice(1);

    // Step 6: Demote other primaries to secondary
    if (otherPrimaries.length > 0) {
      await prisma.contact.updateMany({
        where: { id: { in: otherPrimaries.map((c) => c.id) } },
        data: {
          linkPrecedence: "secondary",
          linkedId: truePrimary.id,
          updatedAt: new Date(),
        },
      });

      // Also re-link any secondaries that pointed to demoted primaries
      await prisma.contact.updateMany({
        where: {
          linkedId: { in: otherPrimaries.map((c) => c.id) },
          deletedAt: null,
        },
        data: {
          linkedId: truePrimary.id,
          updatedAt: new Date(),
        },
      });
    }

    // Step 7: Re-fetch the full updated cluster
    const finalCluster = await prisma.contact.findMany({
      where: {
        deletedAt: null,
        OR: [{ id: truePrimary.id }, { linkedId: truePrimary.id }],
      },
      orderBy: { createdAt: "asc" },
    });

    // Step 8: Check if the incoming info is already fully represented in the cluster
    const allEmails = new Set(finalCluster.map((c) => c.email).filter(Boolean));
    const allPhones = new Set(
      finalCluster.map((c) => c.phoneNumber).filter(Boolean)
    );

    const isNewEmail = normalizedEmail && !allEmails.has(normalizedEmail);
    const isNewPhone = normalizedPhone && !allPhones.has(normalizedPhone);
    const hasNewInfo = isNewEmail || isNewPhone;

    // Only create a secondary if there is genuinely new info
    if (hasNewInfo) {
      const newSecondary = await prisma.contact.create({
        data: {
          email: normalizedEmail,
          phoneNumber: normalizedPhone,
          linkPrecedence: "secondary",
          linkedId: truePrimary.id,
        },
      });
      finalCluster.push(newSecondary);
    }

    // Step 9: Build response
    const secondaries = finalCluster.filter(
      (c) => c.linkPrecedence === "secondary"
    );

    // Emails: primary first, then unique others in order
    const emailList: string[] = [];
    if (truePrimary.email) emailList.push(truePrimary.email);
    for (const c of secondaries) {
      if (c.email && !emailList.includes(c.email)) {
        emailList.push(c.email);
      }
    }

    // Phone numbers: primary first, then unique others in order
    const phoneList: string[] = [];
    if (truePrimary.phoneNumber) phoneList.push(truePrimary.phoneNumber);
    for (const c of secondaries) {
      if (c.phoneNumber && !phoneList.includes(c.phoneNumber)) {
        phoneList.push(c.phoneNumber);
      }
    }

    return res.status(200).json({
      contact: {
        primaryContatctId: truePrimary.id,
        emails: emailList,
        phoneNumbers: phoneList,
        secondaryContactIds: secondaries.map((c) => c.id),
      },
    });
  } catch (error) {
    console.error("Error in /identify:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

export default app;
